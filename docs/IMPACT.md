# Impact, adoption and honest limits

> [!IMPORTANT]
> **Current status:** No trial has happened yet, and no hospital, ambulance service or government body has agreed to join. Everything below is our plan for how Zimma would be tested and adopted.

## Who Zimma is for

- **People in an emergency** who are alone, injured, unconscious, unable to speak or have a disability.
- **Control rooms** that receive alerts and coordinate dispatch.
- **Ambulance crews** (public and private) who need clear patient details and a confirmed hospital before driving.
- **Hospital emergency rooms** that need early warning without exposing private bed counts or reserves.
- **Families** who need live status instead of calling around in panic.

## The problem

- In February 2026, Punjab's Rescue 1122 handled [187,761 emergencies](https://tribune.com.pk/story/2595489/410-killed-in-punjab-road-crashes-in-feb). About two-thirds were medical, and 37,938 were road crashes.
- In 2025, Rescue 1122 moved about 157,000 patients from one hospital to another, about [432 every day](https://www.rescue.gov.pk/Downloads/Annual%20Report%202025.pdf).
- The Punjab Healthcare Commission's [referral guidelines](https://os.phc.org.pk/downloads/GUIDELINES%20FOR%20REFERRAL-240122-For%20Uploading.pdf) say the receiving hospital should be told before a patient arrives and its acknowledgement kept.
- In [an earlier Pakistani pilot](https://www.cambridge.org/core/product/E2F92AA47F07A4500459FCF48C1E5F1D/core-reader), hospitals would not share exact bed counts because they worried about losing their emergency reserves and being pressured to give them away.
- Pieces exist, such as Punjab's [Public Safety app](https://play.google.com/store/apps/details?id=com.psca.ppic3.publicsafety&hl=en) and a [referral app in Khyber Pakhtunkhwa](https://play.google.com/store/apps/details?id=com.techtrack.referral), but we found no public system in Punjab where ambulances and hospitals follow one shared record from first alert to hospital door.

## What we would measure in a trial

The server already records the timestamps and event counts for each of these metrics:

1. **Alert to first person seeing it:** seconds from alert creation to first staff view.
2. **Alert to ambulance yes:** time until one ambulance locks the emergency.
3. **Ambulance yes to hospital yes:** time until a hospital holds a bed.
4. **Share of hospitals told before arrival:** percent of patients arriving with prior hospital confirmation or warning.
5. **False alarms per phone per week:** how often the fall check asks when nothing is wrong.
6. **Emergencies joined as duplicates:** how many nearby reports are merged into one incident instead of sending extra vehicles.

### How we would know it helped

First we measure the hospital's present way, by phone calls, for four weeks. Then the same team uses Zimma. These are **our own proposed targets, not results, and nobody has agreed to them yet.**

| Question | Target |
|---|---|
| Did a person see the alert quickly? | 95 of 100 seen within 1 minute |
| Did the hospital know before the patient came? | 80 of 100 |
| Is it faster than phone calls? | Ambulance yes to hospital yes takes half the time measured in the first four weeks |
| Does it disturb people? | Less than 1 false question per phone per week |

We stop the trial at once if a patient is delayed because of Zimma, or if a hospital's private numbers are seen by anyone else.

## Path to adoption

1. **Step 1: One hospital with its own ambulances.** One team, one decision maker, no outside sign-off. Run a small supervised trial to measure real response times and fix workflow friction.
2. **Step 2: Private ambulance groups via connectors.** Let private services keep their own dispatch screens and join through signed [connectors](CONNECTORS.md).
3. **Step 3: Supervised trial with Rescue 1122.** With real numbers from steps 1 and 2, ask provincial health and rescue authorities for a small, supervised pilot alongside 1122.

## Cost to run

- **Small start:** runs on one laptop for a demo or small pilot.
- **Open source parts:** Node.js, Fastify, React, Postgres, MapLibre and OpenStreetMap (no map key fees).
- **No paid AI:** the 64 KB fall model and report reader run offline on the phone; voice notes run locally on our own computer via `whisper.cpp`.

## How it scales

- **Database:** the demo uses PGlite on a laptop; the same PostgreSQL schema and row locks move directly to hosted Postgres for a city, or Postgres with PostGIS, standby copy and Redis for several cities (see [`ARCHITECTURE.md`](ARCHITECTURE.md)).
- **One record across services:** new ambulance fleets or hospitals plug into the same emergency record via connectors.
- **Other cities:** load hospital and clinic locations from OpenStreetMap, the same way this demo loads 130 Lahore places.

## Responsible use

- **A person decides:** AI only asks, suggests or reads. It never dispatches, picks a hospital, gives medical advice or edits the record on its own (see [`AI.md`](AI.md)).
- **Private hospital reserve:** others see only "Can be asked" or "Call first", never bed counts, private rules or refusals.
- **Nothing sold:** no ads, no data sharing outside the active emergency. Patient details go only to control, the assigned ambulance, the accepting hospital and the person. Voice notes stay local, and Bluetooth relays carry only encrypted bytes.

## Reusable parts

Other teams can reuse three parts of Zimma on their own:

- **Small fall model and test:** 64 KB XGBoost tree model that runs offline on a phone, with its SisFall benchmark in [`AI.md`](AI.md).
- **Two-way connectors:** signed HTTP endpoints and event updates so existing dispatch systems can exchange emergencies safely ([`CONNECTORS.md`](CONNECTORS.md)).
- **Offline sealed relay:** Android Bluetooth Low Energy relay that carries encrypted alerts through nearby phones with no pairing ([`ARCHITECTURE.md`](ARCHITECTURE.md)).

## Honest limits

- **No trial has happened and nobody has agreed to join.**
- Zimma is not connected to 1122, any hospital, any ambulance service or any government body. All patients, ambulances and hospital figures in the demo are invented.
- Never tested with real patients, real injuries, real crashes or real crews.
- Voice notes have not been tested on real callers, sirens, Punjabi or Pashto, and Urdu text has not been checked by a native reader.
- The family card in the app matches phone numbers that people typed in; Zimma does not check yet that a number is really theirs. So the place and the call button show only when both people have each other on their card. The card shows while Zimma is open; when it is closed, the text message is what reaches them.
- Background fall watch and Bluetooth relay are Android only; the iPhone app was tried only once on a real iPhone, with the app open; SMS was tried only once with a real SIM, and the distance Bluetooth can carry an alert has not been measured.
