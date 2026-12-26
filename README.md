# ZIMMA (ذمہ)

**ZIMMA saves lives.**

![Control room with invented emergencies in Lahore](docs/screens/control.jpg)

One shared emergency record so the person, control room, ambulances, hospitals and family all see the same emergency as it happens.

[![Tests](https://github.com/Harris-py/zimma/actions/workflows/test.yml/badge.svg)](https://github.com/Harris-py/zimma/actions/workflows/test.yml)

> [!WARNING]
> **This is a hackathon demo, not an emergency service.** In a real emergency in Pakistan, call **1122**. Zimma is NOT connected to 1122, any ambulance service, any hospital or any government body. All hospital data, patients and ambulance numbers in the demo are made up. Zimma has never been tried with real patients. "ZIMMA saves lives." is our goal and is not proven.

*Zimma means "responsibility" in Urdu. The demo loads 130 Lahore hospitals and clinics from OpenStreetMap: places are real, all figures are invented.*

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer (Mac or Linux). The first start installs everything, then opens the control room.

```bash
git clone https://github.com/Harris-py/zimma.git
cd zimma
npm start
```

Sign in with `control`, `amb1` or `hosp1`, PIN `demo`. Full laptop, Android and iPhone steps: [`docs/INSTALL.md`](docs/INSTALL.md).

## The problem in Pakistan

Someone alone and unconscious cannot call. Responders do not share one record, and hospitals are often told late or not at all. Full impact plan: [`docs/IMPACT.md`](docs/IMPACT.md).

- In February 2026, Punjab's Rescue 1122 handled [187,761 emergencies](https://tribune.com.pk/story/2595489/410-killed-in-punjab-road-crashes-in-feb). About two-thirds were medical, and 37,938 were road crashes.
- In 2025, Rescue 1122 moved about 157,000 patients from one hospital to another, about [432 every day](https://www.rescue.gov.pk/Downloads/Annual%20Report%202025.pdf).
- The Punjab Healthcare Commission's [referral guidelines](https://os.phc.org.pk/downloads/GUIDELINES%20FOR%20REFERRAL-240122-For%20Uploading.pdf) say the receiving hospital should be told before a patient arrives and its acknowledgement kept.
- In [an earlier Pakistani pilot](https://www.cambridge.org/core/product/E2F92AA47F07A4500459FCF48C1E5F1D/core-reader), hospitals would not share exact bed counts because they worried about losing emergency reserves.
- Pieces exist, such as Punjab's [Public Safety app](https://play.google.com/store/apps/details?id=com.psca.ppic3.publicsafety&hl=en) and a [referral app in Khyber Pakhtunkhwa](https://play.google.com/store/apps/details?id=com.techtrack.referral), but we found no public system in Punjab linking ambulances and hospitals on one record from alert to hospital door.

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

1. **Alert starts on the phone.** Hold Help, report for someone else, or let the phone catch a hard fall or crash.
2. **Phone checks, server watches.** After a fall or crash, the phone asks "Are you OK?" in Urdu and English. The server runs the countdown so a broken phone cannot stop help.
3. **One shared record.** Control, ambulances and hospitals see the same emergency. Two phones in the same crash make one emergency, not two.
4. **One ambulance takes it.** The 3 nearest free ambulances are asked. The database locks the first "yes", so two ambulances never take the same patient.
5. **One hospital holds a bed.** The crew asks 1 to 5 hospitals. The first "yes" holds a bed in the same step, and the crew can leave for a safety-net hospital at any time.
6. **Family follows, arrival closes it.** Family contacts get a text. If they use Zimma too, an emergency card opens in their own app, also when the alert came over Bluetooth from a phone without internet. Anyone else can follow on a shared link. Arrival at the hospital closes the record for everyone.

![Phone: Help, protection and medical card](docs/screens/phone.jpg)

## How it is different

| Tool | What it does | What Zimma adds |
|---|---|---|
| Normal SOS app | Calls or texts a contact or one number | Shared live record through ambulance and hospital, offline Bluetooth relay, server-side countdown |
| Ambulance app | Dispatches one service's own vehicles | Links multiple services through [connectors](docs/CONNECTORS.md) and holds a hospital bed before arrival |
| Hospital bed list | Asks hospitals to publish live bed counts | Protected reserve: others see only "Can be asked" or "Call first", never bed counts or refusals |

## Where AI is used and where it is not

**Rule: AI may ask, suggest or read. A person decides.** AI never picks who gets help, never picks a hospital, never gives medical advice and never changes the record by itself. If every AI part is off, help still works.

| Where | What it does | Model | Runs on | What we measured |
|---|---|---|---|---|
| A person falls | Decides to ask "Are you OK?" | 120 small decision trees (XGBoost), 64 KB | The phone, offline | 94% of 1,798 acted falls found, 4 false alarms in 2,707 daily activities |
| Voice note | Writes down Urdu and shows danger words as questions | Whisper large v3 turbo. Google Gemini first, if you add a key | Our own computer (Gemini: Google) | Whisper: 23% of words wrong on 299 Urdu recordings, so a person confirms every suggestion |
| Place in a voice note | Finds a Lahore place name and offers it as a pin when the phone has no location | Fixed rules and map names, no model | Our own computer | Right place offered for 17 of 20 sentences, in a computer voice. Not tried with real callers |
| Medical report photo | Reads printed English text to fill in the card | Google ML Kit and our fixed rules | The phone, offline | The person checks every line. ML Kit's own score is not known |
| Hearing "help" or "مدد" | Sends help during the question | The phone's own speech reader | The phone | Not proven. The buttons and the countdown work without it |

The falls were acted onto mats with a sensor at the waist. No real fall has been tried. Full numbers and limits: [`docs/AI.md`](docs/AI.md). **Left out of AI on purpose:** which ambulance goes, which hospital is asked, the hospital summary and offline rules.

**See the AI work:**
- **AI page on the control screen:** runs the real fall model on invented movement and writes down your voice.
- **`Settings > Protection` on the phone:** turn fall and crash checks on and try a drop test.
- **`Medical card > Fill from a report`:** photograph a printed English report to fill in card lines for your review.

## Why these choices

From [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md):
- **Server-side countdown:** a phone smashed in a crash cannot cancel help.
- **Postgres row locks (PGlite locally):** nothing to install for the demo, same SQL on hosted Postgres, and two ambulances or hospitals can never double-claim one patient.
- **Server-Sent Events (SSE):** simpler than WebSockets, auto-reconnects, backed by a 10-second poll. No Redis yet on one server.
- **Offline paths:** Android phones carry sealed Bluetooth Low Energy alerts without pairing, plus SMS backup and a local retry queue.
- **Keep your own app:** signed two-way [connectors](docs/CONNECTORS.md) let existing services join without replacing their tools.
- **Accessibility built in:** "How to help me" on the medical card, spoken updates, vibration and silent yes/no questions.

## What runs today and what is only a demo

- **Runs today:** server, Postgres rules, 5 bilingual staff screens (control, ambulance, hospital, oversight, signals), protected reserves, 130 Lahore OpenStreetMap places (invented figures), two-way connectors with `partner-demo/`, local voice notes on a laptop, and Android app on a real phone (Samsung Galaxy A07, Android 17) with background motion/location and lock-screen alarm. Between two real Android phones: one with no internet (Wi-Fi and data off, then airplane mode) had its alert carried by the other over Bluetooth, and control had it in 4 to 5 seconds. The phones were side by side. One family text went out through a real SIM. Virtual-only so far: report scan, Twilio SMS/call simulation, and iPhone app on a virtual iPhone 17.
- **Not yet proven:** no real patients, injuries, crashes or crews; signal desk is a simulation; Android still needs many repeated drops, an outdoor walk, full-day battery and a Bluetooth distance test; iPhone tried only through Expo Go with the app open (background watch and Bluetooth relay are Android only); SMS tried only once with a real SIM; accessibility not tried with disabled users; voice notes not tested with real callers, sirens, Punjabi or Pashto.

## Tried on real phones

On 25 December 2026, in one room, with invented patients. Each was done once or twice, so these show that it works, not how often.

| What we did | What happened |
|---|---|
| Dropped a Pixel with Zimma closed | The fall model noticed it, control saw it in about 3 seconds, and "I'm OK" ended it |
| Dropped a Pixel with Zimma open, nobody answered | It asked for help by itself |
| Samsung with no internet, a Pixel beside it | The Pixel carried the alert by Bluetooth. Control had it in 4 to 5 seconds, and in 14 seconds with the Pixel locked |
| Whole rescue, from alert to closed | 91 seconds, with no real driving |
| Family text through the phone's own SIM | Arrived within 11 seconds |
| iPhone, with the app open | Drop, no answer, help asked, photos and voice note reached control |

## Tests

```bash
for d in . server app dashboard partner-demo; do (cd $d && npm ci); done   # once
npm test && (cd server && npm test) && (cd app && npm test) && (cd dashboard && npm test) && (cd partner-demo && npm test)
node test/rescue.mjs         # 44-step full rescue, start to finish
node test/break.mjs          # 84-step failure and recovery run
```

On 25 December 2026, **328 automated tests** passed across the database, server, phone app, Android background service and staff screens, plus both end-to-end runs. Checks prove: no double ambulance claim, two victims in one crash each get an ambulance, two phones in one crash merge into one emergency, hospital reserves and refusals stay private, no confirmed alert is lost if the server is killed mid-burst, and an offline partner catches up with no duplicates.

## Folder map

| Path | What it holds |
|---|---|
| [`app/`](app/) | Phone app (Expo, React Native) |
| [`dashboard/`](dashboard/) | Control room, ambulance, hospital, oversight and signal screens |
| [`server/`](server/) | Server and live updates (Node.js, Fastify) |
| [`db/`](db/) | PostgreSQL database rules and tests |
| [`partner-demo/`](partner-demo/) | Pretend outside dispatch system to show connectors |
| [`shared/`](shared/) | Shared types and [`shared/CONTRACT.md`](shared/CONTRACT.md) |
| [`data/open/`](data/open/) | Open map data and published counts, each with source and licence |
| [`docs/INSTALL.md`](docs/INSTALL.md) | Laptop, Android, iPhone and troubleshooting steps |
| [`docs/IMPACT.md`](docs/IMPACT.md) | Audience, trial metrics, adoption path, cost, scaling and limits |
| [`docs/AI.md`](docs/AI.md) | Where AI is used, measured numbers, limits and where AI is not used |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Technical stack, offline Bluetooth relay and scaling |
| [`docs/CONNECTORS.md`](docs/CONNECTORS.md) | How other apps and services connect |
| [`docs/VOICE.md`](docs/VOICE.md) | Local voice notes to text: setup and limits |

## Safety and privacy rules

- **Never contact a real emergency number.** The server refuses to text 1122, 15, 16, 115, 130, 911, 112 or 1020, and demo mode blocks calling them.
- **Hospital data stays private.** Bed counts, reserves, blood counts and refusals stay in the hospital's own view and are never logged or sent elsewhere.
- **Patient data is scoped.** Name, medical card, allergies and exact location go only to control, the assigned ambulance, the accepting hospital and the person.
- **Sealed Bluetooth relay & local voice.** Nearby phones carry only encrypted bytes; voice notes stay on our own computer, unless you add a Gemini key. Then they are sent to Google.
- **Demo data is labelled.** Every invented hospital ends in `(demo)` and every staff screen marks its data as demo data.

## Licence and credits

- Map data: © OpenStreetMap contributors (ODbL 1.0). Published Punjab counts, sources and licences: [`data/open/SOURCES.json`](data/open/SOURCES.json).
- Falls dataset: Sucerquia, López and Vargas-Bonilla, *SisFall: A Fall and Movement Dataset*, Sensors 2017 (recordings not in this repo).
- Speech: FLEURS (CC BY 4.0), Whisper (MIT). Sounds: ESC-50 (CC BY-NC 3.0, test only), YAMNet (Apache 2.0). Reports: Gemma 4 and DeepSeek-OCR-2 (Apache 2.0).
