# Buddy Lang

Buddy Lang is an open-source language for 2D paintings, 3D scenes, speech and sound, interactive web apps and small machine learning programs. Every program is a UTF-8 `.buddy` file. A person can write it in an editor. An agent can generate typed JSON, validate the result and use precise diagnostics to repair it.

**0.5.0 · developer preview** · [Agent guide](AGENTS.md) · [Models and PyTorch](AI.md) · [Apps and scripting](APPS.md) · [2D painting](PAINTING.md) · [3D reference](LANGUAGE.md)

[Open the playground](https://getbuddyai.app/buddy-lang/) · [Watch the 30-second demo](https://getbuddyai.app/buddy-lang/buddy-lang.mp4) · [Beginner tutorials](TUTORIALS.md) · [Public roadmap](ROADMAP.md)

[Buddy3D](https://getbuddyai.app/buddy3d/) turns a photo into a 360° colored mesh in your browser. Download the Buddy code, an animated GLB or a depth picture. [Read the file format and program guide](BUDDY3D.md) to package a photo or a full 3D world with the CLI.

[Voice playground](https://getbuddyai.app/buddy-lang/#voice) lets you code conversations and sound effects, then save a stereo WAV. [Listen to the demo](https://getbuddyai.app/buddy-lang/lights-out.wav) or [learn the syntax](VOICE.md).

**In this checkout** — [First bounce](DATASET.md) turns one Buddy program into a labeled dataset. Vary gravity, render the film and train a small Buddy regressor on motion measured from the images. The new `buddy dataset` command is unreleased.

## Get started

Try **3D scene**, **2D art**, **Voice**, **Web app**, **ML model** or **PyTorch** in the [browser playground](https://getbuddyai.app/buddy-lang/#playground). Run examples without an account, download a `.buddy` file or copy a link containing its source. Browser training supports small dense models. The PyTorch tab checks shapes and parameter counts. Training those networks requires Python.

With Node.js 22.13 or newer, install the CLI and try a bundled example.

```sh
npm install buddy-lang
npx buddy --help
npx buddy render node_modules/buddy-lang/examples/paintings/sunset.buddy > sunset.png
npx buddy run node_modules/buddy-lang/examples/ml/xor.buddy
```

In 0.5.0 you can also render a nine-second soundscape and export a rotating 3D mesh. Both commands work offline after installation.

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
| `network "Vision" shape 1 8 8` | Declarative CNNs and causal transformers with optional PyTorch | [Python setup and tests](AI.md#pytorch) |

The full editor includes 3D editing and the model lab. The hosted playground also renders small paintings, previews apps and checks network declarations. [Agent instructions](AGENTS.md) cover JSON Schema, the JavaScript SDK and MCP configuration.

## Full 3D editor

![Buddy Lang editor showing the Wildwood starter](docs/playground.png)

This is a prototype. The editor uses JavaScript and Three.js. The [direct renderer](LANGUAGE.md#direct-webgl-2-renderer) uses JavaScript and WebGL 2 for a subset of world programs. An optional Blood program turns visitor counts into the bundled dashboard. The optional neural network backend uses PyTorch through Python.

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
