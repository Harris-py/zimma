"""Extract published counts only. Requires pdftotext from Poppler."""
import re
from datetime import datetime
from subprocess import run

from common import BASIS, RESCUE, fetch, save

PBS = 'https://www.pbs.gov.pk/wp-content/uploads/'


def pdf(url):
    return run(['pdftotext', '-layout', '-', '-'], input=fetch(url),
               capture_output=True, check=True).stdout.decode()


def census():
    url = PBS + 'census_tables/tables/table_1_punjab_province.pdf'
    text = pdf(url).replace(',', '')
    rows = []
    for label, numbers in re.findall(r'^([A-Z ]+) DISTRICT +([.0-9 ]+)$', text, re.M):
        area, population, _, _, _, _, density, urban, _, _, _ = numbers.split()
        rows.append(dict(district=label.strip().title(), areaKm2=int(area),
                         residents=int(population), residentsPerKm2=float(density),
                         urbanPct=float(urban)))
    total = int(re.search(r'^PUNJAB +\d+ +(\d+)', text, re.M)[1])
    if len(rows) != 36 or sum(r['residents'] for r in rows) != total:
        raise ValueError('Check census layout')
    save('census.json', sorted(rows, key=lambda r: r['district']),
         'Pakistan Bureau of Statistics, Census 2023, Punjab Table 1',
         'District population, area, density and percent urban', url, BASIS,
         '2023 census', 'Uses 36 census districts. Later splits are not separate rows.')


def crashes():
    url = PBS + '2020/07/Traffic-Accident-Yearly.pdf'
    table = pdf(url).split('PUNJAB')[1].split('SINDH')[0]
    rows = []
    for line in table.splitlines():
        if re.match(r' *\d{4}-\d\d ', line):
            year, total, fatal, other, killed, injured, vehicles = line.split()
            if int(total) != int(fatal) + int(other):
                raise ValueError(line)
            rows.append(dict(year=year, crashes=int(total), fatalCrashes=int(fatal),
                             nonFatalCrashes=int(other), killed=int(killed),
                             injured=int(injured), vehicles=int(vehicles)))
    if len(rows) < 13:
        raise ValueError('Check PBS traffic table')
    save('crashes.json', sorted(rows, key=lambda r: r['year']),
         'Pakistan Bureau of Statistics, Traffic Accidents, provincial police',
         'Punjab police crash records by reporting year', url, BASIS,
         rows[0]['year'] + ' through ' + rows[-1]['year'],
         'Reported crashes only. Different definition and periods from Rescue calls.')


def calls():
    url = RESCUE + 'performance.aspx'
    html = fetch(url).decode()
    dates = re.search(r'From (\d+/\d+/\d+) To (\d+/\d+/\d+)', html, re.I)
    start, end = [datetime.strptime(x, '%d/%m/%Y').date().isoformat() for x in dates.groups()]
    keys = 'calls roadAccidents medical fire structureCollapse crime drowning misc patientsRescued'.split()
    aliases = {'Gujranawala': 'Gujranwala', 'D.G. Khan': 'Dera Ghazi Khan',
               'Jehlum': 'Jhelum', 'M.B. Din': 'Mandi Bahauddin'}
    rows = []
    for tr in re.findall(r'<tr\b[^>]*>(.*?)</tr>', html, re.I | re.S):
        data = [re.sub('<[^>]+>', '', c).strip() for c in
                re.findall(r'<t[dh]\b[^>]*>(.*?)</t[dh]>', tr, re.I | re.S)]
        if len(data) != 10:
            continue
        label, *cells = data
        if label == 'District':
            if cells != ['Emergency Calls', 'Road Accidents', 'Medical', 'Fire',
                         'Structure Collapse', 'Crime Incidents', 'Drowning', 'Misc.', 'Patients Rescued']:
                raise ValueError(cells)
            continue
        totals = dict(zip(keys, map(int, cells)))
        if label == 'Total':
            if len(rows) < 36 or any(sum(row[k] for row in rows) != totals[k] for k in keys):
                raise ValueError('District sums differ from published totals')
            break
        rows.append(dict(district=aliases.get(label, label), start=start, end=end, **totals))
    else:
        raise ValueError('Missing total')
    save('calls.json', sorted(rows, key=lambda r: r['district']),
         'Punjab Emergency Services Department, Rescue 1122 performance',
         'Cumulative calls and patients rescued by reporting district', url, BASIS,
         start + ' through ' + end, 'Service start dates may differ. District spelling normalized. No annual rates.')


if __name__ == '__main__':
    census()
    crashes()
    calls()
