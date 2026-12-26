# Where Zimma uses AI, and where it does not

**The rule: AI may ask, suggest or read. A person decides.** AI never chooses who gets help, never picks a hospital, never gives medical advice and never changes the record by itself. If every AI part is off, help still works.

## In use

| Where | What it does | Model | Runs on | If it is wrong |
|---|---|---|---|---|
| **A person falls** | Decides to ask "Are you OK?" | 120 small decision trees (XGBoost), 64 KB | The phone, offline | The person taps "I'm OK" within 30 seconds. A missed fall can still be reported by hand |
| **Voice note** | Writes down Urdu and shows danger words as questions | Whisper large v3 turbo, 574 MB. Google Gemini first, if a key is added | Our own computer (Gemini: Google) | The control room does not tap it, and can play the note |
| **Place in a voice note** | Finds a Lahore place name in the text and offers it as a pin | No model: fixed rules and 1,500 map names | Our own computer | Control asks the caller first, then taps. A pin that already has a location is never replaced |
| **Medical report photo** | Reads printed English text | Google ML Kit, inside the app | The phone, offline | The person checks every line, and picks the blood group by hand |
| **Hearing "help" or "مدد"** | Sends help during the question | The phone's own speech reader | The phone | **Not proven.** The buttons and the 30 seconds work without it |

## On purpose without AI

| Part | Why |
|---|---|
| Which ambulance and which hospital | Must be explainable, and the same every time |
| Hospital summary | A made-up word could harm somebody. It uses only confirmed facts, in fixed words |
| What to do when there is no internet | A few clear rules are faster and always right |
| Passing an alert through another phone | This is encryption and Bluetooth. AI adds nothing |

## The fall model

Zimma's first rule was made for a **dropped phone**: free fall, a hit, then stillness. A person who falls usually does not free-fall, so that rule misses most of them.

