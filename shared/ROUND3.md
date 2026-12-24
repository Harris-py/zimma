# Round 3 contract: hospital view, injury photos, routes, signals
Draft. Numbers and wording may change after research/HOSPITALS-*.md and TRAFFIC.md land.

## 1. Hospital sees what is near, and answers first
- `State.nearby` for hospitals: live emergencies within 10 km that need something it offers: `{id,code,kind,place rounded ~1 km,km,etaMin?,needs?,answers? no,status}`. No name, phone, medical card or photo.
- `POST /api/emergencies/:id/ready` `{ready:boolean}` hospital: "We can take this one." It is an offer, not a hold. The crew sees "Ready for you" hospitals first. The crew still asks, and the hospital still says yes with a doctor's name. An offer ends after 15 minutes or when the reserve is reached.
- Nobody is told that a hospital did not offer.

## 2. What we have, what we don't
- `own.kit`: `{item, state:'working'|'down'|'none', updatedAt}` for ct, mri, xray, ultrasound, cath_lab, lab_24h, blood_bank, burns_unit, neonatal, dialysis, oxygen.
- `own.flow`: `{inEr, waiting, arrivedToday, sentToday, longestWaitMin?}`; patients who arrive through Zimma count by themselves, the rest are quick +/-.
- **Rules (the hidden part), per need**: `own.rules`: `{need, take:'yes'|'call_first'|'not_now', keep:number, until?, reason?}`. `keep` is how many places stay private. `not_now` hides the hospital from crews looking for that need. Others see only Can be asked or Call first, never the rule, the number or the reason. A safety-net hospital can never be hidden.
- Anything not updated for 2 hours is marked "Old. Check it." to the hospital, and others see Call first.

## 3. Injury photos from the first responder
- Crew adds up to 4 photos: `POST /api/emergencies/:id/media` with kind `injury`, optional `body_part`. Screen text: "Photograph the injury, not the face."
- When asking hospitals, the crew ticks which photos to send. `ask-hospitals` takes `mediaIds`. Only the asked hospitals can open them, only while their answer is pending or yes. A no, no answer, or another hospital's yes closes access at once. Every view is logged.
- The hospital may answer: yes / no / `advise` `{needs:Need[], text?}` ("needs burns unit"). Advice goes to the crew and re-sorts the hospital list. A person decides, never software.
- Help is never held up for a photo.

## 4. Route
- `GET /api/emergencies/:id/route` -> `{line:[lng,lat][],km,min,source:'osrm'|'straight',traffic:false,at}` assigned unit, control, signal desk. The server asks a routing service, caches it, and falls back to a straight line, labelled. Never sent to it: names, codes, anything but two points.
- Crew button "Drive with Google Maps" opens Google's own app, which knows live traffic. We never claim our own estimate knows traffic, and never draw Google data on our map.

## 5. Signal desk (new role `signals`, account `signals`)
- For each unit that is going to a patient or to hospital: next traffic signals on its route (real places from OpenStreetMap), `Junction {id,name?,lat,lng,etaSec,state:'normal'|'asked'|'clearing'|'passed'}`.
- `POST /api/signals/:junctionId` `{emergencyId,state:'clearing'|'normal'}`. The crew sees "Next signal: being cleared". A junction goes back to normal when the unit passes, turns off the route, or after 3 minutes.
- Two units at one junction: show both and let the officer choose. Never automatic.
- The desk sees unit, route and arrival times only: no patient, kind, photo or hospital reason. Partners get the same through a `signals` scope: `signal.wanted`, `signal.cleared`, `signal.done`.
- Label on screen: "Simulation. No real signal is changed."

## Rulings from HOSPITALS-PUBLIC.md
- **One tap first.** The top of the hospital screen is one large control per service: `Can take` / `Crowded` / `Cannot take` (`own.rules.take`: yes / call_first / not_now), with who changed it and when. Bed numbers, kit and flow sit below and are never required.
- Numbers are edited between rushes. While a request is waiting for an answer, the screen shows only the request, the service state and Yes / No / Advise.
- Machines and beds have a `down` count (broken ventilators are normal): usable = total - down - occupied - held.
- "Waiting in emergency for an ICU bed" is its own number in `own.flow` (`waitingIcu`), because it blocks emergency places.

## Place names (build now)
`Emergency.place`: worked out by the server from `data/places-names.json` when a location is set or moves; no outside service. Data: `areas[{n,u?,lat,lng}]`, `roads[{n,u?,p:[[lat,lng]...]}]`.
Rule: nearest road within 150 m and nearest area within 1.5 km -> "Mall Road, near G.O.R."; only one found -> that one; neither -> none. Urdu uses `u` when both parts have it. A viewer with `exact:false` gets the area only, never the road. The screen shows the place large and the coordinates small underneath, with copy.

## 6. Blood between hospitals
`POST /api/blood-requests` `{group,component:'red_cells'|'plasma'|'platelets',bags,neededBy,urgency,targets[1..5]}` hospital. Targets: hospitals or blood banks. Reply `{yes,bags?,reason?}`; first yes covering the need wins, a partial yes stays open for the rest. States: open, promised, sent, received, cancelled. Others see only "May have it" / "Call first", never counts. "Sent" lowers the sender's own stock; "received" raises the receiver's. Text on screen: "Cross-match before use." No patient name.
Blood banks are places on the map (`bloodBanks` in lahore.json) with no stock claim unless they take part.

