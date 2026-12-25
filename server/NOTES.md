# Zimma server

## Run
    npm install
    npm run dev        # restarts on edits, port 4200
    npm start
    npm test           # API tests, in-memory database. Files run in parallel, about 40 s
    npm run typecheck
    npm run load       # 200 phones at once, 100 streams, 1 partner. Uses its own empty database
    cd .. && npm test  # SQL tests

The demo database is in `.data/`. Delete it (with the server stopped) to start clean. An older `.data/` without
`connect.sql` or `round3.sql` is upgraded at the next start. If you reset it, also delete `partner-demo/.data/`.

With Demo Dispatch, give both programs the same two values:

    PARTNER_DEMO_KEY=zk_FAKE_dev_only_demo_dispatch PARTNER_DEMO_SECRET=FAKE_dev_only_signing_secret npm start

## Environment
| Name | Meaning |
|---|---|
| `PORT` | default 4200 |
| `DEMO_PIN` | staff PIN. Default `demo`; must be set when `NODE_ENV=production` |
| `DATABASE_URL` | use a Postgres server in place of `.data/` |
| `CORS_ORIGINS` | extra web origins, comma separated. Local network addresses are always allowed |
| `SMS_URL`, `SMS_USER`, `SMS_PASS` | SMS Gateway for Android. Missing: messages are logged as `not_configured` |
| `TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM` | send texts with Twilio in place of the Android phone. Needs an upgraded account: the free trial does not list Pakistan and does not allow our own text |
| `TWILIO_CALL` | `on`: also ring each family contact and read the alert aloud, twice |
| `SMS_WEBHOOK_KEY`, `SMS_NUMBER` | checks incoming SMS; number shown to phones |
| `PARTNER_DEMO_KEY`, `PARTNER_DEMO_SECRET` | makes the "Demo Dispatch" connection. Ignored in production |
| `ROUTES` | `off`: never ask router.project-osrm.org, every route is a straight line. Set it for tests and offline demos |
| `RELAY_KEY` | optional private key that opens sealed alerts. Missing: one is made once and kept in the database |
| `PUBLIC_URL` | start of the location link in a text message. Default: the address control uses |
| `ZIMMA_KEYS` | old way to list partner keys. Each may only report emergencies. Prefer the Connections screen |

## How connectors work
- `db/connect.sql`: triggers write one row per interested partner at commit. That row is both the feed and the webhook
  outbox. `feed_data()` and `unit_data()` are the only two functions that decide what a partner sees.
- `src/partner.ts`: every partner call, pushed or pulled, goes through `handle()`. `src/deliver.ts`: webhooks and polling.
  `src/reach.ts`: the only code that calls an address somebody typed in. `src/links.ts`: control, import, share, family.
- A webhook is tried six times, then marked `failed` and the next ones go on. The partner sees the gap in `seq` and reads the
  missing one from `/v1/changes`; reading past it, Retry, or off and on again clears it. A retried one can arrive after newer
  ones, so a partner must ignore a `seq` older than what it holds for that emergency.
- A new connection (or one that gains the `emergencies` scope) first gets every open emergency, oldest first.
- Hospital software (`src/partnerHospital.ts`, scope `referrals`, only hospitals tied to that connection):
  `GET /v1/hospitals/:id/nearby`, `GET .../requests`, `POST .../requests/:requestId/answer` `{yes,reason?,confirmed_by?,at}` or `{advise:{needs,text?},at}`,
  `PUT .../services/:need` `{take,keep?,until?,at}`, `PUT .../beds` `{bed,total,occupied,reserve,down?,at}`, `POST .../ready/:zimmaId` `{ready,at}`.
  Events `request.opened`, `request.updated` carry no clinical note. Scope `signals`: `signal.wanted`, `signal.cleared`, `signal.done`.
- Changes are kept 7 days, delivered ones 1 day. A partner away longer than that misses changes.

## An alert carried by another phone
`src/relay.ts`, `db/relay.sql`. A fresh P-256 key per alert, HKDF-SHA256, then AES-256-GCM. Sealed bytes: version `1`, the sender's one-time public key (65),
nonce (12), text and tag. The receipt is sealed for the first phone with the same shared secret. The key is private data: it is never logged or sent.
A carried alert goes through the same function as a normal one, and its history says "Brought by another phone nearby".

## Features F1 to F6 and round 3
- `db/round3.sql`: tables, `need_public` (the only public word per need), `patient_card()` (whose medical card), `injury_open()` (who may open a photo).
- `src/view.ts` is still the only place that decides who sees what. `src/facts.ts`: F1 to F6 and dangers. `src/ward.ts`: everything a hospital
  keeps about itself. `src/blood.ts`, `src/oversight.ts`, `src/roads.ts` (routes), `src/junctions.ts` (signals), `src/simExtras.ts` (simulator).
