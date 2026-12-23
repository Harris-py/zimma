# Zimma (ذمہ)

**One emergency. One shared record. The control room, ambulances and hospitals see the same thing.**

*Zimma means "responsibility" in Urdu. It's a hackathon project for Pakistan, made for everyone.*

> [!WARNING]
> **This is a prototype, not an emergency service.** In a real emergency in Pakistan, call **1122**. No emergency service, hospital or government body has joined Zimma.

## The problem

In February 2026, Punjab's Rescue 1122 handled [187,761 emergencies](https://tribune.com.pk/story/2595489/410-killed-in-punjab-road-crashes-in-feb). About two-thirds were medical, and 37,938 were road crashes.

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

**3. It's honest about who is watching.** The app will show "Network on" only while a real person is on duty nearby.

Some of the pieces already exist. Punjab's [Public Safety app](https://play.google.com/store/apps/details?id=com.psca.ppic3.publicsafety&hl=en) offers emergency alerts, and a [referral app in Khyber Pakhtunkhwa](https://play.google.com/store/apps/details?id=com.techtrack.referral) connects hospitals. Our aim is to **connect the steps between them**.

## What works today

| Part | Status |
|---|---|
| Database rules | **Working:** 63 checks pass on a local test database |
| Android and iPhone app | Planned, not built yet |
| Live dashboard | Planned, not built yet |
| Protected reserve | Designed, not built yet |
| Connectors | Designed, not built yet |

The checks cover cases such as:

- Two ambulances can't take the same patient.
- Two people injured in one crash can each get their own ambulance.
- Two phones in the same crash create one emergency, not two.
- Hospitals can't see each other's refusals.
- Strangers can't see where the emergency is.

In the demo, all patients, ambulances and hospitals will be invented.

## How AI is used

- **On the phone, without internet:** simple rules use the motion sensors to decide when to ask, "Are you OK?"
- **Planned:** reading a printed medical report to fill in a medical card. The person confirms every detail.
- **Never:** AI doesn't decide who gets help, how badly someone is hurt or which hospital they go to.

Claude, GPT and Gemini also helped us with research, planning and code. The team is responsible for checking the work.

## Limits

- It can't send an alert if the phone is destroyed or has no signal.
- Some crashes will be missed, and some alarms will be false. We haven't measured how many yet.
- In the first version, fall and crash detection works only while the app is open.
- It can't create ambulances or beds that don't exist.

## Try the database checks

You need [Node.js](https://nodejs.org).

```bash
git clone https://github.com/Harris-py/zimma.git
cd zimma
npm install
npm test
```

## What's in this repo

| Folder | What it holds |
|---|---|
| [`db/`](db/) | The database rules and their checks |
| [`app/`](app/) | The phone app (coming next) |
| [`dashboard/`](dashboard/) | The live screens (coming next) |
| [`docs/BUILD.md`](docs/BUILD.md) | How we're building it for Android and iPhone |
| [`docs/CONNECTORS.md`](docs/CONNECTORS.md) | How other apps could connect |

## What's next

1. The Help button and live map
2. Ambulance and hospital accept, with the protected reserve
3. The drop test and Urdu alarm
4. The first connector, using a demo partner app
5. After the hackathon: a supervised trial with one hospital that runs its own ambulances
