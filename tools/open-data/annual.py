"""Recheck the image-only annual reports before emitting transcribed figures."""
from hashlib import sha256

from common import BASIS, RESCUE, fetch, save

# Printed pages 6, 7 and 9 (2024) and 8, 9 and 12 (2025).
# Order follows the named columns below, not the different page layouts.
REPORTS = [
    ('f87d29ca341eeecdaf6ae83c62e86706881346c469947f965777eec373e0c052',
     (2024, 2277133, 1518810, 467561, 56260, 55589, 45857, 28018, 23088,
      12689, 9593, 4528, 1150, 691, 132131, 8, 4)),
    ('82e571020db3d7e1794e6c534321d4f86e4eb0b401b4ef310f6a805b9aaff416',
     (2025, 2506416, 1677867, 493489, 65020, 67409, 45992, 28829, 25390,
      14351, 449000, 4447, 1031, 1011, 157499, 9, 5)),
]
FIELDS = ('year emergencies medical roadCrashes deliveries falls crime fire occupationalInjuries '
          'animalRescues floodEvacuatedAndTransported burns drownings structureCollapse '
          'criticalTransfers ambulanceAvgMin motorbikeAvgMin').split()


def annual():
    rows, urls = [], {}
    for checksum, figures in REPORTS:
        year = figures[0]
        url = RESCUE + f'Downloads/Annual%20Report%20{year}.pdf'
        if sha256(fetch(url)).hexdigest() != checksum:
            raise ValueError(f'Read the revised {year} charts before updating')
        rows.append(dict(zip(FIELDS, figures, strict=True)))
        urls[year] = url
    save('annual.json', rows, 'Punjab Emergency Services Department, Rescue 1122',
         'Provincial annual reports, printed pp. 6–7, 9 (2024) and 8–9, 12 (2025)',
         urls[2025], BASIS, 'Calendar years 2024 and 2025',
         'Manually read charts, checked by PDF digest. Mixed units, do not add. Flood count uses the evacuated and transported card only. Times are historical averages.',
         reports=urls)
    # Printed on p. 10-11 of the same 2025 report. Its summary card says 157,499 instead; the text is used because its parts add up.
    save('referrals.json', [{'year': 2025, 'total': 157618, 'withinDistrict': 92764, 'outOfDistrict': 64854, 'perDay': 432}],
         'Punjab Emergency Services Department, Rescue 1122',
         'Patients moved from one hospital to another by the Patient Transfer Service',
         urls[2025], BASIS, 'Calendar year 2025',
         'All Punjab, Rescue 1122 vehicles only. The same report also prints 157,499 on its summary page. Say "about 157,000".')


if __name__ == '__main__':
    annual()
