# Buddy Lang

Buddy Lang is a small open-source 3D scene language and browser-based editor. Write a line of text, make a table, or drop a character into a scene. Each occupies real space. You can move the camera behind the letters or use the same lighting on a button and a tree.

![Buddy Lang editor showing the Wildwood starter](docs/playground.png)

This is a prototype. The renderer and editor are JavaScript using Three.js. An optional Blood program turns visitor counts into the bundled dashboard. The .buddy format is independent of both languages.

[Download the six-second sample video](docs/Bubble-Pop.mp4?raw=1) · [Language reference](LANGUAGE.md) · [Contributing](CONTRIBUTING.md)

## Try it

Use a recent browser with WebGL 2. With Node.js 22.12+ and npm installed, run the following commands.

```sh
git clone https://github.com/Okediya/Buddy-lang.git buddy-lang
cd buddy-lang
npm ci
npm run dev
```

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

The static web build is in dist. The single-file build is offline/Buddy-Lang.html. It includes code, fonts, notices and the three examples. Open it in a WebGL 2 browser. Some browsers restrict persistent storage and clipboard access for local files.

To exercise the editor and verify exported files, run the browser checks while the dev server is up. The tests default to http://localhost:5173 and /usr/bin/chromium. Set BUDDY_LANG_URL and CHROMIUM to use another build or browser path.

```sh
npm run test:editor
npm run test:compatibility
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

Buddy Lang supports small scenes, built-in behaviors and procedural objects. It has no physics simulation, custom scripting, networked state, asset importer or timeline editor. Text geometry covers the bundled Latin glyphs. WebM export requires lossy WebP canvas encoding. Slower GPUs take longer to render each frame. Camera orbit, pan and zoom are temporary viewing controls. Set the world properties in Code for the initial viewpoint of a saved scene.

## License

The code and original examples are MIT licensed. See [LICENSE](LICENSE). Fredoka and Inter are distributed under the SIL Open Font License. See src/fonts for their notices. The web build and HTML exports include applicable dependency notices. See [CONTRIBUTING.md](CONTRIBUTING.md) to get involved.
