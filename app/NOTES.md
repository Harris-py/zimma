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

Drop test: Settings, Protection, turn it on. Drop the phone on a cushion from 40 to 50 cm. Turn the media volume up first; the app cannot raise it. Protection comes back by itself 5 seconds after I'm OK, a false alarm or a closed emergency, and after a restart. The mode goes back to Vehicle after a restart.

Android APK on your own computer (Java 17, Android SDK 37, build tools 36, NDK 27.1, CMake 3.30.5): `npx expo prebuild --platform android`, then in `android/` run `./gradlew :zimma-guard:testDebugUnitTest :app:assembleRelease`. The file is in `android/app/build/outputs/apk/release/`. It is signed with a test key, so it is for demos, not for the Play Store. Do not commit the `android/` folder.

iPhone app on your own Mac (Xcode 26.3 or newer, CocoaPods): `npx expo prebuild --platform ios`, then build the `Zimma` scheme in `ios/Zimma.xcworkspace`. Expo SDK 58 asks for Xcode 26.4. With 26.3 one line in `expo-modules-jsi` (`JavaScriptObject.swift`, `withEncodedValue`) fails a new Swift check. Pass the pointer into the closure as `UInt(bitPattern:)` and it builds. Keep a test signature even for the simulator: an unsigned app cannot open secure storage. A real iPhone needs your own Apple ID in Xcode. Do not commit the `ios/` folder.

Android APK (needs an Expo account): `npx eas-cli build --platform android --profile preview`. Only this build has background location. The map needs a Google Maps key there; without one the app draws its own simple map.

## Commands
`npm run typecheck`, `npm test`, `npm run doctor`, `npx expo export --platform android` (or `ios`).
`npm run test:server` runs the phone's own sending code against the real server code, in memory.

## Tested
- 25 December 2026: typecheck passes, 88 phone tests and 14 Android tests pass. The installed app on a virtual Android 17 phone: one-scan connect, carrying an alert in both directions, airplane mode guide. The iPhone build on a virtual iPhone 17: setup, connect, Help, map, first question
- 24 December 2026, Samsung Galaxy A07 in Expo Go: full rescues in English and Urdu, right-to-left screens, the camera view with the flag, location, uploads, sending again after the server came back. This phone has no compass or gyroscope

## Not tested
- a real drop or fall, loudness, vibration, spoken Urdu, battery over a day
- two real phones without internet: distance, walls, phones that stop apps to save battery
- a real iPhone, the compass flag on a phone that has a compass
- SMS and share sheets, real printed reports
- the Urdu has not been checked by a native reader

## Filling the card from a photo
Expo Go has no text reader, so there the photo is shown beside the form. The installed Android app uses its own reader (Google ML Kit, inside the app). An iPhone build would use `expo-text-extractor` (Apple Vision), not tried yet. Printed English only. The photo is not uploaded, and our temporary copy is deleted when the screen closes.

## Map and place names
Choosing a place for somebody else uses its own screen (`src/PinPicker.tsx`): OpenStreetMap pictures under a fixed pin on every phone, no key needed. OpenStreetMap's public pictures are fine for a demo, not for a real service. Without internet the pictures are missing, but the street and area search still works from the list inside the app.

The real map (`react-native-maps`) is used in Expo Go on Android and iPhone, and in any iPhone build. The drawn map is used only in an Android build without a Google Maps key, or if the map component fails.
Place names come from the server. Without one, the phone looks in `src/places-names.json`, a copy of `../data/places-names.json` (335 KB; a test fails if they differ). Names: OpenStreetMap contributors, ODbL.

## Limits
- After "Stay silent", or No to "Safe to talk?", the phone stays silent until the emergency ends, or the person taps "Turn sound back on" twice (two taps, because someone may be hiding). The siren does not restart; only the crew's ring can be heard again.
- Family cards are found by their place in the list. If the list has not reached the server, the phone waits at most 1.5 seconds, then asks for help without a card and says so.
- The view with the flag shows the straight direction, not the road. Without a compass it estimates from your walk, and says so.
- Without a Google Maps key on Android, the map is a drawing with the true direction and straight-line distance.
- Motion checks work only while the app is open and the screen is on. The app keeps the screen on while Protection is on.
- In Expo Go and on iPhone the alarm stops if the app is in the background. The server's countdown does not.
- The spoken question uses the phone's voices: Urdu, or Hindi (same words) if there is no Urdu voice, then English.
- Photos and voice notes waiting to upload are kept on the phone and sent after a restart, until the emergency ends.
- One emergency at a time. The phone stays on it until control closes it.

## Contract rulings applied
- Emergency numbers follow the exact rule. 0300 1231122 is allowed; 1122, +92 1122, 042-1122 and 115 are blocked.
- Each upload sends a `clientId` that stays the same across retries and restarts. A voice note therefore has 3 text fields, so the server's multipart limit must be at least `fields: 3`.
- `Emergency.clientId` is used to find our own record. If it is missing, kind, time and sensor values are used.

## Another phone, without typing

Put the built APK at `zimma.apk` in the repo folder (git ignores it). `node demo.mjs` then offers it on `http://localhost:5173/?join`, with a code to scan. "Connect this phone" opens `zimma://connect?server=...`. The app accepts only an address on the same network or https, always asks first, and never changes server during an open emergency.

## Protection while Zimma is closed (installed Android app only)

`modules/zimma-guard` is a small Android service. It uses the motion sensor all the time, and GPS only when the phone seems to be travelling. After a hard fall and 2 seconds without moving, or a crash above 25 km/h, it wakes the screen and asks "Are you OK?". No answer in 30 seconds asks for help. It sends by itself, tries again for up to 2 hours, and hands the same emergency to the app when it opens.

- The microphone is used only while the question is on the screen, on the phone itself, and nothing is saved. "Help" sends. "I'm OK" by voice never cancels: the person must tap.
- The code shrinker (R8) is off on purpose. It removed a part Android needs, and the app closed at launch.
- `react-native-worklets` and `react-native-reanimated` are fixed to the versions Expo SDK 58 expects. Newer ones do not build.
- **A person falling:** `Falls.kt` runs 120 small decision trees (`res/raw/zimma_falls.txt`, 64 KB) on 5 seconds of motion around a hit. It only opens the question, and it is off above 15 km/h. Test it with real recordings by setting `ZIMMA_FALLS` to a file of your own. Those recordings are not in this repo.
- **No internet:** `Relay.kt` offers the sealed alert over Bluetooth, and `Links.kt` opens the right settings panel. "Carry calls for help" is off until the person turns it on, in Protection. Android 10 or newer. Permissions: Nearby devices. The app declares that it never uses Bluetooth to find a place.
- Report photos are read by ML Kit, which is inside the app and works offline.
