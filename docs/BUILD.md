# How we build Zimma for Android and iPhone

**One app for both phones, using Expo (React Native).** The dashboard is a web page, and both use the same Zimma server.

## What works on each phone

| Feature | Android | iPhone | How |
|---|---|---|---|
| Help me, I'm ill, help someone else | Yes | Yes | Buttons and location |
| Drop test with motion sensors | Yes, app open | Yes, app open | `expo-sensors` |
| Urdu alarm and countdown | Yes | Yes | A recorded voice, `expo-audio` |
| Last known location | Yes | Yes | `expo-location`, saved on the phone |
| Medical card | Yes | Yes | Saved securely on the phone |
| Two photos and a 10-second voice note | Yes, app open | Yes, app open | `expo-camera`, `expo-audio` |
| Message to family | Opens a ready SMS. The person taps Send | Same | `expo-sms` |
| Call 1122 | Opens the dialler | Opens a call prompt | `tel:` link |
| Fill the card from a photo | Printed English only | Later | ML Kit, in the Android build |
| A phone nearby carries the alert with no internet | Installed app, Android 10+ | No | Bluetooth Low Energy, in `app/modules/zimma-guard` |
| Steps to get back online | Installed app opens the right setting | Text only | Android settings panels |
| Detection with the phone locked | Installed app | Later | Our own Android service (`app/modules/zimma-guard`). Apple's approval for iPhone |

## How to install it on the demo phones

- **Android:** build an installable file (APK) on a computer with Java 17 and the Android tools. See `app/NOTES.md`. No account is needed.
- **iPhone:** open the app in **Expo Go**. This avoids the App Store. A normal iPhone app needs an Apple developer account.
- Google Play isn't possible in one day for a new personal account.

## How the drop test works

1. The user turns on **Demo mode**. A "TEST" label stays on the screen.
2. The app reads the accelerometer and gyroscope about 50 times a second.
3. It looks for a short fall (below 0.4 g), then a hard hit (above 2.5 g) within half a second.
4. The phone tells the server "checking" and plays the Urdu alarm for 10 seconds.
5. **I'm OK** cancels it. If there's no answer, the **server** opens the emergency, even if the phone has broken.

These numbers are starting guesses. Tune them on your own phones with a cushion, from 40–50 cm.

Normal mode waits 30 seconds. For vehicles, it also needs speed above 25 km/h before the hit and a sudden stop after it.

## Order of work

| Step | Finished when |
|---|---|
| 1. Database online, with demo accounts | The checks pass |
| 2. **Help me** button and shared map | A tap on the phone shows a hotspot on the laptop |
| 3. Ambulance accept | Two ambulances tap, and only one gets it |
| 4. Hospital reply and protected reserve | One hospital says yes, and no bed number is visible |
| 5. Drop test and Urdu alarm | A drop on a cushion creates the same hotspot |
| 6. Medical card and last known location | Only the accepting crew sees the card |
| 7. Connector and Demo Partner App | A partner button creates a hotspot |
| 8. Photos and voice note | They're sent after help is sent, never before |
| 9. Blood bank page | Marked "Sample data" |

**Stop adding features after step 7 if time is short.** Steps 1–5 are the demo.

**Never call or text the real 1122 while testing.**
