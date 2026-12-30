# Voice and sound in Buddy Lang

[Open Voice](https://getbuddyai.app/buddy-lang/#voice) · [Listen to Lights out](https://getbuddyai.app/buddy-lang/lights-out.wav) · [Read its code](examples/voice/storm.buddy)

## Make your first clip

Press play in the Voice tab to hear the starter. Replace its code with this script and press **Run**. Once the waveform appears, press play or choose **Save WAV**.

```buddy
voice "Outside" speaker luna room 0.1
sound rain duration 7 volume 0.2 at 0
say "Can you hear the rain?"
pause 0.3
say "I can hear it now." speaker bruno pan 0.25
```

The rain begins at zero seconds and overlaps the speech. Remove `at 0` to finish the rain before the first line. Change `bruno` to `rosie` and run again to hear a different interpretation.

The first example plays a saved render of [storm.buddy](examples/voice/storm.buddy). **Run** generates the audio from the current code on your device. The first spoken render downloads about 38 MB of model and runtime files and needs a browser with WebAssembly SIMD. Sound-only scripts use Buddy's own synthesis code and skip that download. Playing the sample does not require a microphone, account or API key.

The speech engine provides eight synthetic US English voices. It cannot reproduce an arbitrary person's voice from a name or recording. The nine sound effects are procedural approximations. The renderer uses no recorded sound library. The editor builds a separate audio track that you can use in a film, app or game. The 3D player does not yet synchronize it with a world automatically.

## Commands

Start with one `voice` header and write one event per line. Put the title and spoken text in double quotes. Use `//` for comments.

| Command | Meaning |
| --- | --- |
| `voice "Title" speaker bella room 0` | Set the title, default speaker and amount of room reverberation from 0 to 1. The last two settings are optional. |
| `say "Good morning." speaker leo rate 1` | Speak the text. Optionally choose a speaker for this line and a rate from 0.65 to 1.5. |
| `sound ocean duration 4` | Generate a sound. Duration ranges from 0.05 to 60 seconds and defaults to 1. |
| `pause 0.3` | Move the next event forward by 0.01 to 60 seconds. |

**Speakers** include `bella`, `jasper`, `luna`, `bruno`, `rosie`, `hugo`, `kiki` and `leo`. Try [the cast](examples/voice/cast.buddy). Use English words, basic punctuation and digits. Spell out unusual names, abbreviations and numbers when pronunciation matters. Unsupported symbols are filtered out.

**Sounds** include `rain`, `thunder`, `wind`, `ocean`, `heartbeat`, `footsteps`, `engine`, `bird` and `cat`. Try [the shore](examples/voice/shore.buddy) or [a narrator with a heartbeat](examples/voice/narrator.buddy).

### Time a line in this checkout

This source build adds optional timing and pitch controls that are unavailable in npm 0.5.0. The examples in this section require the updated renderer.

```buddy
voice "Doorway" speaker hugo phone 0.6
say "Anyone home?" at 0 duration 1 fromHz 160 toHz 230
say "Come in." at 1.6 duration 0.6 fromHz 170 toHz 135
sound wind duration 3 cutoff 180 at 0 volume 0.12
```

- On a `say` line, `duration` fits the speech into 0.12 to 12 seconds. For clear speech, choose a length close to the natural take. A very short window can make words hard to hear.
- Use `fromHz` and `toHz` together with `duration` for an approximate pitch contour. Each target is 85 to 350 Hz. The renderer changes the pitch of voiced sounds near the end of the line. Adjust `rate` to shape the initial take. Omit `pitch` on timed lines.
- Set `phone` on the header from 0 to 1 to blend a small microphone sound into speech. An optional `cutoff` of 40 to 10000 Hz on a sound effect filters out higher frequencies.

### Instruments in this checkout

The experimental `note` command in this source tree synthesizes an instrument at a frequency in hertz. It needs no samples or speech model. The npm 0.5.0 release predates this command.

```buddy
voice "Sound check"
note guitar 220 at 0 duration 1.5 volume 0.4 tone 0.25
note bass 110 at 0 duration 1.3 volume 0.3
note kick 55 at 0 duration 0.28
note snare 180 at 0.5 duration 0.2
note hat 3000 at 0.75 duration 0.09
```

Use `guitar`, `bass`, `kick`, `snare` or `hat` with a frequency from 25 to 4000 Hz. The frequency controls string pitch, drum resonance or the hat's noise filter. Set `duration` from 0.02 to 12 seconds (default 1) and `tone` from 0 to 1 (default 0.5) to adjust the timbre. Notes take `at`, `volume` and `pan` like effects. Set the same `at` on multiple notes to play a chord. Change the frequency directly to retune it.

### Timing and mix

Both `say` and `sound` accept the following settings in any order.

| Setting | Range and behavior |
| --- | --- |
| `at 2.5` | Start at an absolute time from 0 to 59 seconds. The next event still starts at the previous cursor. Without `at`, the event advances the cursor by its rendered length. |
| `volume 0.4` | Gain from 0 to 1. The default is 1 for speech and 0.65 for effects. |
| `pan -0.5` | Stereo position from −1 on the left through 0 in the center to 1 on the right. |
| `pitch 2` | Shift by −12 to 12 semitones. The speech model adjusts its rate before resampling. Strong shifts also change the character and length of the voice. |

A program can include 256 notes, 48 other events and 720 characters of speech, with up to 160 characters per line. The finished mix is limited to 60 seconds. Specified speech, note and sound durations and pauses together can total up to 180 seconds across overlaps. The speech adapter also limits phonetic input to 260 tokens per line and 1,800 per render. Split unusually dense text into shorter clips. Speech length depends on pronunciation, so a valid script may still exceed the time limit at render time. Room effects can add up to 0.45 seconds of tail.

## Render offline

Use Node.js 22.13 or newer. Checking, JSON round trips and sound effects work without voice assets. For speech, run the Python 3.9+ setup once from your project directory, then render from that same directory.

```sh
npm install buddy-lang@0.5.0
npx buddy voice node_modules/buddy-lang/examples/voice/shore.buddy > shore.wav
python3 node_modules/buddy-lang/python/voice_assets.py
npx buddy voice node_modules/buddy-lang/examples/voice/storm.buddy > lights-out.wav
```

### From a source checkout

Use the shorter paths below from the repository root.

```sh
node bin/buddy.js check examples/voice/storm.buddy
node bin/buddy.js schema voice
node bin/buddy.js voice examples/voice/shore.buddy > shore.wav
```

For speech, run the setup script once with Python 3.9 or newer. It fetches pinned public files, verifies their hashes and writes the runtime and speaker profiles to `site-dist/voice/`. No Python packages are required. Subsequent renders work offline. Set `BUDDY_VOICE_ASSETS` to an alternative trusted directory if needed. That directory contains executable JavaScript.

```sh
python3 python/voice_assets.py
node bin/buddy.js voice examples/voice/storm.buddy > lights-out.wav
```

The output is 24 kHz, 16-bit stereo PCM WAV. In JavaScript, `renderVoice(source, { speak, progress })` returns a promise for WAV bytes. A host can provide its own async `speak(text, speaker, rate)` callback returning mono 24 kHz Float32Array samples. The callback is optional for effects. See [the Node host](bin/voice.js). The parser and MCP tools only check or transform data. They never run the speech model.

## Host the playground

Run the asset setup above, then `npm ci`, `npm run site` and `npm run test:voice`. Serve the site build over HTTPS or localhost, including the voice folder. Serve .mjs as JavaScript and .wasm as application/wasm. Allow local workers and blob audio. The dedicated voice worker needs same-origin scripts, same-origin fetch and `'wasm-unsafe-eval'` in its script policy. The main page does not need that permission.

Buddy's speech adapter uses KittenTTS Nano 0.8 int8, Phonemizer.js with eSpeak NG and ONNX Runtime Web. See [sources and licenses](python/VOICE-NOTICES.txt). Voice synthesis runs locally. Using Ask AI or sharing a link separately can disclose your script to others.
