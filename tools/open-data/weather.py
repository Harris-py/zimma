"""Historical Lahore City GSOD observations in metric units."""
import csv

from common import fetch, save


def weather():
    rows, urls = [], {}
    for year in (2024, 2025):
        urls[year] = f'https://noaa-gsod-pds.s3.amazonaws.com/{year}/41640099999.csv'
        for r in csv.DictReader(fetch(urls[year]).decode().splitlines()):
            if r['NAME'] != 'LAHORE CITY, PK' or r['STATION'] != '41640099999':
                raise ValueError('Check station')
            temp, vis, precip = map(float, (r['TEMP'], r['VISIB'], r['PRCP']))
            flag = r['PRCP_ATTRIBUTES'].strip()
            rows.append(dict(date=r['DATE'],
                             meanC=None if temp == 9999.9 else round((temp - 32) * 5 / 9, 2),
                             visibilityKm=None if vis == 999.9 else round(vis * 1.609344, 2),
                             precipitationMm=round(precip * 25.4, 2)
                             if precip != 99.99 and flag in ('D', 'F', 'G') else None))
    rows.sort(key=lambda r: r['date'])
    save('weather.json', rows, 'NOAA Global Surface Summary of Day, Lahore City 41640099999',
         'Reported days, converted to metric units', urls[2025],
         'NOAA NODD open use https://registry.opendata.aws/noaa-gsod/',
         rows[0]['date'] + ' through ' + rows[-1]['date'],
         'Modified NOAA data. One station. UTC days with gaps. Only D/F/G precipitation reports. Null means unavailable. Visibility does not measure air quality.',
         reports=urls)


if __name__ == '__main__':
    weather()
