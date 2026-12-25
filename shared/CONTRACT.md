# Contract: read this before writing code

Types are in `types.ts`. All JSON. Errors: `{ "error": "short plain English" }` with a 4xx status. Server port **4200**, binds `0.0.0.0`. Auth: `Authorization: Bearer <token>`.

## Rules nobody may break
1. **One ambulance per patient, first yes wins.** The database decides (existing SQL functions), never the client.
2. **Nobody but the hospital itself ever receives bed counts, reserve or blood counts.** Not control, not in logs, not in errors. Others get `can_be_asked` / `call_first` only. A hospital never sees another hospital's refusal.
3. **Medical profile and media** go only to control, the assigned unit, the accepting hospital and the person. Hospitals not accepting see a rounded location.
4. **Send first, look second.** Photos and voice are uploaded after the emergency exists and never delay it.
5. **Only the I'm OK button cancels a check.** Silence opens the emergency **on the server**, even if the phone is dead. After it opens, "I'm safe" only raises a flag; control must phone and close it.
6. **A crew never waits for a hospital.** It can leave for a safety-net hospital at any time.
7. **Never contact a real emergency service.** The server refuses to send SMS to 1122, 15, 16, 115, 130, 911, 112 or 1020 (rule below). In demo mode the phone app shows "Demo: no call was made" in place of opening the dialler for those numbers.
8. **Everything invented is labelled.** Real Lahore hospital names from `data/lahore.json` always end in " (demo)" when they have any status, and every dashboard page shows "Demo data. Not real availability."
9. Simulated and real records use the same code path; simulated ones have `sim: true`.

## Endpoints
| Who | Call | Body -> result |
|---|---|---|
| all | `GET /api/health` | `{ok,networkOn}` |
| all | `GET /api/config` | `{demoMode,center:[74.3436,31.5497],smsNumber:string\|null,networkOn,checkSeconds,relayKey}`. `relayKey` is the server's public key for sealed alerts |
| all | `GET /api/places` | `data/lahore.json` content |
| staff | `POST /api/login` `{account,pin}` | `{token,me}`. Accounts: `control`, `amb1`..`amb6`, `hosp1`..`hosp6`. `GET /api/accounts` lists `{account,role,label}`. PIN from env `DEMO_PIN`, default `demo` |
| phone | `POST /api/device` `{deviceId}` | `{token,me}` (role person; same deviceId = same person) |
| all | `GET /api/state` | `State`, already filtered for this role |
| all | `GET /api/stream?token=` | SSE. `event: change` `data: {"v":n}` when anything changed (at most 2 per second), `: ping` every 15 s. Client then refetches `/api/state`. Clients also refetch every 10 s as a safety net |
| person | `GET` / `PUT /api/me/profile` | `Profile` |
| person | `POST /api/emergencies` | `{clientId,kind,lat,lng,accuracyM?,locationAt,note?,people?,demo?,sensor?}` -> `Emergency`. `clientId` makes retries safe. `fall`/`crash` start as `checking`; others open at once |
| person | `POST /api/relay` `{sealed}` | another phone's alert, brought by this one. `sealed` holds `{deviceId,body}`, where `body` is what `POST /api/emergencies` takes. Returns only `{receipt}`, which just the first phone can open. The carrier learns nothing. Same `clientId` rule: ten phones bringing it make one emergency. Older than 24 hours: 410 |
| person | `GET /api/emergencies/:id` | `Emergency` |
| person | `POST /api/emergencies/:id/ok` \| `/send-now` \| `/safe` \| `/location` `{lat,lng,accuracyM?,at}` | `Emergency` |
| person, assigned ambulance | `POST /api/emergencies/:id/media` | multipart: `file`, field `kind`, optional `seconds`. Max 8 MB; jpeg, png, m4a, mp4 audio, webm audio, wav -> `Media`. A crew sends only `injury` and `voice` |
| any allowed | `GET /api/media/:id` | the file (also accepts `?token=`) |
| person | `POST /api/emergencies/:id/going` | a bystander says "I'm going"; count only |
| ambulance | `POST /api/emergencies/:id/respond` `{yes,reason?}` | `{result:'accepted'\|'declined'\|'closed'\|'busy'}` |
| ambulance | `POST /api/emergencies/:id/arrived` \| `/nobody-there` \| `/add-patient` | `Emergency` |
| ambulance | `POST /api/emergencies/:id/ask-hospitals` `{needs,urgency,age,note,treatment,blood?,targets:string[]}` 1 to 5 | `Emergency` |
| ambulance | `POST /api/emergencies/:id/leave` `{hospitalId?}` | accepted hospital, or a safety-net one |
| ambulance | `POST /api/unit` `{onDuty?,lat?,lng?}` | `Unit` |
| hospital | `POST /api/referrals/:id/answer` `{yes,reason?,confirmedBy?}` | `{result}`. A yes holds one bed of the matching kind |
| hospital | `POST /api/referrals/:id/arrived` | hold becomes occupied; emergency closes for everyone |
| hospital | `POST /api/referrals` `{needs,urgency,age,note,reason,treatment,blood?,targets}` | send a patient to another hospital |
| hospital | `POST /api/referrals/:id/depart` `{hospitalId?}` \| `/cancel` | `Referral` |
| hospital | `PUT /api/hospital/beds` `{bed,total,occupied,reserve}` \| `PUT /api/hospital/blood` `{group,bags}` \| `PUT /api/hospital/info` `{services?,dutyDoctor?}` | own data |
| control | `POST /api/emergencies/:id/assign` `{unitId}` \| `/add-patient` \| `/close` `{reason}` \| `/note` `{text}` | `Emergency` |
| control | `POST /api/control/emergency` | control enters a phone caller's emergency |
| control | `POST /api/sim` `{running?,perMinute?,speed?,auto?}` \| `/api/sim/burst` `{count}` \| `/api/sim/reset` | `Sim`. Reset removes only `sim: true` records |
| control | `POST /api/sms/simulate` `{number,text}` | pretends an SMS arrived, same path as a real one |
| control | `GET /api/ai` | `{voice:boolean}`. True when the voice AI is set up and answers within 1 s |
| control | `POST /api/ai/try` | multipart: `file` (same audio types and 8 MB limit as voice upload) -> `{text:string\|null,signs,ms}`. One at a time (429 if busy, 503 if off); saves nothing |
| control, assigned crew | `POST /api/emergencies/:id/replace` | `{reason, unitId?}` before the crew leaves for a hospital. Same record, asks other units, the old unit goes off duty |
| hospital | `POST /api/referrals/:id/withdraw` | `{reason}` takes back a yes, only before the crew leaves. The bed is free again |
| gateway | `POST /api/sms/inbound` | webhook of the open-source "SMS Gateway for Android" (docs.sms-gate.app), event `sms:received`, signature checked with env `SMS_WEBHOOK_KEY` |
| partner | `POST /v1/emergencies` with `X-Zimma-Key` | see `docs/CONNECTORS.md`; same `external_id` never creates two |

