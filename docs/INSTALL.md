# Installing and running Zimma

> [!WARNING]
> Zimma is a hackathon demo, not an emergency service. In a real emergency in Pakistan, call **1122**.

## 1. Laptop (Mac or Linux)

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/Harris-py/zimma.git
cd zimma
npm start
```

The first start installs all packages, builds the staff screens and opens the control room in your browser. Press `Ctrl+C` to stop. To wipe demo data and start clean, run `node demo.mjs --fresh`.

- **PIN for every account:** `demo`
- **Accounts:**
  - `control` (control room)
  - `amb1` to `amb6` (ambulances)
  - `hosp1` to `hosp6` (hospitals)
  - `gov` (oversight)
  - `signals` (signal desk simulation)
- **Ports:** the server shares port `4200` with phones and other laptops on the same Wi-Fi. Look at the terminal output for your laptop's address (for example `http://192.168.1.10:4200`). Demo Dispatch runs on `http://localhost:4100`.

## 2. Android phone

1. Download `zimma.apk` from the [Releases page](https://github.com/Harris-py/zimma/releases) of this repo.
2. Open the file and allow installing apps from this source when Android asks.
3. Open **Zimma**.
4. On the laptop's sign-in page, click **Add a phone** and scan the code with the phone.
5. Allow **Location**, **Camera**, **Microphone** and **Notifications**.
6. For a quick demo, open **Settings > Protection** and choose **Drop test**.

## 3. iPhone

### Staff screens (no install needed)

Open the laptop's port `4200` address in Safari, or scan the code on **Add a phone** from the sign-in page.

### Phone app (through Xcode with your own Apple ID)

You need a Mac with Xcode installed and your own Apple ID.

```bash
cd app
npm install
npx expo run:ios --device
```

1. When Xcode opens, choose your Apple ID team under Signing & Capabilities.
2. After the app installs on the iPhone, open **Settings > General > VPN & Device Management** on the iPhone and trust your developer profile.
3. With a free Apple ID, the installed app stops opening after 7 days and must be built again.

**iPhone limits:**
- Fall checks work only while the app is open on screen. Background motion checks and Bluetooth relay are Android only.
- The iPhone app has been opened on a virtual iPhone 17, but has **not yet been tried on a real iPhone**.

## 4. Voice AI (optional)

Voice notes to text run locally on your laptop using `whisper.cpp`. Everything else in Zimma works without it. Setup and limits are in [`docs/VOICE.md`](VOICE.md).

## 5. Problems and fixes

- **Phone cannot reach the laptop:** make sure the phone and laptop are on the exact same Wi-Fi network. Hotel, office or guest Wi-Fi networks often block devices from talking to each other; a phone hotspot works well for a demo.
- **Firewall blocks port 4200:** allow incoming connections on port `4200` (or allow Node.js) in your Mac or Linux firewall settings.
- **Port already busy:** an older Zimma run may still be open. Stop it with `Ctrl+C`, or close whatever is using ports `4200`, `4100` or `5173`.
- **Wrong PIN:** use `demo` in all lowercase letters.
