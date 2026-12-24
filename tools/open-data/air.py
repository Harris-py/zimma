"""One historical week from Clarity's Lahore sensor via the public OpenAQ archive."""
import csv
import gzip

from common import fetch, save

BASE = 'https://openaq-data-archive.s3.amazonaws.com/records/csv.gz/locationid=1894641/year=2024/month=11/'
STATION = 'https://explore.openaq.org/locations/1894641'


def air():
    readings = {}
    for day in range(1, 8):
        url = BASE + f'location-1894641-202411{day:02}.csv.gz'
        data = gzip.decompress(fetch(url)).decode()
        for r in csv.DictReader(data.splitlines()):
            if r['parameter'] != 'pm25':
                continue
            at = r['datetime']
            if (r['location_id'], r['sensors_id'], r['units']) != ('1894641', '7466365', 'µg/m³'):
                raise ValueError('Check station, sensor and units')
            value = float(r['value'])
            if value < 0 or (at in readings and readings[at] != value):
                raise ValueError('Review archive')
            readings[at] = value
    rows = [dict(at=t, pm25UgM3=round(v, 5)) for t, v in sorted(readings.items()) if v > 0]
    save('air.json', rows, 'Clarity via OpenAQ, Lahore location 1894641, sensor 7466365',
         'PM2.5 samples in micrograms per cubic metre, local timestamps', STATION,
         'CC0 1.0 https://creativecommons.org/publicdomain/zero/1.0/',
         '1–7 November 2024', 'One sensor. Zero runs unverified and omitted. Uneven samples, no interpolation. Not city AQI or a live warning.',
         omittedZeros=sum(v == 0 for v in readings.values()), archive=BASE + 'location-1894641-202411{01..07}.csv.gz')


if __name__ == '__main__':
    air()
