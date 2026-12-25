# Where Zimma is now

*Updated 25 December 2026.*

> [!WARNING]
> **Zimma is a prototype, not an emergency service.** In a real emergency in Pakistan, call **1122**. No emergency service, hospital or government body has joined. Every patient, ambulance and hospital number in the demo is invented.

## In short

- **The demo runs from start to finish.** A person asks for help, an ambulance accepts, a hospital says yes, and everyone sees the same record.
- **It has been used on a real Android phone**, in English and Urdu.
- **It has not been used by a real ambulance crew, hospital or control room.** That needs their permission and a supervised trial.

## Main features

### 1. One shared record (the main idea)

The person, control room, ambulances and hospitals all follow **one** emergency. When one of them does something, the others see it.

- The nearest ambulances are asked, and **the first to accept gets it**. Two can never take the same patient.
- Two people hurt in one crash can each get their own ambulance and hospital.
- Name, allergies, condition and exact place stay hidden until someone accepts.

### 2. Hospitals can join without showing their beds

Each hospital keeps a **protected reserve**. Others see only "Can be asked" or "Call first", never a number, a rule or a reason.

### 3. Nobody has to replace their system

An outside system can send an emergency to Zimma and get updates back. If its connection drops, it catches up, and nothing arrives twice. It works with our own pretend dispatch system. See [CONNECTORS.md](CONNECTORS.md).

### 4. The phone app

| Feature | What it does |
|---|---|
| **Help** | Hold for one second, or tap and confirm |
| **Fall and crash check** | Asks "Are you OK?" in Urdu and English. Silence sends the alert. In the installed Android app it also works while Zimma is closed or the phone is locked. On iPhone, only while the app is open |
| **Help someone else** | Sends their place: your location, or a pin you set on a map or find by street name (the search works offline). Up to 3 photos before sending, what happened in one tap, and how the team should reach a helper who cannot hear, speak, see well or get there. Never mixes in your own medical card |
| **Medical card** | Allergies, medicines, blood group and family. An empty allergy line says "NOT FILLED", never "none" |
| **Find them** | Shows the way with the camera. On phones without a compass, it estimates from your walk |
| **Silent questions** | Control asks "Is it safe to talk?" and the person taps an answer |
| **Weak internet** | Says "Not sent yet" honestly, and sends by itself when the internet returns |
| **No internet at all** | Shows one step at a time: airplane mode, Wi-Fi or data, Bluetooth. Meanwhile any Zimma phone nearby can carry the alert, see below |

**Another phone joins with one scan.** On the sign-in page, open "Add a phone" and scan the code. The phone gets the Android app and connects by itself, with no address to type. It must be on the same Wi-Fi or hotspot. The person always confirms the connection.

**A phone nearby can carry the alert (Android).** Without internet, the alert is sealed and offered over Bluetooth. A Zimma phone close by takes it, passes it on up to three times, and brings it to the server when it has internet. The carrier cannot read it. Many phones may bring the same alert, and it stays one emergency. The first phone says "A phone nearby brought your request to the control room" only when the server itself has confirmed it. People choose to carry for others with one switch.

### 5. For people with disabilities

- **"How to help me"** on the medical card: blind, deaf, cannot speak, uses a wheelchair, or gets confused easily. The crew sees what to do, such as "Say who you are before you touch them."
- **Spoken updates and vibration** when something changes. They are on by themselves if the saved card says blind, and stop if it is not safe to make noise.
- Large text, screen reader labels and less movement are supported.

### 6. AI that suggests, and a person who decides

An Urdu voice note is written down on our own computer, and danger words are shown as questions. **Nothing changes until a person taps.** Voice notes are not sent to an AI company. See [VOICE.md](VOICE.md).

**A person falling.** Small decision trees on the phone tell a fall from daily movement, and then only ask "Are you OK?". On public recordings of 38 people they found 94% of acted falls. Our first rule found 11%.

Every use of AI, every test and every limit: [AI.md](AI.md).

The ambulance crew can also speak: "Bleeding stopped, patient awake." The text comes back as questions, and the crew taps the ones that are right.

**Hospital summary.** The doctor first reads one short line, such as "Road crash. Fire. Not awake, heavy bleeding (checked by the crew, 3 min ago)." It uses only facts a person confirmed, in fixed words. It is not written by AI.

### 7. Screens for each job

| Screen | What it does |
|---|---|
| **Control room** | Live queue and map, who goes, calls, silent questions |
| **Ambulance** | Accept, drive, ask a hospital, check the patient |
| **Hospital** | Who is coming, yes or no, beds, blood, teams on duty |
| **Oversight** | Totals for government. No patient names |
| **Signal desk** | A **simulation** of green lights on the way. No real signal is changed |

## What is ready, and what is not

