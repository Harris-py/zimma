"""Read the public, metadata-free Pakistan extract with pyosmium."""
import json
import time
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.robotparser import RobotFileParser

import osmium as osm
import shapely
from osmium.replication.server import ReplicationServer

from common import OUT, save

ROOT = 'https://download.geofabrik.de'
URL = ROOT + '/asia/pakistan/pakistan-latest.osm.pbf'


def download(path):
    client = ReplicationServer(ROOT)
    client.retry = client.retry.new(total=0)
    client.set_request_parameter('timeout', 15)
    start = time.monotonic()
    request = client.make_request(URL)
    rules = RobotFileParser()
    with client.open_url(client.make_request(ROOT + '/robots.txt')) as response:
        response.raise_for_status()
        rules.parse(response.text.splitlines())
    if not rules.can_fetch(request.get_header('User-agent'), URL):
        raise ValueError('Source disallows pyosmium')
    time.sleep(2)
    for delay in (0, 5):
        time.sleep(delay)
        response = client.open_url(request)
        with response as reply:
            if delay == 0 and reply.status_code in (500, 502, 503, 504) and 'Retry-After' not in reply.headers:
                continue
            reply.raise_for_status()
            with path.open('wb') as stream:
                for chunk in reply.iter_content(262144):
                    if time.monotonic() - start > 52:
                        raise TimeoutError('Try again later on a faster connection')
                    stream.write(chunk)
            return


TAGS = {
    'amenity': 'hospital clinic pharmacy blood_bank blood_donation ambulance_station fire_station police fuel',
    'healthcare': 'hospital clinic pharmacy blood_bank blood_donation',
    'emergency': 'ambulance_station defibrillator phone',
    'aeroway': 'helipad',
    'highway': 'traffic_signals',
    'railway': 'level_crossing',
}
PAIRS = [(k, v) for k, values in TAGS.items() for v in values.split()]
OSM = '© OpenStreetMap contributors via Geofabrik'
LICENCE = 'ODbL 1.0 https://www.openstreetmap.org/copyright'


def extract(path):
    # Only assemble district relations and mapped sites. Keep free text out.
    polygons, points = {}, []
    source = osm.FileProcessor(path).with_locations('sparse_mem_array')
    filters = [('admin_level', '6'), ('boundary_type', 'district'), *PAIRS]
    source.with_areas(osm.filter.TagFilter(*filters))
    source.with_filter(osm.filter.TagFilter(*filters))
    factory = osm.geom.WKBFactory()
    for item in source:
        tags = item.tags
        if tags.get('admin_level') == '6' or tags.get('boundary_type') == 'district':
            if item.is_area() and not item.from_way():
                name = tags.get('name:en', tags.get('name', ''))
                if name.endswith(' District'):
                    polygons[name[:-9]] = (item.orig_id(), shapely.from_wkb(factory.create_multipolygon(item)))
            continue
        if item.is_relation() or (item.is_area() and item.from_way()):
            continue
        values = {v for k, v in PAIRS if tags.get(k) == v}
        if tags.get('opening_hours') != '24/7':
            values.discard('pharmacy')
        if not values or tags.get('access') in ('private', 'no'):
            continue
        kind = next(v for v in ['blood_bank', 'blood_donation', 'ambulance_station',
                                'defibrillator', *[x[1] for x in PAIRS]] if v in values)
        if kind == 'blood_donation' and any('blood bank' in tags.get(k, '').lower() for k in ('name', 'name:en')):
            kind = 'blood_bank'
        if item.is_node():
            lat, lng, key = item.location.lat, item.location.lon, f'n{item.id}'
        elif item.is_way():
            coords = [(n.lat, n.lon) for n in item.nodes if n.location.valid()]
            if not coords:
                continue
            ys, xs = zip(*coords)
            lat = (min(ys) + max(ys)) / 2
            lng = (min(xs) + max(xs)) / 2
            key = f'w{item.id}'
        else:
            center = shapely.from_wkb(factory.create_multipolygon(item)).centroid
            lat, lng, key = center.y, center.x, f'r{item.orig_id()}'
        points.append((kind, round(lat, 5), round(lng, 5), key))
    return polygons, points, source.header.get('osmosis_replication_timestamp')


def build(path):
    polygons, points, timestamp = extract(path)
    # OSM shows five splits beyond the 36 PBS reporting areas.
    names = {r['district'] for r in json.loads((OUT / 'census.json').read_text())}
    names.update(['Kot Addu', 'Murree', 'Talagang', 'Taunsa', 'Wazirabad'])
    districts = sorted(names)
    shapes = [polygons[name][1] for name in districts]
    if not all(shapely.is_valid(shapes)):
        raise ValueError('Review district polygons')
    tree = shapely.STRtree(shapes)
    # When a node and a way coincide, keep the existing UI join key.
    existing = json.loads((OUT.parent / 'lahore.json').read_text())
    signals = json.loads((OUT.parent / 'signals.json').read_text())
    preferred = {r['id'] for r in existing['hospitals'] + existing['bloodBanks'] + signals['junctions']}
    places = {}
    for kind, lat, lng, key in sorted(points):
        matches = tree.query(shapely.Point(lng, lat), predicate='intersects')
        if len(matches):
            district = districts[min(matches)]
            row = dict(id='osm-' + key, district=district, kind=kind, lat=lat, lng=lng)
            if kind == 'pharmacy':
                row['opening_hours'] = '24/7'
            if row['id'] in preferred:
                places[kind, lat, lng] = row
            else:
                places.setdefault((kind, lat, lng), row)
    geometries = shapely.coverage_simplify(shapes, 0.002)
    boundaries = []
    for name, shape in zip(districts, geometries):
        geometry = json.loads(shapely.to_geojson(shapely.set_precision(shape, 0.00001)))
        boundaries.append(dict(type='Feature', id='osm-r' + str(polygons[name][0]),
                               properties=dict(district=name), geometry=geometry))
    rows = sorted(places.values(), key=lambda r: (r['district'], r['kind'], r['id']))
    for subset in [rows, [r for r in rows if r['district'] == 'Lahore']]:
        print(len(subset), Counter(r['kind'] for r in subset))
    if not timestamp or {r['district'] for r in rows} != names:
        raise ValueError('Incomplete OSM extract')
    save('districts.json', boundaries, OSM, 'Simplified Punjab district GeoJSON features',
         URL, LICENCE, timestamp, 'Map display only. OSM boundaries differ from PBS and Rescue reporting areas.')
    save('places.json', rows, OSM, 'Punjab map points including Lahore',
         URL, LICENCE, timestamp,
         'Incomplete. Nodes, way box centres and relation centroids, assigned before simplification. Excludes private/no access. No live status. Blood banks include donation sites explicitly named blood bank.')


if __name__ == '__main__':
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / 'pakistan.osm.pbf'
        download(path)
        build(path)
