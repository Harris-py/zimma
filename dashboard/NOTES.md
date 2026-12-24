# Zimma staff dashboard

From dashboard, run `npm ci` and `npm run dev`. Open http://localhost:5173 in a separate tab for each role. Start the server on port 4200 for real requests. Vite proxies /api including the live stream. Choose your staff account and use the server's DEMO_PIN (development default `demo`). Use `npm run build` before starting the server to serve the production dashboard directly.

For offline development, open http://localhost:5173/?mock=1 and enter `demo`. This fixture adapter is development-only. It shares invented records via localStorage across tabs on the same origin. Use invented information only. It approximates simulation and SMS and does not reproduce the server's database guarantees or media uploads. Sessions use sessionStorage in both modes.

## Link pages and new screens

- Control room has a "Connections" tab: partners, test, retry, log, key and secret shown once, CSV dry run, import and undo, shared screen links.
- `?share=TOKEN` is the view-only map. `?family=TOKEN` is the family page. In mock mode use `?family=demo-family&mock=1`; it follows the sensor record. Make share links from Connections.
- Hospital: referral gate, prep checklist, outcome note, roster, red cell guide, one-page printed record.

## Look (24 Dec redesign)

- `theme.css` holds the colours, sizes and shapes taken from the phone app. `shell.css`, `control.css`, `crew.css` and `connect.css` hold one area each. `styles.css` and `visual.css` are older and still have some unused rules.
- `src/again.ts`: a part that fails to load is asked for again, so a bad network never blanks the page.
- "Location" on an emergency makes a link and a QR code (drawn here). `?locate=TOKEN` is the caller's page.
- "Places" on the control map (`src/places.ts`) shows fire stations, police, railway crossings and helipads in Lahore from `data/open/places.json`. They are marks only: no status, nobody can be asked through them.
- One browser allows about six open connections per address over HTTP/1.1, and every open screen uses one for live updates. Use separate browsers or profiles for many roles.

## Verification

- Strict TypeScript, `npm test` (16 Vitest checks: queue, map data, permissions, blood table, referral rules, connection display, CSV check, unit kinds) and the production build passed. Vite warns about the lazy MapLibre chunk size.
- The new mock endpoints were run once in a temporary Node test (family safe, share and end, connection add/test/import/undo, prep, outcome, referral gate). It passed and was then removed.
- Not run: any browser check of these screens, 390 px layout, printing, clipboard, and calls against the real server.

## Assumptions and limits

- The contract has no safe-confirm endpoint. Control checks the phone confirmation and sends a close reason.
- The hospital picker is a list sorted by straight-line distance, not a map.
- "Retry failed" reads the last 100 messages and retries each failed one.
- Partner hospital ties (`hospitalIds`) have no screen.
- Shared links are remembered per browser tab. A link made elsewhere cannot be ended here because there is no list endpoint.
- The low-stock marker means fewer than three bags. This is a demo display choice.
- The mock CSV check splits on commas and does not handle quoted values.
- Sign-in artwork and the live map use OpenFreeMap with OpenStreetMap data (ODbL). Without WebGL the plain fallback has markers only.

## Contract gaps

- No bulk retry and no list of share links.
- Response shapes for `test`, `new-key` and import undo are not written down. The dashboard expects `{key,secret}` from `new-key`.
- `/api/share/:token` units have no `kind` or `partner`, so the shared map draws them all as ambulances. Hospital state has no units, so their kind is not shown there.
- Round 2 mentions a referral "purpose"; the contract has no field for it.

## Live connection
A browser allows six connections to one address. A hidden tab closes its live stream and opens it again, with fresh data, when seen. Keep at most six dashboard windows visible in one browser. `node demo.mjs --lan` lets phones on the same Wi-Fi open the links.