## 7. Oversight view (new role `overseer`, account `gov`)
Totals only: requests, median time to a yes, unanswered, reasons for no, by hospital and by service, last 24 h / 7 days; groups under 5 hidden. Shows "Nearest able hospital was asked first: 92%". No patient, no beds, no reserve, no rules. It can set one number: the most a hospital may keep in reserve (percent of total). Text: "A record for review. It is not a penalty."

## 8. How the emergency really runs (from Lahore General's own written rules)
Hospital only, unless it says otherwise.
- **Bring to**: `POST /api/referrals/:id/bring-to` `{spot:'resus'|'minor_theatre'|'theatre'|'surgical'|'medical'|'ortho'|'neuro'|'labour'|'children', gate?:string}` after accepting. The crew, and control, see "Bring to: Resus, Gate 2". Crew screen shows it big.
- **Views**: "Arriving" (casualty medical officer: who, how sick, minutes away, photos, allergies, blood, bring to) and "Capacity" (DMS on shift: beds, kit, blood, rules, requests). Same login, one switch.
- **On call today**: `own.onCall: {shift:'morning'|'evening'|'night', dms, cmo[], unitMedical, unitSurgical, since}`; `PUT /api/hospital/on-call`; hand-over button keeps the last one with its time. Invented names marked "(demo)". Never leaves the hospital.
- **Disaster mode**: `POST /api/hospital/disaster` `{on, confirmedBy, reason}`. Two-step. Only the same person (typed name) or control ends it. Public part: "Major incident at this hospital" to control, crews and other hospitals, so patients go elsewhere; crews can still ask. It opens a casualty list: count by severity, area, police case, handed over. No public list of names.
- **Police case**: a yes/no reminder on the hospital's record: "Tell the police. Treat first." It never blocks anything, and Zimma contacts nobody. Seen only by that hospital.
- **Slip**: printable: Zimma code, age group, blood (as the person typed it), allergies, treatment on the way, time. Text: "Blood group is what the person told us. Cross-match."

## 9. The 3-second medical card (same order on phone, ambulance, control and hospital)
Fields are in types.ts `Profile`. Old profiles must keep working.
1. Name, age. 2. **Allergies**, largest, red band, never cut off, three states: names / "None known (person said)" / "NOT FILLED". 3. Watch out tags. 4. Illnesses. 5. Blood group, with "self-reported" or "from report". 6. Medicines. 7. Call family. 8. My hospital and file number. 9. Notes, last checked.
- The server treats an empty list without `noneKnown` as not filled, and never turns it into "none".
- **Family cards**: `profile.family` (up to 6). "Help someone else" asks "Who?" (one tap, can be skipped, never blocks). `POST /api/emergencies` takes `forFamily?: number`; the record then carries THAT person's card. If skipped, no medical card is shown, only "Card not known": never the sender's allergies for another person.
- **Fill from a photo (B9)**: in calm time only. Text is read on the phone, printed English. One suggestion per line beside the photo: Yes / Edit / No. No "accept all", nothing pre-ticked. Blood group is picked by hand from eight big buttons. Never guess "none", an illness from a lab value, handwriting, watch tags or phone numbers. Photo is not kept or uploaded. Where the text reader is not installed (Expo Go), show the photo beside the form instead.

## 10. Phone additions from studying real Pakistani apps (all small, none delays sending)
1. **Four steps** under the status: Sent, Seen, Ambulance, Hospital. Each fills with its time only from a real server event. Offline: Sent stays empty.
2. **Look for this ambulance**: the unit's label and service, large, beside the minutes. If the unit changes, say so.
3. **Danger tags** after sending: Road crash, Fire, Someone trapped, Electric shock. `POST /api/emergencies/:id/dangers` `{tags:('crash'|'fire'|'trapped'|'electric')[]}` by the person or control; field `Emergency.dangers?`; seen by control, asked and assigned crews. It never picks a unit.
4. **Show this to a helper**: the section 9 card full screen, from the phone's saved copy, works offline. An unfilled allergy line says NOT FILLED; other empty lines are hidden.
5. **Times on the closed record**: seen, accepted, arrived, hospital yes, handed over; missing shows a dash. `Emergency.times?`. Person and control. Marked demo; never compared with 1122.
6. **Other numbers** in More: 1122, 15, 16, 130, all blocked in the demo like 1122. Numbers must be checked before the demo.

## Rulings after the app review (01:45)
- **Family card by name check**: `POST /api/emergencies` with `forFamily` also takes `forFamilyName`. If the card at that position does not have that exact name, or the name is missing, the server attaches NO card and logs "Card not matched". Wrong allergies are worse than none.
- **Landmark without a location** must be accepted: it may be the only clue.
- **Silent** ends when the emergency ends or the person turns sound back on, on both sides.
- **Protection turns itself on again** after I'm OK, a false alarm or a closed emergency, if it was on before.