## SMS text
The phone's offline fallback writes: `ZIMMA HELP <kind> <lat>,<lng> <minutes since that location> <name>`. Also accept lower case, missing parts and Urdu "مدد". No location: open it with `needsHuman`, at the city centre, with the note "Location unknown. Phone the sender." Same sender within 10 minutes joins the same emergency. Reply: `Zimma: we got your request <code>. If you can, also call 1122.` Replies containing `SAFE` set the safe flag.

## Rulings after the app was built
1. **Emergency number rule.** Keep digits only (Urdu and Arabic digits count as digits). Drop a leading `0092`, `+92`/`92` or `0`. Blocked when what is left is exactly 1122, 15, 16, 115, 130, 911, 112 or 1020, or is a 2 to 4 digit area code followed by one of the four-digit or three-digit codes with 7 digits or fewer in all (042-1122). Everything else is allowed: 0300 1231122 is an ordinary mobile and must work.
2. **Media retries.** The upload has a `clientId` field made on the phone. The same `clientId` on the same emergency returns the first Media and stores nothing new.
3. `Emergency.clientId` is returned to the person who created it, and to nobody else.

4. **Who said each answer.** `Answers.from` keeps a source and time for each answer. Each one is judged alone: an older answer never replaces a newer one to the same question. `by` and `at` belong to the newest. Older records have only those two.
5. **Voice text.** `Media.heard` goes to control and the assigned unit only. The accepting hospital can play the note, but gets neither the text nor the suggestions. Dangers reach a hospital only after its yes.
6. **A joined report** adds one private line for control with its kind, people and note. Nothing in the emergency changes by itself.