| Part | State |
|---|---|
| Server, shared record, all five staff screens | **Working** |
| Android phone app | **Working** in Expo Go on a Samsung Galaxy A07 |
| Installed Android app (APK) | **Built.** Checked on a virtual Android 17 phone, see below, and since 25 December on a real Samsung Galaxy A07: a full rescue, the watch while closed, and the alarm on a locked phone. A real drop and a full day of battery are still to do |
| Listening for "help" or "مدد" during the question | Built, **not proven**. It needs a speech language on the phone. The virtual phone offered Hindi, not Urdu, and that download failed |
| iPhone app | **Built with Xcode** and used on a virtual iPhone 17: setup, connect, Help, map and the first question. Not yet tried on a real iPhone. The background watch and the nearby phones are Android only |
| A phone nearby carries the alert | **Working** in both directions between the real app on a virtual phone and a pretend phone, over a simulated Bluetooth radio. **Not tried between two real phones**, so the distance and battery use are not known |
| Fall model | In the Android app. Tested on public recordings of acted falls. **No real fall on a real phone yet** |
| Hospital summary | **Working** on the hospital screen, in English and Urdu |
| Voice notes to text, from the person and the crew | **Working** on a laptop with a computer voice. Takes a few seconds, up to about 20 for the crew. Not yet tested with real people or siren noise |
| "How to help me" and spoken updates | **Built.** The screens were checked on a real phone. The voice was not heard yet, and no blind or deaf person has tried it |
| SMS backup | Built. Not tested with a real SIM |
| Reading a printed medical report | **Working** with the internet off, on a virtual phone with one clear invented report. Not tested with real paper. The person confirms every line |
| Real drop, long outdoor walk | **Not tested** |
| Link to 1122, a hospital or any real system | **None** |

## How it was checked

On 25 December 2026, all of these passed:

| Checks | Passed |
|---|---|
| Server | 118 |
| Phone app | 115 |
| Android background part | 14 |
| Staff screens | 54 |
| Database rules | 20 |
| **Total automated tests** | **321** |

Two longer runs also passed against a real running server: one full rescue (44 steps) and one where things go wrong (84 steps).

**The installed Android app, on a virtual phone with a pretend fall:**

| Check | Result |
|---|---|
| Zimma closed, phone locked | The screen woke and asked "Are you OK?" in both languages |
| No answer | Control received it, with the place |
| "I'm OK" on the locked screen | Control saw a false alarm |
| Server off, then on | "Not sent yet", then it arrived once, about 7 seconds later |
| Phone restarted, Zimma not opened | Protection came back after about a minute |

**No internet, with a pretend second phone (25 December):**

| Check | Result |
|---|---|
| Zimma carries a stranger's alert, online | Delivered within 3 seconds of meeting |
| Zimma carries it while locked and the server is off | Kept it, then delivered it a few seconds after the server came back |
| Zimma asks for help and cannot reach the server | The other phone took it, and Zimma then said "Your request arrived" |
| What the carrier could see | Only sealed bytes |
| The same alert delivered 21 times | One emergency |
| Airplane mode on | The screen says so, and opens the right setting |

Not checked: a real fall, a real crash, loudness, battery use, and phones that stop apps to save battery.

The checks include two ambulances accepting at the same moment, the server being killed in the middle of 100 alerts, a partner going offline, and hospitals trying to see each other's private numbers.

**We have not measured** how many real crashes the phone misses, or how many false questions a normal day brings. What we did measure, on public recordings, is in [AI.md](AI.md).

## Who would need to join (Punjab)

| Level | Body | Its part |
|---|---|---|
| Top | [Punjab Emergency Council](https://rescue.gov.pk/LegislationLaw.aspx), chaired by the Chief Minister | Policy and budget for 1122 |
| Lead | Emergency Services Department (Rescue 1122) | Ambulances and rescue |
| Teaching hospitals | Specialized Healthcare and Medical Education Department | Their hospitals |
| District hospitals | Health and Population Department | Their hospitals |
| Rules | [Punjab Healthcare Commission](https://os.phc.org.pk/licensingIntro.aspx) | Licences and standards |

The Commission's [referral guidelines](https://os.phc.org.pk/downloads/GUIDELINES%20FOR%20REFERRAL-240122-For%20Uploading.pdf) already say the receiving hospital should be told before a patient arrives, and its acknowledgement kept.

**Start small:** one hospital and one ambulance station with invented cases, then a supervised trial, then one district.

## How it is built

One server holds the record. Everything else is a separate part around it.

| Folder | Part |
|---|---|
| `app/` | Phone app (Expo, React Native) |
| `dashboard/` | Staff screens (React, MapLibre) |
| `server/` | Server (Node.js, Fastify). Voice AI is in `server/src/ai/` |
| `db/` | Safety rules inside the database (PostgreSQL) |
| `partner-demo/` | A pretend outside system |
| `shared/` | The messages all parts agree on |

**Maps:** OpenStreetMap for staff screens, Google Maps on the phone and for driving, OSRM for routes. The public OSRM server is fine for a demo, not for real patients.

## What comes next

1. Run the installed app on a real Android phone: a safe drop test, loudness, listening, a full day of battery, and an outdoor walk. Then a real iPhone
2. Test voice notes with real Urdu speakers
3. Ask blind, deaf and wheelchair users to try it
4. Test SMS with a real SIM
5. Group the server into clear modules: ambulance, hospital, connectors, AI
6. Talk to one hospital and one 1122 station about a supervised trial
