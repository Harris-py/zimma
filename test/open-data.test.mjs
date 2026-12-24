import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';

const root = new URL('../data/open/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, root), 'utf8'));
const {files, unused} = read('SOURCES.json');
const places = read('places.json');
const districts = read('districts.json');
const names = new Set(districts.map(f => f.properties.district));

function fields(row, keys) {
  assert.deepEqual(Object.keys(row).sort(), keys.split(' ').sort());
}
function count(n) {
  assert.ok(Number.isSafeInteger(n) && n >= 0, String(n));
}
function ordered(rows, key) {
  const keys = rows.map(key);
  assert.deepEqual(keys, [...new Set(keys)].sort(), 'expected unique sorted keys');
}
function date(day) {
  assert.equal(new Date(day).toISOString().slice(0, 10), day);
}
function coord(lat, lng) {
  assert.ok(lat >= 27 && lat <= 35 && lng >= 68 && lng <= 76, [lat,lng].join(','));
  for (const n of [lat, lng]) assert.equal(n, Number(n.toFixed(5)));
}

test('every dataset is compact, counted, dated and attributed', () => {
  const entries = readdirSync(root);
  assert.ok(entries.reduce((bytes, f) => bytes + statSync(new URL(f, root)).size, 0) < 3_000_000);
  assert.deepEqual(entries.sort(), ['SOURCES.json', 'README.md', ...Object.keys(files)].sort());
  for (const [file, source] of Object.entries(files)) {
    const rows = read(file);
    assert.ok(Array.isArray(rows) && rows.length > 0);
    assert.equal(source.count, rows.length);
    for (const k of ['name','what','licence','freshness','limits']) assert.ok(source[k].trim(), file);
    assert.match(source.licence, /^(ODbL 1\.0|CC0 1\.0|Official publication|NOAA NODD)/);
    assert.equal(new URL(source.url).protocol, 'https:');
    assert.ok(Number.isFinite(Date.parse(source.fetchedAt)));
    assert.equal(readFileSync(new URL(file, root), 'utf8').trim().split('\n').length, 1);
  }
  assert.ok(unused.length);
  for (const s of unused) {
    assert.equal(s.licence, 'not used');
    assert.ok(s.name && s.limits && s.url.startsWith('https://'));
  }
});

test('districts have distinct relation IDs and closed GeoJSON rings', () => {
  ordered(districts, f => f.properties.district);
  assert.equal(names.size, 41);
  assert.equal(new Set(districts.map(f => f.id)).size, names.size);
  for (const f of districts) {
    assert.equal(f.type, 'Feature');
    assert.match(f.id, /^osm-r\d+$/);
    fields(f.properties, 'district');
    assert.match(f.geometry.type, /^(Multi)?Polygon$/);
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    assert.ok(polygons.length);
    for (const polygon of polygons) {
      assert.ok(polygon.length);
      for (const ring of polygon) {
        assert.ok(ring.length >= 4);
        assert.deepEqual(ring[0], ring.at(-1));
        for (const [lng, lat] of ring) coord(lat, lng);
      }
    }
  }
});

test('Punjab map points are distinct, with no contact or availability fields', () => {
  const kinds = new Set('hospital clinic pharmacy ambulance_station blood_bank blood_donation fire_station police fuel helipad defibrillator phone traffic_signals level_crossing'.split(' '));
  ordered(places, p => [p.district,p.kind,p.id].join('|'));
  assert.equal(new Set(places.map(p => p.id)).size, places.length);
  assert.equal(new Set(places.map(p => [p.kind,p.lat,p.lng].join())).size, places.length);
  assert.deepEqual(new Set(places.map(p => p.district)), names);
  for (const p of places) {
    fields(p, 'district id kind lat lng' + (p.kind === 'pharmacy' ? ' opening_hours' : ''));
    assert.match(p.id, /^osm-[nwr]\d+$/);
    assert.ok(kinds.has(p.kind));
    if (p.kind === 'pharmacy') assert.equal(p.opening_hours, '24/7');
    coord(p.lat, p.lng);
    if (p.district === 'Lahore') assert.ok(p.lat > 31 && p.lat < 32 && p.lng > 73.8 && p.lng < 74.7);
  }
  assert.ok(places.some(p => p.district === 'Lahore' && p.kind === 'traffic_signals'));
});

test('district calls reconcile with the dated provincial report', () => {
  const rows = read('calls.json');
  ordered(rows, r => r.district);
  const keys = 'calls roadAccidents medical fire structureCollapse crime drowning misc patientsRescued';
  for (const r of rows) {
    fields(r, 'district start end ' + keys);
    assert.ok(names.has(r.district));
    date(r.start);
    date(r.end);
    assert.ok(r.start < r.end && r.start === rows[0].start && r.end === rows[0].end);
    for (const k of keys.split(' ')) count(r[k]);
    assert.equal(r.calls, r.roadAccidents + r.medical + r.fire + r.structureCollapse + r.crime + r.drowning + r.misc);
  }
  if (rows[0].end === '2026-11-30') {
    assert.equal(rows.reduce((sum, r) => sum + r.calls, 0), 19892108);
    assert.equal(rows.find(r => r.district === 'Lahore').calls, 2977339);
  }
});

test('PBS census totals match Punjab and Lahore', () => {
  const rows = read('census.json');
  ordered(rows, r => r.district);
  assert.equal(rows.length, 36);
  assert.equal(rows.reduce((sum, r) => sum + r.residents, 0), 127688922);
  assert.equal(rows.find(r => r.district === 'Lahore').residents, 13004135);
  for (const r of rows) {
    fields(r, 'district residents areaKm2 residentsPerKm2 urbanPct');
    assert.ok(names.has(r.district));
    count(r.residents);
    count(r.areaKm2);
    assert.ok(r.urbanPct >= 0 && r.urbanPct <= 100);
    assert.ok(Math.abs(r.residents / r.areaKm2 - r.residentsPerKm2) <= 0.0051);
  }
});

test('police crash years and annual Rescue totals stay separate', () => {
  const police = read('crashes.json');
  ordered(police, r => r.year);
  for (const r of police) {
    fields(r, 'year crashes fatalCrashes nonFatalCrashes killed injured vehicles');
    assert.match(r.year, /^\d{4}-\d\d$/);
    for (const [k, n] of Object.entries(r)) if (k !== 'year') count(n);
    assert.equal(r.crashes, r.fatalCrashes + r.nonFatalCrashes);
  }
  const annual = read('annual.json');
  ordered(annual, r => r.year);
  assert.deepEqual(annual.map(r => [r.year, r.emergencies, r.roadCrashes]),
    [[2024,2277133,467561],[2025,2506416,493489]]);
  for (const r of annual) {
    fields(r, 'year emergencies medical roadCrashes deliveries falls crime fire occupationalInjuries animalRescues floodEvacuatedAndTransported burns drownings structureCollapse criticalTransfers ambulanceAvgMin motorbikeAvgMin');
    Object.values(r).forEach(count);
    assert.ok(files['annual.json'].reports[r.year].endsWith('.pdf'));
  }
});

test('weather uses valid dates and metric values, with nulls for missing readings', () => {
  const rows = read('weather.json');
  ordered(rows, r => r.date);
  for (const r of rows) {
    fields(r, 'date meanC precipitationMm visibilityKm');
    date(r.date);
    assert.ok(files['weather.json'].reports[r.date.slice(0,4)]);
    for (const [value, min, max] of [[r.meanC,-50,60],[r.precipitationMm,0,1000],[r.visibilityKm,0,200]]) {
      assert.ok(value === null || (Number.isFinite(value) && value >= min && value <= max));
    }
  }
  assert.equal(rows.find(r => r.date === '2024-01-01').precipitationMm, null);
});

test('air readings come from one dated week, with no duplicate timestamps', () => {
  const air = read('air.json');
  ordered(air, r => r.at);
  for (const r of air) {
    fields(r, 'at pm25UgM3');
    assert.match(r.at, /^2024-11-0[1-7]T\d\d:\d\d:\d\d\+05:00$/);
    assert.ok(Number.isFinite(Date.parse(r.at)));
    assert.ok(Number.isFinite(r.pm25UgM3) && r.pm25UgM3 > 0);
  }
  assert.equal(air.length + files['air.json'].omittedZeros, 566);
});

test('existing Lahore hospital, blood bank and junction IDs join without new pins', () => {
  const index = new Map(places.map(p => [p.id, p]));
  const {hospitals, bloodBanks} = read('../lahore.json');
  const {junctions} = read('../signals.json');
  for (const [rows, kind] of [[hospitals,'hospital'], [bloodBanks,'blood_bank'], [junctions,'traffic_signals']]) {
    for (const {id} of rows) {
      if (!id.startsWith('osm-')) continue;
      assert.equal(index.get(id)?.kind, kind, id);
      assert.equal(index.get(id).district, 'Lahore', id);
    }
  }
});
