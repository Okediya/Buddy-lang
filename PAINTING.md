# Painting in Buddy Lang

A painting is a two-dimensional program. Buddy fills the panel, applies soft brush marks and generates the surface grain. The marks describe changes to the light at each point, so the darks, highlights and fine details can be adjusted in separate layers.

## Try it

With Node.js 22.13 or newer, run these commands from this source checkout. The checker and PNG renderer run with Node alone. The HTML builder needs the dependencies from `npm ci`.

```sh
node bin/buddy.js check examples/paintings/mona-lisa.buddy
node bin/buddy.js render examples/paintings/mona-lisa.buddy > portrait.png
node bin/buddy.js render examples/paintings/mona-lisa.buddy 1718 > large.png
npm ci
node bin/buddy.js build examples/paintings/mona-lisa.buddy > portrait.html
```

Open the generated HTML in a browser. Replay draws the marks in source order. The slider uses a logarithmic scale so you can see the first few marks. Select the painting to magnify it. Select **View code** to jump to a layer and **Save .buddy** to get the original program. **Save PNG** saves the current stage with the selected grain setting.

Use Buddy Lang 0.4.0 or later. [Try 2D art](https://getbuddyai.app/buddy-lang/#painting) or [open the full portrait](https://getbuddyai.app/buddy-lang/mona-lisa/). Large paintings exceed the 65,536-character limit in the browser playground and MCP interface. Use the checkout CLI for the full portrait.

With an npm installation, render the bundled examples from your project directory.

```sh
npm install buddy-lang@0.4.0
npx buddy render node_modules/buddy-lang/examples/paintings/sunset.buddy > sunset.png
npx buddy build node_modules/buddy-lang/examples/paintings/mona-lisa.buddy > portrait.html
```

## Paint a window of light

Save this as `light.buddy` and run `node bin/buddy.js render light.buddy > light.png`.

```buddy
painting "A window" size 320 400 ground #282219 grain 3 seed 11

layer "Evening" strength 1
dab 114 158 radii 220 124 turn 38 tint 128 79 26
dab 126 166 radii 120 75 turn 38 tint 90 80 43

layer "Shadow" strength 1
dab 134 220 radii 154 9 turn 69 tint -60 -36 -22
```

Try setting the last layer's strength to 0. The narrow shadow disappears. Set the grain to 0 for a smooth surface.

| Statement | Effect |
| --- | --- |
| `painting "Name" size W H ground #rrggbb grain G seed S` | Sets the original width, height, opaque base color and repeatable texture. Grain ranges from 0 to 32. Seed is an integer from 0 to 2147483647. |
| `layer "Name" strength K` | Starts a group. A strength of 0 hides the group, 1 keeps its original contrast, and 2 doubles it. |
| `dab X Y radii A B turn D tint R G B` | Places a soft elliptical brush at X, Y. The two radii measure the distance to its edge. D is clockwise rotation in degrees. Each signed tint channel ranges from −255 to 255. |

Use the indicated field order. The center of the top left pixel is (0, 0). X grows to the right and Y grows down. Marks may extend beyond the edge. The kernel is `max(0, 1 − u² − v²)³` where u and v are distances along the rotated axes divided by the radii. Buddy adds the tint times the kernel times layer strength to a floating-point RGB surface. After all marks, it adds seeded grain and clips to display range. Doubling the width resamples the analytic shapes. It cannot recover new details in the original artwork.

Local limits are 6,291,456 UTF-16 units, 100,000 statements, 256 layers, 4,096 pixels per edge, 12 million output pixels and a conservative work budget of 220 million bounding-box samples. Both coordinates must be in [−4096, 8192], radii in [0.5, 4096], and rotation in [−360, 360]. Lines are limited to 65,536 units and 150,000 lines per program. Inspect the structured schema with `node bin/buddy.js schema painting`.

## How the Mona Lisa program was made

The [Mona Lisa](examples/paintings/mona-lisa.buddy) study follows Leonardo da Vinci's portrait in the Louvre. The reference is the [public-domain C2RMF reproduction on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg). The study uses a cooler palette and a softened surface with separately generated grain.

An offline JavaScript tool [fits the strokes](scripts/painting/fit.mjs) to the reference. It starts with broad marks, tests different angles and radii, and solves for the tint that best reduces the remaining color error. It refines those choices and groups later passes by approximate portrait regions. The numeric suffix on a layer names its nominal brush radius. These groups can overlap. They are not independent 3D objects or exact anatomical masks.

The resulting program contains 67,468 marks in 27 layers. All of the painting instructions are in the Buddy source. The JavaScript renderer is shared across paintings and needs no photograph, network, texture file or trained model. Color, fine cracks and grain differ from the reference. The result is an approximation fitted to the scan.

To reproduce the authoring process, download the original 7,479 × 11,146 JPEG from the linked page as `scan.jpg`. This optional step uses ImageMagick 7. The reference is unnecessary for normal rendering.

```sh
magick scan.jpg -resize '859x1280!' -depth 8 rgb:reference.rgb
node scripts/painting/fit.mjs reference.rgb study.buddy
node bin/buddy.js check study.buddy
```

For the optional 12-second silent replay, pipe the progressive frames to FFmpeg. The single extra column accommodates even-width H.264 encoding.

```sh
node scripts/painting/replay.mjs examples/paintings/mona-lisa.buddy | ffmpeg -f rawvideo -pixel_format rgba -video_size 859x1280 -framerate 24 -i - -vf 'pad=860:1280:0:0,format=yuv420p' -c:v libx264 -crf 14 -preset fast -movflags +faststart -an replay.mp4
```
