# Voice notes to text

A voice note is written down by a computer, and danger words are shown to the control room as questions: **"Is this right? Tap to add it."**

- **It decides nothing.** Nothing changes in the emergency until a person in the control room taps.
- **Voice notes stay on this computer** unless you add a Gemini key. With a key, each note is sent to Google Gemini first, and this computer is the backup. Google may use notes sent with a free key to improve its products, so use only test voices with a free key.
- **It never slows help.** It runs in the background. If it is off or broken, the note can still be played.
- **A caller's note only suggests bad news.** "There is no fire" suggests nothing, and it never says "safe".
- **A crew can speak too** ("Say how the patient is", at most 30 seconds). It suggests only awake, breathing and bleeding, good or bad. If the note says both, it suggests neither. The crew taps each one.
- **Who sees the text:** control and the ambulance crew that has the emergency. The hospital can only play the note.
- **An answer is as old as the recording.** It never replaces a newer one.

The microphone works only on this computer (`localhost`) or with `https`. Elsewhere the button is hidden and the page says why.

## Start it

You need [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (v1.9.6) and the model `ggml-large-v3-turbo-q5_0.bin` (574 MB, MIT licence) from [Hugging Face](https://huggingface.co/ggerganov/whisper.cpp). Computers other than a Mac also need `ffmpeg`.

```sh
whisper-server -m ggml-large-v3-turbo-q5_0.bin -t 6 --host 127.0.0.1 --port 4300
```

`node demo.mjs` finds it by itself. For the server alone, set `VOICE_AI_URL=http://127.0.0.1:4300`.

**Use Gemini first (optional):** make a key at [Google AI Studio](https://aistudio.google.com/apikey) and start with `GEMINI_API_KEY=...`. `GEMINI_MODEL` picks another model (default `gemini-flash-latest`). Never put the key in the repo. We have not measured how well Gemini writes Urdu notes.

**Turn it off:** stop `whisper-server`, or start with `VOICE_AI_URL=`.

## What we tested

Caller notes:

Six invented notes in a clear computer voice (macOS "Lekha", Hindi), about 5 seconds each, on an Intel laptop. All six gave the right suggestions in 2 to 5 seconds, with some spelling mistakes. Silence and steady noise gave nothing.

**On 299 public recordings of real people reading Urdu, 23% of the words were wrong** (see [AI.md](AI.md)). Those people read calmly in quiet rooms.

**The six notes are not an accuracy score.** The word rules were adjusted using these same notes. It has not been tested on real people, crying, street noise, Punjabi or Pashto.

Crew notes: 34 invented sentences in computer voices (22 Hindi, 12 English). The server first lets the model choose the language and keeps the text only if it is English. Otherwise it asks again in Urdu. This takes longer than a caller's note. A caller's note is always written as Urdu, so an English one often comes out as nonsense.
