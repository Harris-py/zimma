# Zimma phone app

Expo SDK 58. One code base for Android and iPhone. Demo only: it never dials or texts 1122, 15, 16, 115, 130, 911, 112 or 1020.

## Run it on a phone with Expo Go
1. Put the phone and the laptop on the same Wi-Fi. Find the laptop's address, for example `ipconfig getifaddr en0`.
2. Start the server: in `server/`, `npm install`, then `npm start`. It listens on port 4200.
3. In `app/`, run `npm install`, then `EXPO_PUBLIC_API_URL=http://LAPTOP-IP:4200 npm start`.
4. Install an Expo Go that supports SDK 58. Scan the QR code (Android: inside Expo Go. iPhone: with the Camera app).
5. If the address was not set in step 3, open Settings in the app, type `http://LAPTOP-IP:4200`, tap Test connection, then Save and connect.
6. A real iPhone also needs a free Expo account: run `npx expo login` here, and sign in to the same account inside Expo Go. Android does not need this.
   Allow Local Network on iPhone. If nothing connects, the laptop's firewall or a guest Wi-Fi that separates devices is the usual cause.

Drop test: Home, Sensors, Drop test, turn Protection on. Drop the phone on a cushion from 40 to 50 cm. Turn the media volume up first; the app cannot raise it. Protection comes back by itself 5 seconds after I'm OK, a false alarm or a closed emergency, and after a restart. The mode goes back to Vehicle after a restart.

Android APK (needs an Expo account): `npx eas-cli build --platform android --profile preview`. Only this build has background location. The map needs a Google Maps key there; without one the app draws its own simple map.

## Commands
`npm run typecheck`, `npm test`, `npm run doctor`, `npx expo export --platform android` (or `ios`).
`npm run test:server` runs the phone's own sending code against the real server code, in memory.

## Tested
24 December 2026, on a Mac:
- typecheck passes; 82 unit tests pass; expo-doctor 20 of 20; Android and iOS exports succeed
- `test:server` passes against the real server code: the older checks plus seen, answers, landmark, battery, danger tags, ring, question card, and that a family member's card goes and never the sender's
- a temporary web copy (map, secure storage and motion sensors replaced, a fake server) at 360x740 and 412x915, English and Urdu, and the main screens at 320 wide and at 1.8 times text: looked at by eye, including the planting figure. One tap-through in both languages: hold Help, three answers, danger tag, ring, Stop, silent card, refused ring, blocked 1122, I'm safe. With a simulated motion sensor: one tap turns protection on, a drop is caught, I'm OK, a drop within 5 seconds is ignored, the next one is caught

## Not tested
- the compass flag on a phone that has a compass, and anything on a real iPhone
- reading text from a report photo. The line rules are tested with typed samples only. The reader has never been compiled or run
- the Urdu has not been checked by a native reader
Later on 24 December, on a real Android phone (Samsung Galaxy A07, Expo Go): full rescues in English and Urdu, right-to-left screens, the camera view with the flag, location, uploads, sending again after the server came back, and the walk estimate with an invented walk. This phone has no compass or gyroscope.

Still not tested:
- real drops, real sensor readings and speed; the thresholds are starting guesses
- alarm loudness, vibration, spoken Urdu, and whether the alarm restarts after a phone call
- SMS and share sheets
- secure storage on a device, restart after the app is killed, background location in an APK

## Filling the card from a photo
Expo Go has no text reader, so there the photo is shown beside the form. An installed build uses `expo-text-extractor` (Apple Vision, or Google ML Kit, which may download its model on first use). It was made for an older Expo, so try a build early. Printed English only. The photo is not uploaded, and our temporary copy is deleted when the screen closes.

## Map and place names
The real map (`react-native-maps`) is used in Expo Go on Android and iPhone, and in any iPhone build. The drawn map is used only in an Android build without a Google Maps key, or if the map component fails.
Place names come from the server. Without one, the phone looks in `src/places-names.json`, a copy of `../data/places-names.json` (335 KB; a test fails if they differ). Names: OpenStreetMap contributors, ODbL.

## Limits
- After "Stay silent", or No to "Safe to talk?", the phone stays silent until the emergency ends, or the person taps "Turn sound back on" twice (two taps, because someone may be hiding). The siren does not restart; only the crew's ring can be heard again.
- Family cards are found by their place in the list. If the list has not reached the server, the phone waits at most 1.5 seconds, then asks for help without a card and says so.
- The view with the flag shows the straight direction, not the road. Without a compass it estimates from your walk, and says so.
- Without a Google Maps key on Android, the map is a drawing with the true direction and straight-line distance.
- Motion checks work only while the app is open and the screen is on. The app keeps the screen on while Protection is on.
- The alarm stops if the app is in the background. The server's countdown does not.
- The spoken question uses the phone's voices: Urdu, or Hindi (same words) if there is no Urdu voice, then English.
- Photos and voice notes waiting to upload are kept on the phone and sent after a restart, until the emergency ends.
- One emergency at a time. The phone stays on it until control closes it.

## Contract rulings applied
- Emergency numbers follow the exact rule. 0300 1231122 is allowed; 1122, +92 1122, 042-1122 and 115 are blocked.
- Each upload sends a `clientId` that stays the same across retries and restarts. A voice note therefore has 3 text fields, so the server's multipart limit must be at least `fields: 3`.
- `Emergency.clientId` is used to find our own record. If it is missing, kind, time and sensor values are used.