We compared both on [SisFall](https://pmc.ncbi.nlm.nih.gov/articles/PMC5298771/): 4,505 recordings of 38 people, aged 19 to 75, with a sensor at the waist. **The tested people were never in the training, and the limit for asking was also chosen without them.**

| | Falls found | False alarms, out of 2,707 daily activities |
|---|---|---|
| Our first rule | 11% | 148 (5.5%) |
| Simple rule: a dip, then a hit | 89% | 720 (26.6%) |
| **The trees, as used in the app** | **94%** | **4 (0.1%)** |

**What this does not prove.** The falls were acted, mostly by young people, onto mats. The sensor was fixed at the waist, not loose in a pocket or bag. Nobody wore it for whole days, so we do not know how many false questions a normal day brings. It has not been tried with a real fall on a real phone.

**When it runs.** The trees run in the Android background service: the app is closed or the phone is locked, which is how a phone is carried. While Zimma is open on the screen, and on iPhone, only the simple drop and crash rules run. In the background the app uses the trees and the first rule together. On a moving vehicle only the crash rule asks.

## Speech in Urdu

299 recordings of real people reading Urdu sentences ([FLEURS](https://huggingface.co/datasets/google/fleurs) test set). "Trained" means a small LoRA training by us on the FLEURS training set. No test recording was used for training.

| Model | Size | Words wrong, as it comes | Words wrong, trained |
|---|---|---|---|
| Whisper tiny | 78 MB | 79% | not tried |
| Whisper base | 148 MB | 55% | 37% |
| Whisper small | 488 MB, 175 MB packed | 41% | 26% |
| **Whisper large v3 turbo** (in use) | 574 MB packed | **23%** | **20%** |

These people read calmly in quiet rooms. Real callers will be harder. About one word in five is still wrong, which is why a person must confirm every suggestion.

**We kept the original model.** On 34 invented crew notes, the trained one gave a different suggestion in 5, and it was worse each time. It lost the commas that separate two facts, and once wrote "He is not breeding" for "He is not breathing". A better average is not always safer. The next step is to train on real, consented emergency calls, with commas and English mixed in.

### Finding the place

When a phone has no location, the control room sees no minutes and no ready ambulance, only "Place not known yet. Ask the caller." If the voice note names a place, Zimma offers it. A person taps, and the pin, the map and the nearest ambulance change together.

| Test | Result |
|---|---|
| 20 Urdu sentences with a Lahore place, spoken by a **computer voice**, written down by Whisper | The right place was offered in **17**. In 1 of those a wrong place was listed above it. In 3 nothing was offered |
| 10 Urdu sentences with no place | One wrong place at first ("گھر پر", at home). We fixed that rule |
| 1,053 lines of ordinary Urdu, mostly from our own screens | 14 wrong places at first. After we fixed the rules, none. We used these lines to fix them, so this is not a fresh test |

**Not tested:** real callers, crying, noise, or the names missing from our map, such as Lakshmi Chowk and Data Darbar.

## Hearing "madad" on the phone

We tried whether a small model could hear "مدد" or "بچاؤ" by itself. 90 short calls in one clear computer voice, with street noise added.

| Model | Heard, quiet | Heard, loud street | False, in 200 real sentences |
|---|---|---|---|
| Whisper base | 26% | 13% | 0 |
| Whisper base, trained | 21% | 20% | 0 |
| Whisper small, trained | 46% | 32% | 0 |

**Not good enough, so we did not add it.** It misses more than half. The voice was made by a computer and speaks Hindi, so a real person may do better or worse. The alarm keeps its two safe answers: a big button, and silence, which sends help.

## Reading a medical report

140 invented reports, printed, bent and photographed by a program. "Wrong" means it showed something that is not true for this patient now, such as a stopped medicine or a parent's illness.

| Reader | Memory | Allergies found | Medicines found | Illnesses found | Blood group | Reports with something wrong |
|---|---|---|---|---|---|---|
| **Small reader + our fixed rules** | small | 100% | 76% | 73% | 87% | **0 of 140** |
| Tesseract + our fixed rules | small | 85% | 62% | 55% | 62% | 1 of 140 |
| DeepSeek-OCR-2 + our fixed rules | 6.9 GB | 100% | 76% | 75% | 99% | 0 of 140 |
| Gemma 4 E2B reads the photo itself | 6.7 GB | 96% | 99% | 98% | 69% | **52 of 140** |
| **Gemma 4 E2B after our training (QLoRA)** | 6.7 GB | 100% | 100% | 99% | 94% | **0 of 140** |

We trained Gemma on 700 other invented reports, with different page layouts, names, allergies, illnesses and medicines. The trap lines, such as "Family history", came from the same program, so this shows that training works. It does not show how it does on real reports.

The small reader in this test is PP-OCR. The app uses Google ML Kit, which we could not run on Colab, so its own numbers are not known. We improved our rules after seeing these layouts, so 100% is not a promise for a new hospital's paper.

**What we chose.** Leaving a line empty is safe, because the person fills it in. Showing a wrong medicine is not. So the app keeps the small reader with fixed rules, which also works without internet. The trained Gemma is the best reader we have. It is too big for a cheap phone, so it would run on our own computer, only if the person agrees to send the photo. That is **not built yet**. It needs a test on real reports first.

## Sounds around the phone

YAMNet (4 MB) on 2,000 short recordings ([ESC-50](https://github.com/karolpiczak/ESC-50)): it found 90% of sirens, 78% of breaking glass and 88% of crying babies, with 0.4% false or less. **It works, and we still left it out.** It would need the microphone on all the time. Listening to people's lives is a high price for a hint that motion already gives.

## Sources and licences

- Falls: Sucerquia, López and Vargas-Bonilla, *SisFall: A Fall and Movement Dataset*, Sensors 2017. The recordings are not in this repo
- Speech: FLEURS, CC BY 4.0. Whisper, MIT
- Sounds: ESC-50, CC BY-NC 3.0, used only for this test. YAMNet, Apache 2.0
- Reports: Gemma 4 and DeepSeek-OCR-2, Apache 2.0
