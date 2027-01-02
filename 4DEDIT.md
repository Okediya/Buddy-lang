# Buddy 4D Edit (experimental)

4D Edit brings an isolated object's lifetime into a video editor. Import a browser-supported video (up to 60 seconds and 250 MB), pause on an object, and click its surface or draw a region. Buddy extracts the selected object from each sampled time, tracks it forward and backward, and estimates relative depth with the on-device Buddy3D neural worker. Swipe the horizontal ribbon of depth-projected cutouts or tap a timestamp. Compact objects surrounded by a consistent contrasting background can use fast connected-color tracking. Otherwise Buddy3D foreground segmentation uses the connected subject at the click, or the largest foreground component inside a drag crop. The tracker translates and scales that mask. Flexible bodies, transparent surfaces and touching subjects can produce imperfect masks. Select a moment, then chat to edit from that moment onward. Earlier times stay unchanged unless explicitly included in an edit.

The video never leaves the device. Foreground and depth models download from the same site; all pixel processing is local. The editor needs no provider, account, API key, or remote AI connection. It exports WebM at up to 30 fps with the original audio when available. Preview and export resolution is capped at 960 pixels on the longest edge. The editor estimates relative depth, not physically accurate 3D/4D reconstruction, and does not generate invisible surfaces. Motion and relative-depth perspective edits use an approximate temporal background plate and an isolated layer; camera motion, complex occlusion and objects with similar colors may cause artifacts. Uncertain positions are flagged and not edited.

## Specifically trained Buddy Lang model

The editing intent classifier uses Buddy Lang's native dense model trainer, not an external LLM. It has 1,022 trainable parameters, 264 labeled training examples, and a 59-example seeded holdout (58/59 correctly classified, 98.3%). An independent 52-command challenge produced 51 correct classifications (98.1%), one safe abstention, and no incorrect executed edit intents. These are small, task-specific tests, not evidence of general language understanding.

```
node scripts/train-video-intent.mjs
node --test tests/video-intent.test.js tests/video-edit.test.js
```

It classifies supported editing intentions including recolor, blur, pixelate, brighten, darken, isolate, outline, relative depth, move, scale, rotate, undo and reset. The validated Buddy Lang program parser binds the model's intent to explicit colors, durations, positions and amounts. Ambiguous or unsupported edits fail safely. Examples:

- "Make it blue" edits the selected moment and future.
- "Move it right 15%" moves the selected layer, with an approximate revealed background.
- "Make it twice as large" scales the layer.
- "Rotate it 30 degrees between 2 and 4 seconds" changes just that interval.
- "Reset" removes edits from the selected object.

## Buddy Lang source

Each scene is a checked, editable Buddy Lang program. Normalized coordinates are measured from the upper-left corner, time is in seconds, and depth is a relative layer value (0 far, 1 near). Keys interpolate and low-confidence intervals are not edited. A newer effect of the same type replaces that effect during the overlapping interval.

```buddy
videoedit "Orb study" duration 6
object "object-1" name "Orange orb"
key "object-1" at 0 box 0.1 0.4 0.12 0.2 depth 0.5 confidence 1
key "object-1" at 6 box 0.75 0.4 0.12 0.2 depth 0.5 confidence 0.9
effect "object-1" from 2 to 6 recolor amount 0.8 color "#2766d7"
transform "object-1" from 3 to 6 move offset 0.15 0 scale 1 rotation 0
```

Run `node bin/buddy.js check scene.buddy`, `node bin/buddy.js schema videoedit`, or import `buddy-lang/video-edit`, `buddy-lang/video-track` and `buddy-lang/video-intent` from the 4D-enabled source checkout. The simple user interface has no code editor or external agent connection.

## Develop and publish

```
node --test tests/video-edit.test.js tests/video-intent.test.js
python -m http.server 8765
node scripts/build-4dedit.mjs /path/to/buddy-website/4dedit
```

The build generates self-contained static HTML, CSS and JavaScript, including the sample video and trained classifier. Neural depth assets are served from the existing same-origin Buddy3D route. The existing Buddy web workspace, authentication and billing remain separate.
