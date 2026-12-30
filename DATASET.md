# First bounce

An experiment in Buddy Lang 0.6.0 using Buddy programs as reproducible training examples.

A program defines a world, including things a camera cannot see directly. When Buddy renders a falling ball, it knows the gravity, the identity of each object and when the ball hits the ground. Keeping the source alongside the observations lets an agent change a single property and render a new example.

## Run it

Use Node.js 22.13+ from this checkout. For a 3D world, install a C++17 compiler available as `c++`. For MP4, install FFmpeg with libx264 and AAC. The sample training run uses synthetic impacts and needs no speech download. Each output path must be a new directory inside an existing parent.

```sh
node bin/buddy.js check examples/reality/drop.buddy
node bin/buddy.js dataset examples/reality/drop.buddy data examples/reality/gravity.json
node examples/reality/learn.mjs data training
node bin/buddy.js run training/gravity.buddy
node bin/buddy.js predict training/model.json '[0.2375]'
```

The first command below generates one labeled image with default settings. The next two show independent painting and audio datasets.

```sh
node bin/buddy.js dataset examples/reality/drop.buddy still
node bin/buddy.js dataset examples/paintings/light.buddy painting
node bin/buddy.js dataset examples/reality/narration.buddy speech
```

Speech uses the [optional local voice assets](VOICE.md#render-offline). The provided narration uses the synthetic Luna speaker. After installing those assets, add narration and build the offline viewer. Run these commands after creating `data` and `training` above. The viewer is designed for these two specific plans. It embeds the clips and display maps and can be opened offline.

```sh
node bin/buddy.js dataset examples/reality/drop.buddy film examples/reality/film.json examples/reality/narration.buddy
node examples/reality/view.mjs data training film first-bounce.html
```

## What the model learns

The training plan makes 12 versions of one scene. Gravity changes from 3 to 17. Each simulation lasts 1.75 seconds and produces 21 frames at 12 fps. One world unit represents a metre in this example. All balls are still falling after half a second.

1. Read the original RGB PNGs at 0 and 0.5 seconds. The script checks file hashes before training.
2. Weight each pixel by how much red exceeds the larger of green and blue, with a threshold of 35. Measure the vertical center of these weights. Subtract the two centers and divide by image height.
3. Feed this one number to a Buddy linear model with a slope and an intercept. The targets are the gravity settings from eight training programs. The model receives no source, IDs, file names, depth, audio or positions as input.
4. Use the other four programs for evaluation. Compare mean absolute error against always predicting the training mean. The script saves a readable Buddy model program, learned weights and per-example results. The training rows alone update the weights.

In a local CPU run the model estimated 9.816 for a scene set to 9.81. Mean absolute error on the four held-out settings was 0.031 m/s². The constant baseline gave 3.859 m/s². These numbers describe one small interpolation exercise. The camera, ball color, timing, scale, light and studio were shared. The model has never seen a real recording. A camera move or a second red object could spoil the estimate. Every split includes the same opening image because the acceleration has yet to affect the ball.

## Design a dataset

`buddy dataset FILE NEW_DIRECTORY [PLAN.json] [VOICE.buddy]` writes a synthetic dataset. A minimal plan can be saved as JSON.

```json
{
  "width": 256,
  "samples": 4,
  "frames": 24,
  "fps": 12,
  "video": true,
  "impacts": true,
  "items": [
    { "id": "earth", "split": "train", "prompt": "A chrome ball drops and bounces." },
    {
      "id": "low",
      "split": "test",
      "changes": [
        { "node": 0, "field": "gravity", "value": 4 },
        { "node": 1, "field": "color", "value": "#439ce7" }
      ]
    }
  ]
}
```

Each item starts from the original program. Use `buddy parse FILE` to see node numbers, starting at zero for the header. An edit sets a typed property. Use JSON booleans for `on` and `off`, and arrays for vectors. The exporter checks each complete program with Buddy's emitter and parser. A prompt describes an example for later use. It does not produce code or trigger a network call.

- All plans accept 1–128 items, each with a unique ID starting with a lowercase letter and containing up to 48 lowercase letters, digits or hyphens. Defaults are one item named `original` and the `train` split. Other splits are `validation` and `test`. Each item supports up to 64 changes, with one change per field per node. Identical normalized programs cannot cross splits. Visually equivalent programs and repeated frames can still exist. Split related scenes by family when measuring generalization.
- A `world` plan defaults to width 256, 4 samples per pixel, 1 frame, 12 fps, no video and no impacts. Set 16–4096 pixels of width, 1–512 samples, 1–600 frames at 1–60 fps and at most 30 seconds. Keep the total under 1,073,741,824 pixel samples. The [offline renderer](LANGUAGE.md) supports boxes, spheres, liquids, joints and the loft, tube and lathe surfaces. A visible floor needs geometry.
- `impacts` uses [dropped spheres](LANGUAGE.md#falling-spheres). A synthetic percussive sound at each contact scales with incoming speed. An optional voice program can add speech or effects. The generated audio source must fit [voice limits](VOICE.md), including the 256-note limit. The WAV keeps the full soundtrack. The MP4 ends at the chosen frame count and pads odd dimensions by one pixel when necessary.
- A `painting` accepts items and width. A `voice` accepts items. Change the `label` on a `say` node for new words, or the `speaker` on the voice header for another synthetic voice.
- Source and plans are data. The host selects all paths. The command creates the destination exclusively. A completed export contains a manifest. Use a fresh directory when retrying an interrupted process.

## Read the output

| File | Contents |
|---|---|
| `original.buddy`, `plan.json`, optional `soundtrack.buddy` | Inputs for regeneration |
| `manifest.json` | Format `buddy-dataset/1`, synthetic flag, version, settings, counts and SHA-256 hashes of output files excluding the manifest itself |
| `records.jsonl` | One row per program with split, prompt, changes, relative paths, world settings or speech lines as applicable |
| `frames.jsonl` | One row per world frame with program ID, split, index, time, camera orientation, object transforms, visibility and image paths |
| `ID/program.buddy`, `ID/nodes.json` | Canonical source and parsed nodes. Comments and original formatting stay in the original file. |
| `ID/rgb-0000.png`, `ids-0000.png`, `depth-0000.png` | Color image, 8-bit object index and 16-bit distance map for the same time |
| `ID/painting.png`, `audio.wav`, `sound.buddy`, `clip.mp4` | Outputs appropriate to the program and plan |

Frame time is the zero-based frame index divided by fps. Object IDs index the parsed program, so hidden objects and joints can leave gaps. Zero means sky. The mask samples the first surface at each pixel center through a pinhole, including glass. RGB can differ at edges because it samples area, transparency, reflections and lens blur. Read both label PNGs as raw grayscale integers without gamma conversion. Multiply each nonzero depth value by the row's `depthStep` for distance along the camera ray in world units. A zero depth sample is a miss. In orthographic mode each ray starts on the camera plane.

Matrices are column-major. The camera matrix gives orientation. The world header supplies focus, projection and frame size. Camera distance is half the vertical frame size divided by the tangent of half the vertical field of view. Each object's `matrix` maps local to world coordinates. A visible `box` is [left, top, width, height] in pixels from the upper left, or null when no center ray hit the object. A dropping sphere includes center height and signed vertical velocity. Contacts give its source ID, time in seconds and incoming speed. The physics assumes a flat plane, no air resistance and independent spheres.

## Use from Node

```js
import { compilePlan, writeDataset } from 'buddy-lang/dataset'
import { createRenderer } from 'buddy-lang/trace'

const source = 'world "Studio"\nsphere "Ball" at 0 3 0 drop on'
const plan = { width: 128, frames: 12 }
const { records } = compilePlan(source, plan)
await writeDataset(source, 'my-data', plan)
const renderer = createRenderer()
try {
  const frame = renderer.capture(records[0].code, { width: 128, time: 0.5 })
  console.log(frame.objects[0].box, frame.objects[0].velocityY)
} finally {
  renderer.close()
}
```

`capture` returns PNG buffers named `rgb`, `ids` and `depth` plus frame metadata. Existing `render` calls still return one PNG. `writeDataset` takes an optional fourth argument with `soundtrack` source and a `voice(source)` function returning a Buddy stereo WAV. Without an adapter it can synthesize procedural sounds. Use the CLI for the bundled speech adapter.

The demonstration uses Buddy for the scene, the voice and the regression program. JavaScript organizes the exports, extracts the image feature and builds the viewer. The renderer runs on the CPU in C++ and FFmpeg encodes video. Speech relies on a pretrained model. Save the engine revision and dependencies with a dataset. Floating-point math and codec versions can change output bytes across machines.

## Does the model work outside the original camera setup?

Run a second study from the checkout with Node.js 22.13+ and a C++17 compiler. It needs no FFmpeg, voice files or network.

```sh
node examples/reality/transfer.mjs study
node examples/reality/estimate.mjs study study/data/wide-earth/rgb-0000.png study/data/wide-earth/rgb-0001.png
```

The first command renders 40 programs with two frames each. It saves the exact Buddy model programs, fitted weights, generated dataset and a per-scene report. The second command loads only the models and two color images. It prints estimates in m/s², with `null` for a missing detection. Supply unmodified RGB PNGs from Buddy's renderer, taken at release and half a second later.

The original method looks for red and measures how far the ball falls as a fraction of image height. Moving the camera back makes that fraction smaller. In the wider Earth scene it estimated 6.85 m/s².

The new method learns from the renderer's object masks. It sorts each pixel's three color channels by brightness and trains a small Buddy neural network to classify ball and background pixels. It samples 32 pixels from each class in each of 16 training frames. These 1,024 samples include repeated views of the release position. The training scene contains only the orange ball. Sorting the channels helps the classifier recognize other saturated colors.

At inference, JavaScript finds the largest connected region of at least 12 predicted ball pixels that does not touch a frame edge. We added this rule after the wider camera revealed a dark studio panel that the detector mistook for the ball. The apparent diameter comes from the area of that region, assuming a circular silhouette. Another Buddy model learns to estimate gravity from distance traveled in ball diameters. On the same wide shot it estimated 9.97 m/s². The true value was 9.81.

### Measurements

Each row below covers four gravity settings. Values are mean absolute error in m/s² for detected pairs. A dash means all four detections failed. These are measurements from one CPU run.

| Scene | Split | Original | New |
|---|---|---:|---:|
| Original studio | Validation | 0.031 | 0.046 |
| Wider frame | Validation | 3.335 | 0.125 |
| Sunset light | Validation | 0.051 | 0.106 |
| Blue ball | Validation | — | 0.127 |
| Matte ball | Validation | 0.114 | 0.064 |
| 38° camera pitch | Validation | 1.606 | 1.872 |
| Wide, sunset and blue | Validation | — | 0.172 |
| Green, cool light, new framing and 17° pitch | Final test | — | 0.239 |

The seven validation groups reuse the original four held-out accelerations during development. We reserved four other values (4.75, 7.25, 11.25 and 14.25) for the final green-ball test after choosing the tracking rule. The new model produced estimates on all four. Predicted ball regions overlapped the rendered masks by a mean intersection-over-union of 0.954 across the eight final images. Labels are used for training and scoring only.

All runs share the room, release height, ball diameter and elapsed time. The new approach loses precision in the original studio and under steep camera angles. A tilted camera shortens apparent vertical motion and the scale correction cannot fully account for perspective. Changing the physical diameter, clipping the ball, adding a second bright object or moving the camera during the fall can invalidate this example. This comparison used only simulation. See [First real drop](REAL-VIDEO.md) for a separate classroom recording and the failure of the original tracker.
