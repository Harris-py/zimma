# ZIMMA (ذمہ)

**ZIMMA saves lives.**

![Control room with invented emergencies in Lahore](docs/screens/control.jpg)

One shared emergency record so the person, control room, ambulances, hospitals and family all see the same emergency as it happens.

[![Tests](https://github.com/Harris-py/zimma/actions/workflows/test.yml/badge.svg)](https://github.com/Harris-py/zimma/actions/workflows/test.yml)

> [!WARNING]
> **This is a hackathon demo, not an emergency service.** In a real emergency in Pakistan, call **1122**. Zimma is NOT connected to 1122, any ambulance service, any hospital or any government body. All hospital data, patients and ambulance numbers in the demo are made up. Zimma has never been tried with real patients. "ZIMMA saves lives." is our goal and is not proven.

*Zimma means "responsibility" in Urdu.*

## The problem in Pakistan

Getting help is the hard part. Someone alone and unconscious cannot call. The people who come to help do not share one record. Hospitals are often told late, or not at all. We are fixing this one step at a time.

- In February 2026, Punjab's Rescue 1122 handled [187,761 emergencies](https://tribune.com.pk/story/2595489/410-killed-in-punjab-road-crashes-in-feb). About two-thirds were medical, and 37,938 were road crashes.
- In 2025, Rescue 1122 moved about 157,000 patients from one hospital to another, about [432 every day](https://www.rescue.gov.pk/Downloads/Annual%20Report%202025.pdf).
- The Punjab Healthcare Commission's [referral guidelines](https://os.phc.org.pk/downloads/GUIDELINES%20FOR%20REFERRAL-240122-For%20Uploading.pdf) say the receiving hospital should be told before a patient arrives and its acknowledgement kept.
- Hospitals have a reason not to share exact bed counts: in [an earlier Pakistani pilot](https://www.cambridge.org/core/product/E2F92AA47F07A4500459FCF48C1E5F1D/core-reader), they worried about losing their emergency reserves and being pressured to give them away.
- Some pieces exist, such as Punjab's [Public Safety app](https://play.google.com/store/apps/details?id=com.psca.ppic3.publicsafety&hl=en) for alerts and a [referral app in Khyber Pakhtunkhwa](https://play.google.com/store/apps/details?id=com.techtrack.referral) between hospitals, but we found no public system in Punjab where ambulance services and hospitals follow the same emergency from first alert to hospital door.

## What we fix

| Problem | What Zimma does |
|---|---|
| A person alone or unconscious cannot call | The phone checks for a hard fall or crash and asks "Are you OK?" in Urdu and English. Silence opens the emergency on the server. |
| Control room, ambulances and hospitals do not share one record | Everyone follows one live record. Two ambulances cannot take the same patient, and two people hurt in one crash each get their own ambulance. |
| Hospitals will not share live bed counts | Each hospital keeps a protected reserve. Others see only "Can be asked" or "Call first", never a bed number, private rule or refusal. |
| Services cannot replace their own apps | [Connectors](docs/CONNECTORS.md) let other apps, ambulance services and hospitals send emergencies to Zimma and get updates back. |
| Weak or no internet at the scene | The app queues the alert and retries when signal returns. On Android, nearby Zimma phones can carry a sealed alert over Bluetooth. SMS backup is also built. |
| Callers who cannot speak or who have disabilities | "How to help me" on the medical card, spoken updates and vibration, and silent yes/no questions from the control room. |

## How one emergency flows

```mermaid
flowchart LR
    Phone["Phone"] -->|1. Alert and check| Server["Zimma server"]
    Server -->|2. Shared record| Control["Control room"]
    Server -->|3. Ask nearest| Ambulance["Ambulance"]
    Ambulance -->|4. Accept and ask| Server
    Server -->|5. Hold bed| Hospital["Hospital"]
    Hospital -->|Yes or no| Server
    Server -->|6. Live updates| Family["Family"]
```

1. **Alert starts on the phone.** Someone holds Help, reports for another person, or the phone detects a hard fall or crash.
2. **Phone checks, server watches.** After a fall or crash, the phone asks "Are you OK?" in Urdu and English. The server runs the countdown so a broken phone cannot stop help. Silence opens the emergency.
3. **Control room sees one shared record.** Control, nearby ambulances and hospitals see the emergency together. Two phones in the same crash create one emergency, not two.
4. **One ambulance takes it.** The 3 nearest free ambulances are asked. The database locks the first "yes", so two ambulances never take the same patient.
5. **One hospital says yes.** The crew sends what the patient needs to 1 to 5 hospitals. The first "yes" holds a bed in the same step. The crew never has to wait and can leave for a safety-net hospital at any time.
6. **Family follows, arrival closes it.** Family sees live status on a shared page, and patient arrival at the hospital closes the emergency for everyone.

![Phone: Help, protection and medical card](docs/screens/phone.jpg)

## Where AI is used and where it is not

**Rule: AI may ask, suggest or read. A person decides.** AI never chooses who gets help, never picks a hospital, never gives medical advice and never changes the record by itself. If every AI part is off, help still works.

| Where | What it does | Model | Runs on | What we measured |
|---|---|---|---|---|
| A person falls | Decides to ask "Are you OK?" | 120 small decision trees (XGBoost), 64 KB | The phone, offline | 94% of 1,798 acted falls found, 4 false alarms in 2,707 daily activities |
| Voice note | Writes down Urdu and shows danger words as questions | Whisper large v3 turbo | Our own computer | 23% of words wrong on 299 Urdu recordings, so a person confirms every suggestion |
| Medical report photo | Reads printed English text to fill in the card | Google ML Kit and our fixed rules | The phone, offline | The person checks every line. ML Kit's own score is not known |
| Hearing "help" or "مدد" | Sends help during the question | The phone's own speech reader | The phone | Not proven. The buttons and the countdown work without it |

The falls were acted onto mats with a sensor at the waist. No real fall has been tried. Every test, number and limit is in [`docs/AI.md`](docs/AI.md).

**Left out of AI on purpose:** which ambulance goes, which hospital is asked, the hospital summary and what to do without internet. These must be explainable and the same every time.

## What runs today and what is only a demo

### Runs today

- Server, PostgreSQL database rules (via PGlite locally) and live updates to all five staff screens (control room, ambulance, hospital, oversight and signal desk) in English and Urdu.
- Protected hospital reserve: others see only "Can be asked" or "Call first".
- Installed Android app on a real phone (Samsung Galaxy A07, Android 17): a full rescue with the staff screens, motion and location running while the app is closed, and an alarm on the locked phone that asked for help when nobody answered.
- On a virtual Android phone only: passing an alert over Bluetooth with a pretend phone, and reading one invented printed report.
- Texts and calls to family contacts, checked against a pretend Twilio. No real message has been sent.
- iPhone app built with Xcode and opened on a virtual iPhone 17 (setup, connect, Help, map and first question).
- Two-way connectors working with our own Demo Dispatch system (`partner-demo/`).
- Short hospital summary from confirmed facts in English and Urdu.
- Local voice notes to text on a laptop (tested with computer voices).

### Demo only or not yet proven

- **Not connected to 1122, any hospital or any government body.** All patients, ambulances and hospital figures are invented, and hospital names end in `(demo)`.
- **Never tried with real patients, real falls, real crashes or real crews.**
- Signal desk is a simulation only. No real traffic signal is changed.
- On a real Android phone, still to do: a real drop, an outdoor walk, a full day of battery, and two phones over Bluetooth.
- iPhone app has not been tried on a real iPhone. Background watch and Bluetooth relay are Android only.
- SMS is built but not tested with a real SIM.
- "How to help me" and spoken updates are built but not yet tried by blind, deaf or wheelchair users.
- Voice notes have not been tested with real callers, siren noise, Punjabi or Pashto, and Urdu text has not been checked by a native reader.

Full status: [`docs/STATUS.md`](docs/STATUS.md).

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/Harris-py/zimma.git
cd zimma
npm install
for d in server dashboard partner-demo app; do (cd $d && npm install); done
node demo.mjs            # other devices: scan the code on "Add a phone"
```

Open `http://localhost:5173` and sign in as `control`, `amb1` or `hosp1` with the PIN `demo`. Phone app steps are in [`app/NOTES.md`](app/NOTES.md).

## Tests

```bash
npm test                     # database rules
(cd server && npm test)      # server
(cd app && npm test)         # phone app
(cd dashboard && npm test)   # staff screens
(cd partner-demo && npm test) # demo partner
node test/rescue.mjs         # one full rescue, start to finish
node test/break.mjs          # things going wrong
```

On 25 December 2026, 321 automated tests passed across the database, server, phone app, Android background service and staff screens, plus the 44-step full rescue run and 84-step failure run. Checks verify that:

- Two ambulances cannot take the same patient, even when both tap at the same moment.
- Two people injured in one crash can each get their own ambulance.
- Two phones in the same crash create one emergency, not two.
- Hospitals cannot see each other's bed numbers, private rules or refusals.
- If the server is killed in the middle of 100 alerts, no confirmed alert is lost.
- If a partner system goes offline, it catches up and nothing arrives twice.

## Folder map

| Path | What it holds |
|---|---|
| [`app/`](app/) | Phone app (Expo, React Native) |
| [`dashboard/`](dashboard/) | Control room, ambulance, hospital, oversight and signal screens |
| [`server/`](server/) | Server and live updates (Node.js, Fastify) |
| [`db/`](db/) | PostgreSQL database rules and tests |
| [`partner-demo/`](partner-demo/) | Pretend outside dispatch system to show connectors |
| [`shared/`](shared/) | Shared types and [`shared/CONTRACT.md`](shared/CONTRACT.md) |
| [`data/open/`](data/open/) | Open map data and published counts, each with its source and licence |
| [`docs/STATUS.md`](docs/STATUS.md) | Main features, what works and what does not yet |
| [`docs/AI.md`](docs/AI.md) | Where AI is used, measured numbers, limits and where AI is not used |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Technical stack, offline Bluetooth relay and scaling |
| [`docs/BUILD.md`](docs/BUILD.md) | Android and iPhone build and drop test notes |
| [`docs/CONNECTORS.md`](docs/CONNECTORS.md) | How other apps and services can connect |
| [`docs/VOICE.md`](docs/VOICE.md) | Local voice notes to text: setup and limits |

## Safety and privacy rules

- **Never contact a real emergency number.** The server refuses to send SMS to 1122, 15, 16, 115, 130, 911, 112 or 1020. In demo mode the phone app blocks calling them.
- **Hospital data stays private.** Bed counts, reserves, blood counts and refusals never leave the hospital's own view and are never logged or sent to other hospitals, control or partners.
- **Patient data is scoped.** Name, medical card, allergies and exact location go only to control, the assigned ambulance, the accepting hospital and the person.
- **Sealed Bluetooth relay.** Nearby phones carry only encrypted bytes and cannot read the alert.
- **Local voice processing.** Voice notes stay on our own computer and are never sent to an AI company.
- **Demo data is labelled.** Every invented hospital ends in `(demo)` and every dashboard screen marks its data as demo data.

## Licence and credits

- Claude, GPT and Gemini also helped us with research, planning and code. The team is responsible for checking the work.
- Map data: © OpenStreetMap contributors (ODbL 1.0). Published Punjab counts, sources and licences are listed in [`data/open/SOURCES.json`](data/open/SOURCES.json).
- Falls dataset: Sucerquia, López and Vargas-Bonilla, *SisFall: A Fall and Movement Dataset*, Sensors 2017. The recordings are not in this repo.
- Speech: FLEURS, CC BY 4.0. Whisper, MIT.
- Sounds: ESC-50, CC BY-NC 3.0, used only for this test. YAMNet, Apache 2.0.
- Reports: Gemma 4 and DeepSeek-OCR-2, Apache 2.0.
