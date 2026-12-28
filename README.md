# Buddy Lang

Buddy Lang is an open-source language for 3D scenes, interactive web apps and small machine learning programs. Every program is a UTF-8 `.buddy` file. A person can write it in an editor. An agent can generate typed JSON, validate the result and use precise diagnostics to repair it.

**0.3.0 · developer preview** · [Agent guide](AGENTS.md) · [Models and PyTorch](AI.md) · [Apps and scripting](APPS.md) · [3D reference](LANGUAGE.md)

[Open the playground](https://getbuddyai.app/buddy-lang/) · [Watch the 30-second demo](https://getbuddyai.app/buddy-lang/buddy-lang.mp4) · [Beginner tutorials](TUTORIALS.md) · [Public roadmap](ROADMAP.md)

## Get started

Try **3D scene**, **Web app**, **ML model** or **PyTorch** in the [browser playground](https://getbuddyai.app/buddy-lang/#playground). Run examples without an account, download a `.buddy` file or copy a link containing its source. Browser training supports small dense models. The PyTorch tab checks shapes and parameter counts. Training those networks requires Python.

With Node.js 22.13 or newer, install the CLI and try a bundled example.

```sh
npm install buddy-lang
npx buddy --help
npx buddy run node_modules/buddy-lang/examples/ml/xor.buddy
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

## Pick a starting point

| First line | What it does | Run it |
|---|---|---|
| `world "Garden"` | Real 3D text, games, charts, buttons and motion tracks | Open [timeline.buddy](examples/timeline.buddy) in the editor |
| `app "Shop" description "A small shop"` | Typed scripts, components, accessible HTML, state and host-granted actions | `node bin/buddy.js build examples/apps/counter.buddy > app.html` |
| `model "Iris" inputs 4 classes 3` | Dense classification and regression on CPU | `node bin/buddy.js run examples/ml/iris.buddy` |
| `network "Vision" shape 1 8 8` | Declarative CNNs and causal transformers with optional PyTorch | [Python setup and tests](AI.md#pytorch) |

The full editor includes 3D editing and the model lab. The hosted playground also previews apps and checks network declarations. [Agent instructions](AGENTS.md) cover JSON Schema, the JavaScript SDK and MCP configuration.

## Full 3D editor

![Buddy Lang editor showing the Wildwood starter](docs/playground.png)

This is a prototype. The renderer and editor are JavaScript using Three.js. An optional Blood program turns visitor counts into the bundled dashboard. The optional neural network backend uses PyTorch through Python.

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

Buddy supports small projects. Typed app scripts can call explicitly granted host functions and reference images by name. Scene tracks use code. The editor has no physics engine, visual keyframe editor, arbitrary 3D file importer or multiplayer synchronization. The optional Python examples demonstrate training patterns on small datasets. They do not include pretrained general-purpose models or production-scale distributed serving. Text geometry covers the bundled Latin glyphs. WebM export requires lossy WebP canvas encoding. Slower GPUs take longer to render each frame. Camera orbit, pan and zoom are temporary viewing controls. Set the world properties in Code for the initial viewpoint of a saved scene.

## License

The code and original examples are MIT licensed. The [Iris data](examples/ml/iris.buddy) is attributed separately under CC BY 4.0. See [LICENSE](LICENSE). Fredoka and Inter are distributed under the SIL Open Font License. See src/fonts for their notices. The web build and HTML exports include applicable dependency notices. See [CONTRIBUTING.md](CONTRIBUTING.md) to get involved.
