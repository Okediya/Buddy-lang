# Buddy Lang

**An open-source programming language for creating worlds and teaching AI how they work.**

Our goal is for AI to observe a real event, recreate it in editable Buddy code, and run experiments in that world. By comparing its predictions with what actually happens, the AI could learn where its simulation is wrong and revise the code.

**Today, you can train a model on a world you write.** In [First Bounce](DATASET.md), one `.buddy` file describes a falling ball. We vary gravity, render each drop and save the gravity setting alongside the images. A small model learns to estimate gravity from how far the ball moves between two frames. You can inspect the code, change a setting and repeat the experiment.

[**Talk to Model A**](https://getbuddyai.app/model-a/) · [Train your first chat model](CHAT.md) · [Read the Buddy source](examples/chat/model-a.buddy)

Model A is a small experimental transformer trained from scratch on 1,859 examples. Try “Explain model weights” or ask it to draw a blue ball, then say “Make it red”. It generates Buddy code on your device and works offline after the first load. The [evaluation](CHAT.md#what-we-tested) shows where it still struggles. Buddy Lang 0.6.1 includes the original 573,541 weights, the full training set and a [C engine](src/chat/core.c) for training and inference. It runs on the CPU through bundled WebAssembly or as a directly compiled executable. The default needs no Python, GPU or API key.

**[Model A Nano](NANO.md)** generates short replies offline with 10 million parameters. We trained it from scratch twice. The second run used 6,248 conversations, including [everyday exchanges written in Buddy](examples/nano/everyday.buddy). It can combine familiar details and still makes mistakes on unfamiliar names and topics. [Compare both runs](NANO.md#the-second-run) or [train a practice model](NANO.md#write-conversations-in-buddy) with two `.buddy` files. Use Buddy Lang 0.7.0 or this checkout for Nano.

**Offline conversation** · [Model A](https://getbuddyai.app/model-a/) includes English automatically. Wait for **Ready offline** once, then reopen the same address in your browser. Try “What is a loop?” → “Show me the code” → “What about a function instead?” The web app uses about 10.5 MB of offline files. It checks for published updates when online. New versions take effect in a fresh chat. If you have an older copy, open [the update link](https://getbuddyai.app/model-a/latest/).

**World knowledge on your device** · Try “Who is Usain Bolt?” → “Where was he born?” or “Which country is larger, Chad or Nigeria?” The [world questions model](examples/chat/atlas.buddy) reads a compressed reference with 122,949 public biography records, 34,306 populated places, 250 countries and territories, and all 118 chemical elements. These 157,623 records add about 3 MB to the offline reference. They can contain mistakes or outdated estimates. [How to build and test it](CHAT.md#offline-world-knowledge) · [Data sources and licenses](model-a/atlas-sources.txt)

**Automatic web answers** · Try “Who is Elon Musk?” or “Who wrote Pride and Prejudice?” With Web on, Model A checks public factual topics even when it already has a local answer. It uses Wikipedia and one of DuckDuckGo Instant Answers, Open Library, Crossref or Free Dictionary. The browser can reuse recent sourced results offline and learn which sources you find helpful. In settings you can review, pause or clear that learning. Turn off the globe before sharing sensitive details. [How lookup and learning work](CHAT.md#facts-follow-ups-and-web-answers).

**Answers from evidence** · Try “How many years between 1903 and 1969?” offline. A [small Buddy transformer](examples/chat/answers.buddy) learns to compose short answers about people, organizations and dates. The app copies names and dates from the source and calculates elapsed years on your device. [Train it locally](CHAT.md#train-the-answer-model).

**Buddy programs as training data** · A [113,047-parameter conversation model](examples/chat/dialogue.buddy) learns to recognize follow-ups from 846 prompts. A second model learns from [eight checked Buddy programs](scripts/lesson-code.mjs), including a chatbot, a painting and an animated scene. The app checks its generated code against the example before showing it. [See how to retrain both models and what was tested](CHAT.md#use-buddy-programs-as-training-data). These experiments and the [compact export tools](CHAT.md#make-an-offline-model-smaller) ship with Buddy Lang 0.7.0.

**Connect facts** · Try “Kira is faster than Ana. Drew is slower than Ana. Who is the fastest?” Then ask “Who is the slowest?” The app quotes the facts it used. A [second model trained in Buddy Lang](examples/ml/relations.buddy) learns how directions combine along a chain of up to six facts. [See how to retrain it and what the tests cover](CHAT.md#connect-facts-offline).

**Word meanings** · Ask “What does bank mean?” and try two sentences, one about money and one about a river. A [small context model](examples/chat/context.buddy) helps distinguish 38 meanings of 16 words. You can also [teach the app a new word for this chat](CHAT.md#explore-word-meanings). The [new tokenizer](CHAT.md#train-with-byte-pairs) can encode unfamiliar Unicode text. The model still needs examples to learn what words mean.

**Pretrain on plain text** · The [English experiment](PRETRAIN.md) trained two 2.1-million-parameter models from scratch on 2.65 million words. The built-in dictionary has 76,883 English headwords. Try “Define glacier” and “What does trunk mean in a car?” WordNet supplies the definitions. A model trained to predict missing words helps rank them.

[**Watch Gravity** · 64 seconds](https://buddy-gravity-film.lemonydoor128.chatgpt.site/) · [Download the 1080p MP4](https://buddy-gravity-film.lemonydoor128.chatgpt.site/Buddy-Lang-Gravity.mp4) · [Film source and credits](scripts/gravity/README.md)

[Explore First Bounce](https://buddy-first-bounce.lemonydoor128.chatgpt.site/) · [Train from a scene](#train-a-model-from-a-buddy-scene) · [Test on a real recording](#test-on-a-real-recording) · [Dataset format](DATASET.md)

**0.7.0 · developer preview** · [Agent guide](AGENTS.md) · [Models and PyTorch](AI.md) · [Apps and scripting](APPS.md) · [2D painting](PAINTING.md) · [3D reference](LANGUAGE.md)

[Open the playground](https://getbuddyai.app/buddy-lang/) · [Watch the 30-second demo](https://getbuddyai.app/buddy-lang/buddy-lang.mp4) · [Beginner tutorials](TUTORIALS.md) · [Public roadmap](ROADMAP.md)

[Buddy3D](https://getbuddyai.app/buddy3d/) turns a photo into a 360° colored mesh in your browser. Download the Buddy code, an animated GLB or a depth picture. [Read the file format and program guide](BUDDY3D.md) to package a photo or a full 3D world with the CLI.

[Voice playground](https://getbuddyai.app/buddy-lang/#voice) lets you code conversations and sound effects, then save a stereo WAV. [Listen to the demo](https://getbuddyai.app/buddy-lang/lights-out.wav) or [learn the syntax](VOICE.md).

**New in 0.7.0** · [Try Model A Nano](https://getbuddyai.app/model-a-nano/), [compare both runs](https://getbuddyai.app/model-a-nano/comparison/) or [train a model on multi-turn conversations](NANO.md#write-conversations-in-buddy).

You can also generate [labeled datasets](DATASET.md), simulate falling objects, or try [timed speech and instrument notes](VOICE.md). The public playground trains dense models. Run chat training and dataset generation locally.

## What you can make

You write a plain text `.buddy` file. A person can edit it by hand. An AI agent can write it, check it and fix errors using line numbers and structured diagnostics.

| Start with | What Buddy does | Try it |
|---|---|---|
| `world` | Places 3D objects, text and controls, animates joints and materials, runs interactions and keyframes, and simulates effects such as ripples and falling spheres. | [Car](#rove-gt) · [Animated jellyfish](#living-worlds) · [Water](#moving-water) · [Games and dashboards](LANGUAGE.md) |
| `painting` | Replays editable brush marks in order and exports a PNG or an offline player. | [Paintings](#paintings) |
| `photo` or a sculpted `world` | Packages a photograph with depth or builds a mesh you can orbit and export. Surfaces hidden from one photograph are estimates. | [Buddy3D guide](BUDDY3D.md) |
| `videoedit` | Tracks clicked video objects over time, applies bounded editing commands, and supports relative-depth layers. Experimental. | [4D Edit guide](4DEDIT.md) |
| `voice` | Times speech and procedural effects and writes stereo WAV audio. Speech uses optional pretrained voice files. | [Voice](VOICE.md) |
| `app` | Combines typed functions, conditions, loops, reusable components, responsive layouts and state. The host controls access to APIs and storage. | [Apps and workflows](APPS.md) |
| `model` | Trains a small classifier or regression model locally in JavaScript, saves weights and makes predictions. | [Model lab](AI.md) |
| `chat` | Trains a transformer from question and reply pairs and exports a self-contained HTML chat. | [Train Sprout](CHAT.md) |
| `dialogues` | Defines conversations, alternate questions and a separate validation set for a token network. | [Write conversations in Buddy](NANO.md#write-conversations-in-buddy) |
| `network` | Describes a neural network and checks its shapes. Nano uses the native CPU trainer. Other networks can use PyTorch. | [CNN and transformer examples](AI.md#pytorch) |

The `dataset` command accepts a `world`, `painting` or `voice` program. A scene can produce labeled frames and a movie. A painting can pair code with an image. A voice program can pair lines and timings with audio. The worked training studies below use motion and images.

## Get started

Try **3D scene**, **2D art**, **Voice**, **Web app**, **ML model** or **PyTorch** in the [browser playground](https://getbuddyai.app/buddy-lang/#playground). Run examples without an account, download a `.buddy` file or copy a link containing its source. Browser training supports small dense models. The PyTorch tab checks shapes and parameter counts. Training those networks requires Python.

With Node.js 22.13 or newer, install the CLI and try a bundled example.

```sh
npm install buddy-lang@0.7.0
npx buddy --help
npx buddy render node_modules/buddy-lang/examples/paintings/sunset.buddy > sunset.png
npx buddy run node_modules/buddy-lang/examples/ml/xor.buddy
```

Train a tiny chat model, ask a question, then open `sprout.html` in a browser.

```sh
npx buddy train node_modules/buddy-lang/examples/chat/tiny.buddy > sprout.json
npx buddy ask sprout.json "when should i water basil"
npx buddy build sprout.json > sprout.html
```

You can also render a nine-second soundscape and export a rotating 3D mesh. Both commands work offline after installation.

```sh
npx buddy voice node_modules/buddy-lang/examples/voice/shore.buddy > shore.wav
npx buddy glb node_modules/buddy-lang/buddy3d/examples/apple.buddy > apple.glb
```

For spoken dialogue, use Python 3.9+ once to download the [optional speech files](VOICE.md#render-offline). The CLI then synthesizes speech locally.

```sh
python3 node_modules/buddy-lang/python/voice_assets.py
npx buddy voice node_modules/buddy-lang/examples/voice/storm.buddy > lights-out.wav
```

Choose **Connect AI** to [pair a local MCP agent](AGENTS.md#pair-with-the-playground) or [ask a compatible provider](TUTORIALS.md#ask-an-agent-for-a-change) for a draft. Review the code before running it. Never share secrets in playground links.

## Run the full editor from source

With Node.js 22.13 or newer, clone the repo and run the following commands.

```sh
git clone https://github.com/Okediya/Buddy-lang.git
cd Buddy-lang
npm ci
node bin/buddy.js check examples/ml/iris.buddy
node bin/buddy.js run examples/ml/iris.buddy
npm run dev
```

In the browser, select **Models**, choose **Iris classifier** and press **Train locally**. Edit the four measurements and select **Predict**. Save the weights as JSON and run them with the CLI. No cloud account, API key or external model download is needed.

![Buddy model lab with local training and a prediction](docs/model-lab.png)

## Train a model from a Buddy scene

**Can a computer estimate gravity by watching a ball fall?** Buddy knows the acceleration because you set it in the program. The learner only gets a measurement from two pictures. The experiment checks whether that measurement is enough to predict the setting on a new run.

### 1. Define the world

This small example is a starting point. The [full scene](examples/reality/drop.buddy) used for the measurements adds a fixed camera, a backdrop, lights and reflective metal.

```text
world "First bounce" gravity 9.81 grid off
sphere "Ball" at 0 3.55 0 size 1.18 drop on restitution 0.72 color #ff5026
box "Floor" at 0 -0.15 0 width 26 height 0.3 depth 10 color #a4b9c7
```

One world unit represents one metre here. The ball starts at rest. `restitution 0.72` means it leaves the floor with 72% of its incoming vertical speed. The motion assumes a flat ground plane with no air resistance. The box makes that floor visible.

### 2. Make the examples and fit the model

Install Node.js 22.13+, a C++17 compiler available as `c++` and FFmpeg with libx264 and AAC. After cloning the repository and running `npm ci`, run these commands from its root. Use new output directory names for each run. This example runs on the CPU without an API key, GPU or speech download.

```sh
node bin/buddy.js check examples/reality/drop.buddy
node bin/buddy.js dataset examples/reality/drop.buddy data examples/reality/gravity.json
node examples/reality/learn.mjs data training
node bin/buddy.js run training/gravity.buddy
node bin/buddy.js predict training/model.json '[0.2375]'
```

The [plan](examples/reality/gravity.json) creates 12 versions with gravity from 3 to 17 m/s². Each produces 21 frames at 12 fps, giving **252 color images** with matching object and depth maps. Eight simulations train the model. Four are reserved for testing. Keep all frames from a simulation in the same split.

The [training script](examples/reality/learn.mjs) verifies file hashes, finds the center of the orange pixels at release and half a second later, then divides the distance between those centers by the image height. That one number is the input. The gravity setting is the answer the model tries to predict. File names, depth, object IDs, source code and true positions stay out of the input.

Open `training/gravity.buddy` to inspect the exact rows and settings. Here are a few lines from the generated file, rounded for readability.

```text
model "Gravity from two frames" inputs 1 outputs 1 seed 7
train epochs 1800 rate 0.25
sample 0.071373 -> 3
sample 0.194190 -> 8
sample 0.410172 -> 17
test 0.237486 -> 9.81
```

`sample` rows update a slope and an intercept. `test` rows only measure errors. `learn.mjs` saves the fitted weights in `training/model.json` and the individual predictions in `training/report.json`. The `run` command repeats training from the full generated program. The last command loads the weights directly. A fall through 23.75% of the image height gives about **9.816 m/s²** in this setup.

### 3. Read the dataset from your own code

| Files | How to use them |
|---|---|
| `original.buddy`, `plan.json`, `ID/program.buddy`, `ID/nodes.json` | Recreate a scene, inspect the edits, or pair an optional human-written prompt with a checked program. |
| `manifest.json` | Check the format, synthetic flag, settings, counts and file hashes. Save the engine revision and dependency versions with your experiment. |
| `records.jsonl` | Read one row per program with its split, edits and output paths. World records include gravity and contact events. |
| `frames.jsonl` | Read one row per frame with time, camera orientation, object transforms, visible bounding boxes and image paths. |
| `rgb-*.png`, `ids-*.png`, `depth-*.png` | Use color as input and the aligned maps as targets for object segmentation or depth estimation. |
| `sound.buddy`, `audio.wav`, `clip.mp4` | Inspect the soundtrack and play the optional media outputs where requested. |

For example, run this Python snippet from the checkout after step 2. It uses the standard library to pair the two color images with their training label. It leaves out all four test simulations.

```python
import json
from pathlib import Path

root = Path("data")
def rows(name):
    with (root / name).open(encoding="utf-8") as file:
        for line in file:
            yield json.loads(line)

frames = {(f["id"], f["frame"]): root / f["rgb"] for f in rows("frames.jsonl")}
for scene in rows("records.jsonl"):
    if scene["split"] == "train":
        key = scene["id"]
        pair = frames[key, 0], frames[key, 6]  # Half a second at 12 fps
        print(*pair, scene["world"]["gravity"])
```

Decode the two images into tensors for an external vision model, or extract a feature as `learn.mjs` does. Pass only the intended features into the model. For segmentation, read object IDs as raw 8-bit integers. For depth, multiply nonzero 16-bit samples by the frame's `depthStep` to get distance along the camera ray. Zero means no hit. The [format guide](DATASET.md#read-the-output) explains camera geometry, mask edges and limits.

### 4. Change the camera and check what breaks

The fixed studio test had **0.031 m/s² mean absolute error** across four held-out settings. Always predicting the average training gravity gave 3.859 m/s². The same ball, room, lighting and camera appear in every example. Even the opening frame is shared.

```sh
node examples/reality/transfer.mjs study
node examples/reality/estimate.mjs study study/data/wide-earth/rgb-0000.png study/data/wide-earth/rgb-0001.png
```

This [second study](DATASET.md#does-the-model-work-outside-the-original-camera-setup) renders 40 scenes. A small Buddy classifier learns to identify ball pixels from 1,024 examples labeled with object masks. A script groups those pixels and measures the fall in ball diameters. A second model estimates gravity. Only the two RGB images and saved weights are needed for prediction.

| Test | What happened in a local CPU run |
|---|---|
| Wider Earth shot, true value 9.81 | The original estimate fell to 6.85. Measuring in ball diameters gave 9.97 m/s². |
| Steep camera angle | Average error **increased** from 1.606 to 1.872 m/s². Perspective still matters. |
| Four fresh settings with a green ball, cooler light and new framing | The red tracker missed all four. The learned detector found all four and the new model averaged 0.239 m/s² error. |

For a stronger test, reserve whole families of scenes before tuning. A different filename or a new frame of the same drop can still show nearly identical pixels.

## Test on a real recording

The automatic detector followed the wrong part of a classroom video and estimated about **0.11 m/s²**. We tried a separate experiment. A person marked the starting point and supplied a ruler scale. A color tracker then measured the ball over 17 frames spanning 0.64 seconds.

A new Buddy model trained on **320 simulated falls** from eight gravity values, five drift settings and eight noise draws. It used the recording's timestamps to simulate matching intervals. Its inputs were 16 vertical displacements, measured in metres. The real images and the teacher's marked positions were excluded from the training rows.

| Method on the same recording | Gravity in m/s² |
|---|---:|
| Approximate Earth reference | 9.81 |
| Model with assisted tracking | 10.68 |
| Ordinary quadratic fit to that same track | 10.57 |

The model was **8.8% high**. The conventional fit was closer. We designed the tracker after seeing the video. One assisted example cannot establish accuracy on new recordings.

Follow [First real drop](REAL-VIDEO.md) to get Loo Kang Wee's licensed video and Tracker file. Save them as `footage.mp4` and `source.trk`. After creating `study` above, run the prediction first and score it separately.

```sh
node examples/reality/real.mjs footage.mp4 predictions examples/reality/wee.json study
node examples/reality/score-real.mjs predictions source.trk footage.mp4
```

Open `predictions/report.html` locally to inspect the track. The folder includes the model source, weights, measurements and scores. The [recording guide](REAL-VIDEO.md#try-another-recording) covers camera setup and calibration for your own clip.

## Other ways to use AI with Buddy

- **Write Buddy with an agent.** Give it the [agent guide](AGENTS.md) and a small example. Have it check proposals with `node bin/buddy.js check FILE` or use [MCP pairing](AGENTS.md#pair-with-the-playground). You decide what to share and apply. Pairing by itself never starts training.
- **Train on your own numbers.** Use `sample` and `test` rows for classification or regression. The [JavaScript engine](AI.md#javascript) also takes arrays and exports portable weights. Use [local inference](AI.md#local-inference) for single predictions or streamed batches. Keep the development server on your own machine.
- **Train with Python.** The optional [PyTorch bridge](AI.md#pytorch) builds CNNs and small causal transformers. It also includes full fine-tuning, LoRA, experimental 4-bit adapters, clustering and reinforcement learning examples. GPU support comes from PyTorch. The tiny text, image, audio and video exercises demonstrate training mechanics. They do not supply production generative models.
- **Create training pairs for another model.** Store a written prompt and a checked program, or pair source with its render. A dataset prompt is metadata. You choose the external model, tokenizer or image loader, loss and evaluation method. Check the rights to any assets or recordings before sharing a dataset.

## Paintings

Buddy can paint [Mona Lisa](examples/paintings/mona-lisa.buddy) from 67,468 editable marks. [Replay the portrait in your browser](https://getbuddyai.app/buddy-lang/mona-lisa/) or [edit a sunset](https://getbuddyai.app/buddy-lang/#painting). The example uses strokes fitted to a museum scan. The [painting guide](PAINTING.md) covers the brush math, source credit, and a six-command starter painting. For the examples below, run the commands from a checkout after `npm ci`.

```sh
node bin/buddy.js render examples/paintings/mona-lisa.buddy > portrait.png
node bin/buddy.js build examples/paintings/mona-lisa.buddy > portrait.html
```

Open the HTML file offline to replay the layers, inspect the source or export the current frame.

## Living worlds

Open [Medusa](examples/medusa.buddy) from the scene menu in the full editor, or build the standalone study below.

```sh
npm ci
node bin/buddy.js check examples/medusa.buddy
npm run offline
npm run study
npm run test:living
npm run capture -- examples/medusa.buddy medusa.mp4 12 --native
```

Open `offline/Medusa.html` in Chrome with WebGL 2 enabled. Drag to orbit, click near the tentacles, reverse **Current** and toggle **Wireframe**. Select **Edit source**, change `count 40` to `count 12` in Threads and press **Run**. Save the updated Buddy file with the download button. Choose **Try the rocket** for [Ignition](examples/ignition.buddy). Its side boosters use two moving pivots attached to the ship. You can switch between the two scenes without losing edits during the session. The editor preserves the last valid scene on a syntax error.

Medusa draws directly with WebGL 2. The [direct renderer](LANGUAGE.md#direct-webgl-2-renderer) supports joints, shells, strands and their motion. The browser test verifies the edited file and the GLB and HTML exports. A separate module test checks that the renderer bundles using only Buddy source. Run it with `node tests/living.test.js`.

The full editor is in `offline/Buddy-Lang.html`. Open the scene menu, select **Medusa · living 3D**, then **Preview**. Use **Shapes** to add a joint, shell or strand bundle. See the [language guide](LANGUAGE.md#living-worlds) for a four-line example.

The offline build recreates the output folder, so build the study afterward. Browser tests and MP4 capture use Chromium at `/usr/bin/chromium` or the path in `CHROMIUM`. Capture also requires FFmpeg with libx264. Use `--native` for the direct WebGL path or omit it to use the full editor renderer. Capture records at 1920 × 1080, 24 fps, without sound, for up to 600 seconds. Choose a new filename for each take.

## Render a glass of water from source

The [offline renderer](LANGUAGE.md#offline-cpu-rendering) in this checkout uses a CPU path tracer to render Buddy geometry. In [the water study](examples/water.buddy) a straight copper straw appears to shift where it enters the water. Edit the water level, move a light or change the camera to test what causes the image to change.

With Node.js 22.13+ and a C++17 compiler named `c++`, run

```sh
node bin/buddy.js render examples/water.buddy 480 12 > water.png
npm run test:trace
```

The CPU path tracer is experimental and runs locally through the CLI. The browser uses real-time rendering.

## Moving water

[Watch the short glass study](docs/slosh.mp4) or read [its Buddy source](examples/slosh.buddy). The copper straw holds still while the water moves around it. Change `gravity`, `height` or `radius` to see how the oscillation period changes.

For a live example, build [Ripple](examples/ripple.buddy) with `npm ci` and `npm run ripple`. Open `offline/Ripple.html` in a WebGL 2 browser. Tap the basin, orbit by dragging, switch on **Mesh**, or adjust gravity and damping. **Code** edits the scene. **Save .buddy** downloads it.

The [liquid reference](LANGUAGE.md#liquid-in-a-round-container) covers the wave model, its limits, and how to render a PNG sequence offline. The preview runs on WebGL. The clip uses the CPU path tracer. For browser tests, run `npm run offline`, then `npm run ripple`, then `npm run test:ripple`.

## ROVE GT

[ROVE GT](examples/rove-gt.buddy) describes a sports coupe in Buddy Lang. It uses [lofts, tubes and lathes](LANGUAGE.md#curved-panels-and-turned-parts). The geometry, paint, lighting, shadows and wheel animation are generated locally.

After `npm ci`, run these commands from the source directory.

```sh
node bin/buddy.js check examples/rove-gt.buddy
npm run gt
npm run test:gt
npm run still -- examples/rove-gt.buddy ROVE-GT-4K.png 49 10
```

Open `offline/ROVE-GT.html` in Chrome with WebGL 2. Drag to orbit, scroll to zoom and choose a paint color. Select the play icon for the wheel tracks, the bulb for lights or the cube for wireframe. The camera button saves a PNG. **Buddy code** opens the actual source. To slow the wheels, change both four-second tracks to eight seconds and press **Run**, then play. Save your edits with **Save .buddy** before closing.

The browser test and 4K still exporter use the Chromium executable in `CHROMIUM` or `/usr/bin/chromium`. The still command accepts optional camera angle and pitch values in degrees and writes to a new PNG file. Running `npm run offline` replaces the offline directory, so run `npm run gt` afterward.

## Pick a starting point

| First line | What it does | Run it |
|---|---|---|
| `painting "A window" size 320 400 ground #282219 grain 3 seed 11` | Layered brush marks and PNG export | [Open the painting playground](https://getbuddyai.app/buddy-lang/#painting) |
| `world "Garden"` | Real 3D text, games, charts, buttons and motion tracks | Open [timeline.buddy](examples/timeline.buddy) in the editor |
| `app "Shop" description "A small shop"` | Typed scripts, components, accessible HTML, state and host-granted actions | `node bin/buddy.js build examples/apps/counter.buddy > app.html` |
| `model "Iris" inputs 4 classes 3` | Dense classification and regression on CPU | `node bin/buddy.js run examples/ml/iris.buddy` |
| `chat "Sprout"` | Local transformer training and generation | [Chat guide](CHAT.md) |
| `dialogues "Study"` | Multi-turn examples for a token network | [Train the practice network](NANO.md#write-conversations-in-buddy) |
| `network "Vision" shape 1 8 8` | Declarative CNNs and causal transformers with optional PyTorch | [Python setup and tests](AI.md#pytorch) |

The full editor includes 3D editing and the model lab. The hosted playground also renders small paintings, previews apps and checks network declarations. [Agent instructions](AGENTS.md) cover JSON Schema, the JavaScript SDK and MCP configuration.

## Full 3D editor

![Buddy Lang editor showing the Wildwood starter](docs/playground.png)

This is a prototype. The editor uses JavaScript and Three.js. The [direct renderer](LANGUAGE.md#direct-webgl-2-renderer) uses JavaScript and WebGL 2 for a subset of world programs. An optional Blood program turns visitor counts into the bundled dashboard. Chat runs on Buddy’s C engine. The separate `network` backend uses PyTorch through Python.

[Download the six-second sample video](docs/Bubble-Pop.mp4?raw=1) · [Language reference](LANGUAGE.md) · [Contributing](CONTRIBUTING.md)

Use a recent browser with WebGL 2 for 3D.

- **Game** opens Wildwood. Press Preview, then move the fox with arrow keys, WASD or by tapping the ground or a coin. Collect all three coins. Escape or Stop returns to editing.
- **Dashboard** shows a chart, total, data table and two buttons. In Preview, click Last week to switch datasets, or Like to try a counter.
- **Motion** provides a short animated title. Change the words, then export a silent WebM.
- **+** opens your custom scene. Press T to add text. Select objects to change their material, transform, motion or interaction. Drag the background to orbit. Scroll or pinch to zoom.

Each starter and the custom scene have separate browser storage. Export .buddy files to back up your work. Use the scene name menu to open a file, rename a scene or restore its starter. Imported files occupy the custom slot. Undo history lives only in the current editing session.

### Opening earlier projects

Buddy Lang was previously called Strata. Open an existing `.strata` file through the scene menu and export it as `.buddy`. Both extensions use the same syntax. The editor also reads earlier saves from the same browser profile and site.

## Your first scene

Paste this into Code, then press Preview. Click the button to show and hide the chart.

```text
world "Report" angle 12 pitch 9 focus 0
text "Visits" at 0 2.9 0 size 0.8 color #634ae9
chart "By day" at 0 0 0 values "20,45,16,32" group "stats"
button "Show chart" at 0 -2.5 0 action toggle target "stats"
```

See [Language reference](LANGUAGE.md) for every object and property.

## Build and test

```sh
npm test
npm run build
npm run offline
npm run preview
```

Run `npm run site` to build the public playground in `site-dist/` and `npm run test:site` to test it with Chromium. The full editor build is in dist. The single-file build is offline/Buddy-Lang.html. It includes code, fonts, notices and the bundled examples. Open it in a WebGL 2 browser. Some browsers restrict persistent storage and clipboard access for local files.

To exercise the editor and verify exported files, run the browser checks while the dev server is up. The tests default to http://localhost:5173 and /usr/bin/chromium. Set BUDDY_LANG_URL and CHROMIUM to use another build or browser path.

```sh
npm run test:editor
npm run test:compatibility
npm run test:game
npm run test:lab
npm run test:api
npm run bench
```

## Use from Blood

The generator is tested with Anomaly Blood 0.0.25. Install [Blood](https://github.com/anomalyco/blood) with its native build prerequisites. Edit the arrays and channel summaries in generator/main.blood. Generate a dashboard with the following commands.

```sh
cd generator
blood check
blood test
blood run > ../examples/dashboard.buddy
```

Open the generated file in Buddy Lang. Any program that can write UTF-8 text can also generate a scene. The generator uses developer-authored static labels. Escape untrusted text as JSON strings if you adapt it to accept outside data.

## Embed the renderer

In a Vite project use the runtime entry point. Give the canvas a width and height in CSS. Install this source folder as a local dependency with npm if you use its package name.

```js
import { mount } from 'buddy-lang'
const canvas = document.querySelector('canvas')
const stage = await mount(canvas, 'world "Hi" focus 0\ntext "Hello" motion float')
// On unmount, call stage.destroy()
```

The runtime uses Vite asset URL imports for two local fonts. To distribute a scene without a build system, choose Playable HTML in Export.

## Scope of this version

Buddy supports small projects. Typed app scripts can call explicitly granted host functions and reference images by name. Scene tracks use code. Water supports a bounded circular wave simulation. The editor has no general-purpose physics engine, visual keyframe editor, arbitrary 3D file importer or multiplayer synchronization. The optional Python examples demonstrate training patterns on small datasets. They do not include pretrained general-purpose models or production-scale distributed serving. Text geometry covers the bundled Latin glyphs. WebM export requires lossy WebP canvas encoding. Slower GPUs take longer to render each frame. Camera orbit, pan and zoom are temporary viewing controls. Set the world properties in Code for the initial viewpoint of a saved scene.

## License

The code and original examples are MIT licensed. See the [portrait study](PAINTING.md#how-the-mona-lisa-program-was-made) for the public-domain scan credit. The [Iris data](examples/ml/iris.buddy) is attributed separately under CC BY 4.0. See [LICENSE](LICENSE). Fredoka and Inter are distributed under the SIL Open Font License. See src/fonts for their notices. The web build and HTML exports include applicable dependency notices. See [CONTRIBUTING.md](CONTRIBUTING.md) to get involved.
