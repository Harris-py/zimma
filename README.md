# Zimma (ذمہ)

**One emergency. One shared record. The control room, ambulances and hospitals see the same thing.**

*Zimma means "responsibility" in Urdu. It's a hackathon project for Pakistan, made for everyone.*

> [!WARNING]
> **This is a prototype, not an emergency service.** In a real emergency in Pakistan, call **1122**. No emergency service, hospital or government body has joined Zimma.

## The problem

In February 2026, Punjab's Rescue 1122 handled [187,761 emergencies](https://tribune.com.pk/story/2595489/410-killed-in-punjab-road-crashes-in-feb). About two-thirds were medical, and 37,938 were road crashes.

In 2025, Rescue 1122 also moved about 157,000 patients **from one hospital to another**, about [432 every day](https://www.rescue.gov.pk/Downloads/Annual%20Report%202025.pdf).

Two things can go wrong:

- **Nobody calls.** Someone who is alone and unconscious can't ask for help.
- **Nobody shares.** We found no public system in Punjab where ambulance services and hospitals all follow the same emergency, from the first alert to the hospital door.

Hospitals also have a reason not to share. In [an earlier Pakistani pilot](https://www.cambridge.org/core/product/E2F92AA47F07A4500459FCF48C1E5F1D/core-reader), they worried about losing their emergency reserves and being pressured to give them away.

## Our idea

```mermaid
flowchart LR
    A[Help button] --> Z((One shared<br/>record))
    B[Report for<br/>someone else] --> Z
    C[Phone detects<br/>a hard fall or crash] --> Z
    P[Other apps<br/>through connectors] --> Z
    Z --> D[Control room]
    Z --> E[Ambulances]
    Z --> F[Hospitals]
    Z --> G[Family]
```

1. **An alert starts.** Someone taps a button, reports for another person, or their phone notices a hard fall or crash.
2. **The phone checks first.** After a fall or crash, it asks in Urdu, "Are you OK?" Silence sends the alert.
3. **Everyone sees one hotspot.** The control room, nearby ambulances and hospitals see it together.
4. **One ambulance takes it.** The nearest are asked, and the first to accept goes.
5. **One hospital says yes.** The crew says what the patient needs. The crew never has to wait for a reply.
6. **Arrival closes it for everyone.**

## What makes it different

**1. Hospitals can join without showing their beds.** Each hospital keeps a **protected reserve**. Others see only "Can be asked" or "Call first", never a number. We propose that a government health regulator sets the limit.

**2. Nobody has to replace their app.** Through [connectors](docs/CONNECTORS.md), other emergency apps, ambulance services and hospitals could share one emergency with Zimma and get updates back.

**3. It's honest about who is watching.** The app shows "Network on" only while a real person is on duty nearby.

Some of the pieces already exist. Punjab's [Public Safety app](https://play.google.com/store/apps/details?id=com.psca.ppic3.publicsafety&hl=en) offers emergency alerts, and a [referral app in Khyber Pakhtunkhwa](https://play.google.com/store/apps/details?id=com.techtrack.referral) connects hospitals. Our aim is to **connect the steps between them**.

## What works today

| Part | Status |
|---|---|
| Server and shared record | **Working** on a laptop, with live updates to every screen |
| Phone app (Expo) | **Working on a real Android phone**, in English and Urdu. The new installed Android app also watches while closed or locked, checked only on a virtual phone so far. It opens on a virtual iPhone, not yet tried on a real one |
| Control room, ambulance and hospital screens | **Working**, in English and Urdu |
| Protected reserve | **Working:** others see only "Can be asked" or "Call first" |
| Connectors | **Working** with our own demo partner, both ways. No real organisation is connected |
| Signals for ambulances | **Simulation only.** No real signal is changed |
| Help for people with disabilities | **Built:** "How to help me" on the medical card, spoken updates and vibration. No disabled person has tried it yet |
| Short hospital summary | **Working**, made only from facts a person confirmed |
| Voice notes to text (person and crew) | **Working** on a laptop, tested only with a computer voice. [How it works](docs/VOICE.md) |
| Phones nearby carry an alert when there is no internet (Android) | **Working** between a virtual phone and a pretend one over a simulated Bluetooth radio. Not yet tried between two real phones |
| SMS | Built, not yet tested with a real SIM |

**For the full picture, read [Where Zimma is now](docs/STATUS.md).**

The checks cover cases such as:

- Two ambulances can't take the same patient, even when both tap at the same moment.
- Two people injured in one crash can each get their own ambulance.
- Two phones in the same crash create one emergency, not two.
- Hospitals can't see each other's bed numbers, private rules or refusals.
- If the server is killed in the middle of 100 alerts, no confirmed alert is lost.
- If a partner's system is off for a while, it catches up and nothing arrives twice.

All patients, ambulances and hospital figures in the demo are invented. Hospital names carry "(demo)".

## How AI is used

- **On the phone, without internet:** a 64 KB model tells a fall from daily movement, and simple rules catch a dropped phone or a crash. They only decide when to ask, "Are you OK?"
- **On our own computer:** an Urdu voice note becomes text, and danger words are shown as questions. Nothing changes until a person confirms. Voice notes aren't sent to an AI company.
- **On the phone, without internet:** reading a printed medical report to fill in a medical card. The person confirms every detail.
- **Never:** AI doesn't decide who gets help, how badly someone is hurt or which hospital they go to.

Every test, number and limit, and the places where we chose not to use AI: [`docs/AI.md`](docs/AI.md).

Claude, GPT and Gemini also helped us with research, planning and code. The team is responsible for checking the work.

## Limits

- It can't send an alert if the phone is destroyed. With no signal, it needs another Zimma phone nearby (Android), or it waits.
- Some crashes will be missed, and some alarms will be false. We tested only acted falls from public recordings, not real ones.
- On iPhone, fall and crash checks work only while the app is open.
- It can't create ambulances or beds that don't exist.

## Run the demo

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/Harris-py/zimma.git
cd zimma
npm install
for d in server dashboard partner-demo app; do (cd $d && npm install); done
node demo.mjs            # other devices: scan the code on "Add a phone"
```

Open http://localhost:5173 and sign in as `control`, `amb1` or `hosp1` with the PIN `demo`. The phone app's steps are in [`app/NOTES.md`](app/NOTES.md).

To run the checks:

```bash
npm test                 # database rules
(cd server && npm test)  # server
node test/rescue.mjs     # one full rescue, start to finish
node test/break.mjs      # things going wrong
```

## What's in this repo

| Folder | What it holds |
|---|---|
| [`app/`](app/) | The phone app |
| [`dashboard/`](dashboard/) | Control room, ambulance, hospital, oversight and signal screens |
| [`server/`](server/) | The server and live updates |
| [`db/`](db/) | The database rules and their checks |
| [`partner-demo/`](partner-demo/) | A pretend outside system, to show the connectors |
| [`shared/`](shared/) | The agreed messages between all parts |
| [`data/open/`](data/open/) | Open map data and published counts, each with its source and licence |
| [`docs/STATUS.md`](docs/STATUS.md) | Main features, what works and what doesn't yet |
| [`docs/AI.md`](docs/AI.md) | Where AI is used, what we measured, and where we chose not to use it |
| [`docs/VOICE.md`](docs/VOICE.md) | Voice notes to text: how to start it, and its limits |
| [`docs/CONNECTORS.md`](docs/CONNECTORS.md) | How other apps could connect |

## What's next

1. Test the installed app on a real Android phone with a drop test and an outdoor walk, then a real iPhone
2. Test the SMS path with a real SIM
3. Have fluent Urdu speakers check every sentence
4. After the hackathon: a supervised trial with one hospital that runs its own ambulances