- Timeline lines have three levels: open, `circle` (control, assigned crew, accepting hospital, person), `private` (control).
- Calls not spelled out in the contract: `PUT /api/hospital/rules|kit|flow`, `POST /api/hospital/casualties`, `PUT /api/hospital/casualties/:id`,
  `POST /api/referrals/:id/police` `{yes}`, `GET /api/referrals/:id/slip`, `POST /api/blood-requests/:id/answer|sent|received|cancel`,
  `PUT /api/oversight/reserve-limit` `{percent}`, `PUT /api/hospital/on-call` with `handOver:true`, `POST /api/hospital/disaster` with `hospitalId` from control.
- Hospital answer with advice: `POST /api/referrals/:id/answer` `{advise:{needs,text?}}`. A crew may call `ask-hospitals` again while nobody has said yes.
- Upload an injury photo: kind `injury`, field `body_part`. It appears in `Emergency.injuries` and `Referral.injuries`, not in `media`.
- Give a big query a name (third argument of `query`) to keep its plan. PGlite planned the emergency query for 5 ms and ran it in 1 ms.

## Tested
- 72 API tests (4 of them groups) and 19 SQL tests: all pass. Type check clean. `node test/rescue.mjs`: 44 of 44.
- Leak tests search the full JSON of every role, a partner feed, shared screen and family page. Breaking the filter on purpose made them fail.
- Load: 200 simultaneous emergencies, 100 streams, 1 partner: p95 about 1450 ms (was about 2400 on the same laptop), 0 errors.
- Started once from a copy of an older `.data/` with the real route service: upgrade, a real road route, simulator, signal desk.

## Not done or not tested
- Never run against a real Postgres server, only PGlite. The deadlock retry and the lock in `feed_open()` are untested there.
- Never sent a real SMS; no gateway phone was available.
- Webhook signing secrets are stored readable in the database, because we must sign with them.
- Demo Dispatch does not use the new hospital and signal calls; they were tested with a fake partner.
- Blood banks on the map have no login, so a request to one is marked `phone`.

## Contract points
1. Feed data has two extra fields: `sim:true` on invented emergencies (rule 8) and `patient` after acceptance.
2. Unit positions are also rounded for partners without the exact place, and on shared screens. An exact ambulance at the
   scene would give the patient's exact place away.
3. A receiving hospital sees `open` where the sender sees `escalated`: that word would reveal that the others refused.
4. Control cannot assign a partner's unit or a transport unit. Partners accept for themselves.
5. After `arrived`, a partner crew can only say `done`. It cannot ask hospitals or leave for one.
6. `emergency.closed` does not say whether it was a false alarm except through `status`.
7. For viewers without the exact place, the area name is worked out from the rounded position, so it can be the area next
   door to the one control sees. Using the exact position would have given away more than the rounding allows.
8. The number rule would allow `0092 42 15`. We also refuse anything under 7 digits after the prefix.
9. Injury photos are in their own field, because adding a value to `Media.kind` broke the phone app's type check.
10. "Old after 2 hours" also counts for beds. A demo server left alone for 2 hours shows every logged-in hospital as Call first until somebody taps.
11. An advising hospital is neither yes nor waiting, so it loses the photos. It may still say yes later.
12. In a referral `bringTo.gate` is a door. The older `gate` field (stable or not) is something else.
13. Blood stock counts red cells only. Plasma and platelets can be asked for, but change no number.
14. Reasons for a no are typed freely, so oversight shows a reason only when it was given five times or more; rare ones become "other".
15. A route to the patient ends at the patient. The signal desk therefore sees the place, but no person, kind or code.
16. `signal.*` events name the unit and signal, not the emergency.
17. Turning the sound on again: `POST /api/emergencies/:id/ring/heard` `{refused:false}`. A later "Yes" to "Safe to talk?" does not do it.
18. `POST .../location` may be `{at,landmark}` without a position. Only the person can do that.
19. A family card is a copy taken when help was asked for, and only if `forFamily` and `forFamilyName` agree. Otherwise "Card not matched." is logged.

## Minutes and speed
- `roadMinutes()` in `junctions.ts` puts the known road time on every screen, the family page and partner reads. Until the road is known, everyone sees the straight distance guess.
- `simulate()` handles all waiting simulated emergencies in one transaction per tick. Do not go back to one each: it made the server take seconds to answer.
