# Two-way connectors: "Keep your system. Connect it to Zimma. We see yours, you see ours."
Contract for `server/` (owner of /v1 and /api/connections), `partner-demo/` and the dashboard Connections screen. Replaces the older sketch in docs/CONNECTORS.md.

## Four ways in
1. **Shared screen**: read-only live link, expires in 24 h. 2. **SMS or CSV**. 3. **Push**: they call `/v1`, we call their webhook. 4. **Pull**: they poll `/v1/changes`; or we poll their `pullUrl`.

## Who owns what
- Place, kind, note of an emergency: the system that created it. Who accepted, bed holds, closing: **only Zimma's database**, same functions as our own users. Position and duty of a unit: the system the unit belongs to.
- An update carries `at`. Older than what we hold: ignored, answered 200 `{"result":"stale"}`. More than 2 minutes in the future: 400.
- Loop stop: every change stores which partner caused it. A partner never receives its own change back.
- `external_id` is theirs, unique per partner. Resending never makes a second record; it returns the first one.
- **Never shared**: reserve, bed or blood numbers, hospitals' refusals, phone numbers, medical profile, media. Until the partner's own unit has accepted, they get a place rounded to about 1 km for emergencies they did not create. After acceptance: exact place, blood group and allergies only.
- Turning a connection off blocks calls and stops webhooks at once. Turning it on resumes from the saved position: nothing lost, nothing doubled.

## Partner calls (header `X-Zimma-Key: zk_...`, shown once, stored hashed; 120 calls a minute)
`POST /v1/emergencies` `{external_id,kind,lat,lng,accuracy_m?,happened_at,note?,people?,consent:true}` -> 201 `{zimma_id,code,status}` (200 if known)
`PATCH /v1/emergencies/:zimma_id` `{at,lat?,lng?,note?}` creator only
`POST /v1/emergencies/:zimma_id/respond` `{unit_external_id,yes,at}` -> `{result:"accepted|declined|closed|busy"}`
`POST /v1/emergencies/:zimma_id/status` `{unit_external_id,status:"arrived",at}` -> `{result:"ok|stale"}`
`PUT /v1/units/:external_id` `{label,kind,lat,lng,state:"free|busy|off",at}`. `transport` units are never asked to an emergency
`PUT /v1/hospitals/:hospital_id/status` `{status:"can_be_asked|call_first",at}` only for hospitals control has tied to this partner
`GET /v1/changes?after=0&limit=100` -> `{items:[Change],next:123,more:false}`
`GET /v1/health` -> `{ok,partner,on}`

## Change (same body in the feed and in webhooks)
`{"seq":123,"type":"emergency.opened","at":"...","data":{...}}`. `seq` only goes up, per partner. Types: `emergency.opened`, `emergency.updated`, `unit.accepted`, `unit.moved` (latest only, at most every 3 s), `unit.arrived`, `hospital.accepted`, `hospital.status`, `emergency.closed`, `test`.
`data` for emergencies: `{zimma_id,external_id?,code,kind,status,lat,lng,exact,people,unit?:{external_id?,label,service,lat,lng,eta_min},hospital?:{id,name}}`.

## Webhooks
POST to their URL with `X-Zimma-Id` (unique, reuse on retry), `X-Zimma-Time` (unix seconds), `X-Zimma-Signature: v1=<hex HMAC-SHA256 of time + "." + raw body>`. The signing secret is separate from the key. 5 s timeout, in order per partner, retries after 1, 5, 30, 120, 600 s, then failed until control presses Retry. Webhook and pull URLs: http/https only; no redirects; in production no private addresses.

## We poll them
`GET pullUrl?after=<cursor>` every 5 s -> `{items:[{seq,method,path,body}],next}` where method/path/body are the partner calls above, run through the same code. Only those paths are allowed.

## Control room calls
`GET /api/connections` -> `Connection[]`; `POST` `{name,scopes,webhookUrl?,pullUrl?}` -> `{connection,key,secret}` once; `PATCH /:id` `{on?,webhookUrl?,pullUrl?,scopes?,hospitalIds?}`; `POST /:id/new-key`; `POST /:id/test`; `GET /:id/messages` -> last 100 `Message` with private fields hidden; `POST /:id/messages/:mid/retry`
`POST /:id/import` `{what:"units"|"past_emergencies",csv,dryRun}` -> `{rows,ok,errors:[{row,error}],importId?}`; `POST /api/imports/:id/undo`. Imported past emergencies are closed records and never ask anybody.
`POST /api/share` `{hours}` -> `{url:"/?share=TOKEN",expiresAt}`; `GET /api/share/:token` -> `{now,emergencies:[{code,kind,status,lat,lng(rounded)}],units:[{label,service,lat,lng,busy}],hospitals:Hospital[]}`; `DELETE /api/share/:token`.
Dev only: if env `PARTNER_DEMO_KEY` and `PARTNER_DEMO_SECRET` are set, the server makes a connection "Demo Dispatch" with that key and secret, all scopes, webhook `http://127.0.0.1:4100/hooks/zimma`.

## Round 2 additions to the staff API
`POST /api/referrals` also needs `gate`, `condition`, `tests`, `familyAgrees`, `escort`; refused without a gate or a treatment given. `POST /api/referrals/:id/prep` `{done:string[]}` (resus_bay, blood, theatre, specialist). `POST /api/referrals/:id/outcome` `{text}` after arrival, seen by the sender. `PUT /api/hospital/info` also takes `roster`. `Hospital.teams` lists on-duty team names only, never people. Family link: `POST /api/emergencies/:id/family-link` (the person) -> `{url:"/?family=TOKEN"}`; `GET /api/family/:token` -> `{status,updatedAt,unit?:{label,etaMin},hospital?:{name,lat,lng},code}`, no medical facts, ends 24 h after closing; `POST /api/family/:token/safe` raises the family safe flag.

## Decisions added after building Demo Dispatch
1. As soon as a partner's unit is accepted, that partner gets an `emergency.updated` with `exact:true`, the exact place, and `patient:{blood,allergies}` only if the person chose to share.
2. `respond` is safe to repeat: the same unit that already holds the emergency gets `accepted` again, never `closed`.
3. Limits per key: 120 calls a minute, and separately 600 a minute for `PUT /v1/units/*`. Over the limit: 429 with `Retry-After`; clients wait that long and lose nothing.
4. `POST /v1/emergencies/:zimma_id/status` also takes `status:"done"`, only from the unit that holds it and only after `arrived`. It closes the emergency through Zimma's own close function, reason "Closed by <partner> crew", and frees the unit. Repeating it returns `ok`.
