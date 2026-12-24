# Lahore and Punjab reference data

These are offline snapshots. Never infer availability, stock, open roads, safety or a live connection. Keep real places out of the simulation's status and contact lists. Credit **[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)** on maps. The two adapted map datasets are under ODbL 1.0.

## Top five uses

### 1. Signal desk and ambulance route

In `places.json`, filter `district === "Lahore"` and `kind` equal to `traffic_signals` or `level_crossing`. Show upcoming landmarks along the route. Join existing junctions by `id`. Keep “Simulation. No real signal is changed.” A crossing can share a point with a signal.
### 2. Control room map and hospital blood map

Use `places.json` for reference pins. Draw `[lng, lat]` and label by `kind`. Match `id` to existing hospitals and blood banks before adding pins. Keep `blood_bank` separate from `blood_donation`.

Other kinds are `hospital`, `clinic`, `pharmacy`, `ambulance_station`, `fire_station`, `police`, `helipad` and `fuel`. Pharmacies require the exact OSM tag `opening_hours: "24/7"`. Hours may be stale. No matching public defibrillator or emergency phone appeared. A pin may be a building centre.
### 3. Control room simulation

Use `annual.json` to compare a drill with Punjab's published workload by `year`.

Show `emergencies`, `medical`, `roadCrashes`, `fire`, `falls`, `deliveries`, `crime`, `burns`, `drownings`, `structureCollapse`, `occupationalInjuries`, `animalRescues`, `criticalTransfers` and `floodEvacuatedAndTransported`. Units differ, so do not sum them. `ambulanceAvgMin` and `motorbikeAvgMin` are historical means. Never use them as ETAs.
### 4. Government overview

Wrap `districts.json` in `{type:"FeatureCollection",features:rows}`. Use `properties.district` for the map label.

Search these tables by `district`.

- `calls.json` gives cumulative `calls`, `roadAccidents`, `medical`, `fire`, `structureCollapse`, `crime`, `drowning`, `misc` and `patientsRescued` with `start` and `end`.
- `census.json` gives 2023 `residents`, `areaKm2`, `residentsPerKm2` and `urbanPct`.

OSM has 41 districts, Rescue reports 37 and PBS reports 36. Names alone cannot support per-capita rates or assigning historical totals to new polygons.

For the police trend, plot `crashes.json` by `year` using `crashes`, `fatalCrashes`, `nonFatalCrashes`, `killed`, `injured` and `vehicles`. Keep police and Rescue series separate.
### 5. Disaster drill

Let staff replay a rainy or low-visibility Lahore day. In `weather.json`, use UTC `date`, `meanC`, `visibilityKm` and `precipitationMm`. Missing days and nulls are unknown.

In `air.json`, plot `pm25UgM3` against local `at` for one Clarity sensor via OpenAQ. Leave gaps for omitted zero runs. These samples cannot give a city AQI. Label the date and source on every chart.

## Refresh

Each data file is a sorted JSON array. Look up `SOURCES.json` → `files[filename]` for dates, counts, licences and limits. `unused` lists excluded sources. Official publications supply only published facts. No reuse licence for the reports is implied.

From the repo root use Python 3.10+, curl and Poppler's pdftotext. The map script also needs osmium 4.4 and Shapely 2.1+ with GEOS 3.12+. Run one at a time. The map download uses about 160 MB of temporary space. Retry later if a host is busy. The annual charts are scans. Recheck the printed pages if a PDF changes.

```sh
python3 -B tools/open-data/statistics.py
python3 -B tools/open-data/annual.py
python3 -B tools/open-data/places.py
python3 -B tools/open-data/weather.py
python3 -B tools/open-data/air.py
node --test test/open-data.test.mjs
```
