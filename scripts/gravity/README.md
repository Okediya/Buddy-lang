# Can AI learn gravity from code?

A 64-second film about [First Bounce](../../DATASET.md) and [the classroom trial](../../REAL-VIDEO.md). The output is a 1920 × 1080 MP4 at 30 fps. The film uses on-screen text and sound effects. The published cut adds an original instrumental generated with OpenAI Sound.

| Time | What appears | How it was made |
|---|---|---|
| 0–8 s | Opening question and a close-up of a metal ball | [Macro scene](macro.buddy) with a tighter camera and larger sphere for the title shot |
| 8–16 s | The ball drops, then the view separates into three planes | [Buddy world](../../examples/reality/drop.buddy), [film plan](../../examples/reality/film.json) and the corresponding color, object ID and depth images at 0.5 s. The ID and depth maps have display colors. |
| 16–28 s | Gravity dial, contact sheet and globe | All 12 versions of the [training scene](../../examples/reality/gravity.json). Tiles on the globe repeat footage for the graphic. |
| 28–40 s | Two frames, measured displacement and predicted gravity | The actual Earth row of `training/report.json`. The waves behind the number are decorative. |
| 40–56 s | Detection failure, 320 simulated trajectories, assisted measurement and result | The first 17 frames from the classroom recording, the rows in `predictions/trajectory.buddy` and the saved measurements. Only the assisted sequence displays a position overlay. |
| 56–64 s | Closing type and Buddy | [Buddy's 3D mark](buddy.buddy) rendered by the CLI |

[Buddy source](foley.buddy) sets the sound effects, including three impacts timed to the simulated floor contacts. [edit.js](edit.js) uses Canvas for the typography, projections, motion and edit. [render.mjs](render.mjs) loads the experiment files into Chromium with networking disabled for the page and pipes frames to FFmpeg. The source code and the third-party recording have separate licenses.

## Render your own copy

Run these commands from the repository root after `npm ci`. Use a new output directory. Install the [dataset prerequisites](../../DATASET.md#run-it), Chromium, FFmpeg and URW Base 35 fonts. On other systems set `CHROMIUM`, `SERIF` and `ITALIC` to your Chromium executable, P052 Roman and P052 Italic font files. The renderer uses the repository's Inter font for labels.

First get `footage.mp4` and `source.trk` as described in [First real drop](../../REAL-VIDEO.md#reproduce-the-measurements). Use the documented recording and plans. The text, timing, visual framing, calibration and credits are specific to these experiments.

```sh
mkdir gravity
cp footage.mp4 source.trk gravity/
node bin/buddy.js dataset examples/reality/drop.buddy gravity/data examples/reality/gravity.json
node examples/reality/learn.mjs gravity/data gravity/training
node examples/reality/transfer.mjs gravity/study
node examples/reality/real.mjs gravity/footage.mp4 gravity/predictions examples/reality/wee.json gravity/study
node examples/reality/score-real.mjs gravity/predictions gravity/source.trk gravity/footage.mp4
node bin/buddy.js dataset examples/reality/drop.buddy gravity/film examples/reality/film.json
node bin/buddy.js render scripts/gravity/macro.buddy 1000 32 > gravity/orb.png
node bin/buddy.js render scripts/gravity/buddy.buddy 400 16 > gravity/mark.png
node bin/buddy.js voice scripts/gravity/foley.buddy > gravity/foley.wav
```

The default render includes Buddy effects only. To mix in your own 64-second instrumental, put it in `gravity/Gravity.wav` before rendering. The score, recording and intermediate frames are excluded from the repository. The renderer reads only the image planes from `gravity/film`, so the speech model is unnecessary.

```sh
mkdir gravity/review
node scripts/gravity/render.mjs gravity gravity/review 6.9 13.4 26.8 31.1 46.9 53.6 62
node scripts/gravity/render.mjs gravity gravity/film.mp4
```

The first call writes stills at the requested times. The second renders 1,920 frames. Rendering and the path tracing step can each take several minutes.

## Classroom footage

Loo Kang Wee, [Tracker Video Analysis, Bouncing Ball](https://www.compadre.org/Portal/items/detail.cfm?ID=11705), 2012, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The film crops, slows, repeats and annotates a short excerpt. Keep attribution and a link to the license with copies of the film.
