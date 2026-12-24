# Demo Dispatch
An invented, older dispatch system with its own database and words, connected to Zimma both ways. Not a real service.

## Run
    npm install
    npm start          # http://127.0.0.1:4100   (npm run dev restarts on edits)
    npm test
    npm run typecheck

Env: `ZIMMA_URL` (default http://127.0.0.1:4200), `PARTNER_DEMO_KEY`, `PARTNER_DEMO_SECRET`. The fallbacks are
`zk_FAKE_dev_only_demo_dispatch` and `FAKE_dev_only_signing_secret`. The Zimma server must be started with the **same
two values in its env**, or every call gets 401 (messages wait and are not lost).

Data is in `.data/`. **If Zimma's database is reset, stop this and delete `.data/`**, or the saved feed position will be
ahead of the new feed and changes will be skipped.

## Files
`src/translate.ts` both vocabularies. `src/desk.ts` jobs and vehicles. `src/sync.ts` outbox, webhook, feed.
`src/app.ts` HTTP. `public/index.html` the page.

## Tested
- `npm test`: 15 of 15 pass, against a fake Zimma inside the test: translation, signature good/bad/old/tampered,
  duplicate id and old seq, missed changes, offline then catch up, restart, refused acceptance, exact place and
  patient details, status done, 429 with Retry-After, latest position only, joined reports, a change that cannot be filed, simulated mark.
- `npm run typecheck`: clean.
- `node ../test/rescue.mjs` against the real server: 44 ok, 0 failed.
- Started for real with Zimma unreachable (port 1): entered a job, sent a signed webhook with openssl, sent vehicles,
  On scene, Go offline (hook answers 503), looked at the page in a browser.

## Not done
- No editing of a job after entry, so `PATCH /v1/emergencies` is never called. No hospital status.
- Vehicles are never "off" duty. Straight lines only; speed is 120 m/s so a demo is watchable.
- `Job done` sends status `done` when Zimma holds the job, so it needs `On scene` first. For a job with no vehicle
  it is local only, and that job stays open in Zimma.

## Contract points
The four gaps first reported are settled in `shared/CONNECT.md` ("Decisions added after building Demo Dispatch")
and built here. Still true:
- A vehicle Zimma has never heard of sends its first report before its latest one, so an accept is not refused.
- Webhooks give up after 5 retries while later ones go on, so we read `/v1/changes` before applying a webhook
  (and every 30 s).
- Zimma joins reports of the same thing (close together in place and time) and answers both with one `zimma_id`.
  We keep one job live and close the other as "Same incident as DD-xxxx".
- A simulation reset on Zimma sends no close, so jobs marked SIMULATED stay until `Job done`.
