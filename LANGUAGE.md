# Buddy Lang world reference

This reference covers the `world` program type. See [painting](PAINTING.md), [apps](APPS.md) and [models](AI.md) for other programs. Each nonempty, non-comment line in a 3D .buddy file creates a node. The first node must be a world. Object order defines the Layers list. The renderer uses depth for occlusion.

```text
world "Garden" background #e5ebfa grid on
// A name is optional on most objects.
tree "Pine" at -1 0 0 size 0.8
fox at 1 0 0 action player
coin at -2 1 1 motion spin action collect
```

## Syntax

```text
scene    = world-line object-line*
line     = kind [quoted-label] (property value)* [comment]
value    = number | number number number | color | word | quoted-string
comment  = // followed by text to the end of the line
```

Separate tokens with spaces. Use JSON double quotes and escaping for strings, six hex digits after # for colors, and on or off for switches. A property may appear once per line. Inline comments start at a separate token. Unknown words produce a line error and the editor retains the last valid rendering.

## World

| Property | Default | Meaning |
|---|---|---|
| label | required | First quoted string, also used for downloads |
| background | #e6ebf6 | Stage tint |
| grid, shadows | on | Floor guides and light shadows |
| sun | studio | studio, sunset or cool |
| light | 1.2 | Key light intensity, 0 to 3 |
| view | perspective | perspective or ortho |
| fov | 32 | Vertical field of view in degrees, 10 to 90. Changes lens perspective while preserving the target framing |
| angle, pitch | 26, 26 | Camera azimuth and elevation in degrees, −180 to 180 and −80 to 89 |
| focus | 1.35 | Camera target Y, −40 to 40 |
| frame | 10.8 | Height of the view at the target, 2 to 60 |
| aspect | 1.2 | Minimum view width as a multiple of frame, 0.5 to 3. Narrow screens reduce this by 15% |
| medium | air | Background lighting style. Choose air, water, space or gallery. Set forces separately |
| gravity | 9.81 | Acceleration for strands, liquid waves and falling spheres, −40 to 40. Use positive values with `drop on`. |
| current | 0 0 0 | X, Y, Z strand acceleration and particle drift, each −20 to 20 |
| particles | 0 | Volume density from 0 to 1, up to 2,400 points |
| impulse | 0 | Tap force for strands and liquids from 0 to 15, active during playback without a player |
| orbit | 0 | Camera rotation around the target, −360 to 360 degrees per second |
| sunDirection | −1 1.5 0.5 | Offline direction from the scene to the sun, nonzero XYZ vector with components between −10 and 10 |
| sunRadius | 0.27 | Offline angular radius of the sun in degrees, 0 to 15. A larger disc softens shadows |
| aperture | 0 | Offline lens radius in scene units, 0 to 1. A pinhole uses 0. Orthographic views ignore it |
| caustics | on | Trace sunlight through glass onto diffuse surfaces in offline renders |
| denoise | on | Filter noise using sample variance and surface normals in offline renders with more than one sample per pixel |

## Common object properties

A scene uses a right-handed coordinate system. X points right, Y up, and Z toward the front before orbiting. A name in quotes follows the kind. Text, joint and button require a label. Table and chart use a label as a heading.

| Property | Default | Meaning |
|---|---|---|
| at | 0 0 0 | X, Y and Z in scene units, each from −100 to 100 |
| turn | 0 0 0 | X, Y and Z rotations in degrees, YXZ Euler order, each from −360 to 360 |
| size | 1 | Uniform scale from 0.05 to 20 |
| color | varies | Base material tint |
| hidden | off | Start invisible |
| motion | none | none, float, spin, bounce, pulse or sway |
| action | none | none, toggle, count, player or collect |
| group | unset | Quoted visibility group, at most 36 characters |
| parent | unset | Name of a previously declared joint |
| target | unset | Group flipped by a toggle action |

## Geometry and controls

| Kind | Additional properties | Origin |
|---|---|---|
| text | depth 0.26 and font round (Fredoka) or sans (Inter) | Center, cap height approximately one |
| box | width 1, height 1, depth 1 | Center |
| sphere, ring, cylinder | Use size for scale | Center |
| panel | width 4, height 2.5, depth 0.2 | Center |
| button | Defaults to action count | Center |
| table | width 5 and rows "Name,Score\|Ana,4" | Center |
| chart | width 5 and values "20,40,60" | Center |
| island | Includes grass, stones and soil | Center at the grass surface |
| tree, fox, rock, bush, mushroom, flower | Local units measured from ground | Base |
| joint | Named pivot for child objects | Local origin |
| loft, tube, lathe | See [curved panels](#curved-panels-and-turned-parts) | Local control points |
| shell, strands | See [living worlds](#living-worlds) | Local Y axis and strand socket ring |
| liquid | See [waves in a round container](#liquid-in-a-round-container) | Center of the bottom face, positive local Y up |
| cloud, coin, spark | Use size for scale | Center |

Width and height range from 0.1 to 30. Depth ranges from 0.01 to 10. Tables use pipes between rows and commas between cells. The first row is a header. Supply up to 10 rows of equal length, at most six columns. Charts accept up to 20 nonnegative numbers normalized to their maximum. Data fields allow 320 characters each.

## Falling spheres

In the full editor and offline renderer, release a sphere from rest with `drop on`.

```buddy
world "Drop" gravity 9.81 grid off
sphere "Ball" size 1 at 0 3 0 drop on restitution 0.72
box "Floor" width 8 height 0.2 depth 8 at 0 -0.1 0
```

The sphere's diameter is `size`. Its center starts at least one radius above the horizontal plane at Y = 0. The plane is implicit. The box makes it visible. Each impact reverses the vertical velocity and multiplies its magnitude by `restitution` (0–0.95, default 0.72). Zero stops the ball on contact. Bounces lower than 0.001 world units settle. Gravity uses world units per second squared. The height at any time is independent of playback speed and frame rate.

`drop` defaults to `off`. Use a root sphere with no track, player controls or other motion. A dropped sphere ignores other objects, air resistance and friction. The direct WebGL 2 subset does not include spheres. See [First bounce](DATASET.md) for frame labels and contact times.

## Living worlds

Version 0.4 adds a procedural surface, connected parts, simulated strands and environmental controls. [Medusa](examples/medusa.buddy) uses the same commands as this shorter example. The scene and motion come from the source. The runtime generates the meshes from the profile and the simulated positions of the strands.

```text
world "Drifter" medium water grid off shadows off background #011120 frame 6 focus 0 gravity 3 current 1 0 0 particles 0.5 impulse 5 orbit 15
joint "Bell" at 0 1 0 motion float
shell "Body" parent "Bell" profile "0,1|0.4,0.9|0.8,0.6|1,0" flute 0.08 lobes 12 pulse 0.25 rate 0.5 finish membrane opacity 0.68
strands "Tails" parent "Bell" radius 1 count 16 length 3 thickness 0.02 pulse 0.25 rate 0.5 drag 3 flutter 1.2 finish pearl
```

Select **Preview** and click near a tail. Reverse the first component of `current` and watch how the ends trail the moving sockets. Change the body profile to `"0,1|0.2,1.3|0.4,0"` to flatten the bell. The first radius still matches the tail sockets.

### Connected parts

A `joint` is a named pivot. Give each joint a unique label and declare it before using its name as a `parent`. Child positions, rotations and scales are relative to the joint. Move the whole assembly with a motion or [track](#keyframe-tracks) on the joint. Children can have their own tracks. Joints can nest eight deep. Players and collectibles must stay at the world root, outside joint hierarchies.

### Shells and strands

A `shell` turns a smooth profile around its local Y axis. Each pair is a height and a radius. Use 2–20 pairs with strictly increasing heights from −20 to 20 and radii from 0 to 20, with at least one positive radius. Use zero at an end to close it. Profiles allow 320 characters. A world can have 24 shells.

A `strands` node pins a ring of flexible strands to the local XZ plane. Each strand has 30 links. The solver steps at 60 Hz in world space, so the ends keep moving as a joint changes direction. It applies gravity, current, flutter, drag and temporary impulses, then restores link lengths. A backward time jump or a gap over a second resets the chains. The simulation has no collision or fluid solver. A world can have 192 individual strands in total.

| Kind | Property | Default | Meaning |
|---|---|---|---|
| Both | pulse | 0 | Maximum radial contraction from 0 to 0.8. Shells stretch upward and strand sockets pull inward |
| Both | rate, phase | 0.5, 0 | Frequency from 0 to 8 cycles per second and offset from −360 to 360 degrees. Phase also rotates the socket ring |
| shell | profile | `"0,0.85\|0.45,0.69\|0.68,0.43\|0.8,0"` | Height and radius pairs |
| shell | lobes, flute | 8, 0 | 1–40 lobes with 0–0.7 relief |
| shell | twist | 0 | Rotation of the lobes from bottom to top, −720 to 720 degrees |
| strands | count, radius | 8, 0.75 | 1–64 strands per bundle. Ring radius from 0 to 15 |
| strands | length, variation | 2, 0 | Maximum length 0.1–24 and deterministic shortening from 0 to 0.8 |
| strands | thickness, taper | 0.026, 0.76 | Root tube radius 0.002–2 and fractional narrowing from 0 to 1 |
| strands | drag, flutter | 2, 0 | Velocity damping and oscillating acceleration, each 0–20 |
| strands | frill | 0 | Ruffling from 0 to 1 |

To keep the rim and roots together, match the first shell radius to the socket radius and give both objects the same pulse, rate and phase. `motion pulse` uniformly scales an entire object. The numeric `pulse` property deforms the generated mesh.

### Materials

Use `finish` with box, sphere, ring, cylinder, shell, strands, liquid, loft, tube and lathe. The default is `standard` except on `liquid`, which uses `glass`. Choose `metal` for a reflective surface, `pearl` for a shifting edge tint, `membrane` for fine veins and speckles, or `light` for a self-lit color. The shaders compute these details from surface coordinates, lights and viewing angle. Set `opacity` from 0 to 1 (default 0.58 for liquid and 1 otherwise), `roughness` from 0 to 1 (default 0 for liquid, 0.48 for shells, strands and patches, 0.68 for solids), and `glow` from 0 to 4 (default 0). Glow brightens the surface itself. Layered transparency and reflections are approximations. GLB captures the base materials and static meshes. Use HTML to keep the shaders, physics and animation.

### Curved panels and turned parts

[ROVE GT](examples/rove-gt.buddy) uses these shapes for its bodywork, glazing, trim, wheels and lamps. To try one panel and a pair of turning parts, paste this example into the ROVE GT code editor and select **Run**.

```text
world "Axle" medium gallery background #545c68 grid off shadows off frame 3 focus 0.7 angle 46 pitch 12
loft "Fairing" mirror on points "0,1,0.9 0.5,0.95,0.9 0.78,0.9,0.9|0,1.3,0 0.64,1.22,0 0.85,1.14,0|0,1,-0.9 0.5,0.92,-0.9 0.78,0.9,-0.9" steps 10 finish lacquer color #fe4509
joint "Axle" at 0 0.42 0 track "0,0,0,0,0,0,0,1|4,0,0,0,360,0,0,1" repeat loop
lathe parent "Axle" mirror on points "0.63,0.28 0.63,0.39 0.66,0.42 0.84,0.42 0.87,0.39 0.87,0.28 0.63,0.28" finish rubber color #222327
tube parent "Axle" mirror on points "0.85,0,0 0.87,0.17,0.03 0.85,0.31,0.04" radius 0.02 copies 7 radial on finish alloy color #cee2ee
```

The `points` property is a quoted list. Separate points with spaces and coordinates with commas. Coordinates are local to the object and range from −100 to 100. A point string can use up to 12,288 characters.

| Command | Input | Result |
|---|---|---|
| `loft` | 2–36 rows separated by a vertical bar. Each row has the same number of `x,y,z` points, from 2 to 64 | A panel passing through all stations. The first point in a row connects to the first point of the next row |
| `tube` | 2–64 `x,y,z` points and a `radius` from 0 to 15, default 0.02 | A round tube following a path. Ends are open |
| `lathe` | 2–64 `x,radius` pairs. Radii are nonnegative | A section revolved around local X. Return to the first pair to close the section, or use radius zero for the axle center |

Each shape accepts these options.

- `smooth on` interpolates a cubic curve. Use `smooth off` for straight segments. Lofts and tubes default to on, lathes to off.
- `steps` controls subdivisions per segment in each interpolated direction, from 1 to 16. Default 4 for lofts and tubes, 1 for lathes.
- `sides` controls subdivisions around a tube or lathe, from 3 to 192. Default 10 for tubes and 80 for lathes.
- `copies` repeats the object 1–144 times. `radial on` distributes copies around the local X axis. `step x y z` translates each successive copy after rotation. Components range from −10 to 10 and default to zero.
- `mirror on` adds the opposite half across the local YZ plane, reversing triangle winding. Mirroring and radial copies default to off. Apply a joint to position the whole assembly.
- Each shape may generate up to 65,535 vertices including all copies. A world may use 800,000 vertices across these shapes. Lower `steps`, `sides` or `copies` if a scene exceeds this budget.

In the direct renderer, `medium gallery` places the ground at Y = 0. The renderer computes a soft contact shadow and a blurred planar reflection from the geometry. Set `grid off shadows off` to disable the editor's separate helpers. The gallery supports `finish lacquer`, `glass`, `rubber`, `alloy` and `carbon`. The studio environment is procedural. Glass is a tinted reflective surface with no optical refraction. The full editor uses the same meshes with simpler base materials.

### Liquid in a round container

```text
world "Waves" medium gallery grid off shadows off focus 0.6 frame 3.6 gravity 9.81 impulse 7
liquid "Water" radius 1.4 height 0.9 slosh 0.22 heading 20 ripple 0.12 damping 0.4
```

`liquid` creates a closed cylindrical volume with its bottom center at the local origin. The surface moves along local Y. Use a separate lathe for the vessel. In offline renders, declare the glass wall first and overlap its inside face slightly with the liquid. See [the moving glass](examples/slosh.buddy) and [the interactive basin](examples/ripple.buddy).

| Property | Default | Meaning |
|---|---|---|
| radius | 1 | Wall radius, 0.01–15 |
| height | 1 | Mean depth, 0.1–30 |
| sides | 96 | Angular segments, integer 12–192. Each surface has 36 radial rings |
| slosh | 0.2 | Initial sideways amplitude, 0–0.4 |
| heading | 0 | Initial high side in degrees, from +X toward +Z, −360 to 360 |
| ripple | 0.04 | Initial circular disturbance, 0–0.2 |
| damping | 0.6 | Decay rate per second, 0–8. Higher modes decay faster. Zero keeps waves moving |
| meniscus | 0.025 | Static rise at the wall, 0–0.1 |

Amplitudes and meniscus use fractions of the smaller of radius and depth. A world accepts up to 12 liquids. The surface defaults to `finish glass color #dbfaff ior 1.333 roughness 0 opacity 0.58`. Opacity controls the browser preview. A positive opacity uses dielectric transmission offline.

The solver evaluates four standing wave modes in a fixed, cylindrical tank. It uses the finite-depth dispersion relation `ω² = g k tanh(k h)` with the radius and depth converted to world units. Gravity is clamped at zero for the waves. The sideways mode and three circular modes use Bessel functions with zero radial derivative at the wall. The renderer subtracts the area-weighted mean height change every frame so the triangulated volume remains constant. Identical times give identical undisturbed geometry without replaying previous frames.

A positive world `impulse` lets a tap excite a directional swing and centered ripples. Only the last eight taps contribute. Rewinding clears them. Interactive taps are transient and are not recorded in the source. For reproducible motion, set the initial amplitudes in the file.

The direct WebGL player approximates refraction using the opaque part of the scene on screen. The editor uses a transmissive material. The CPU renderer traces rays through the actual mesh. Expect differences at silhouettes and around other transparent objects. This linear, small-wave approximation assumes a fixed wall. It does not model fluid pouring, breaking waves, splashes, surface tension forces, arbitrary vessel shapes or collisions with a moving straw. Rotating the object rotates its local up direction. Leave room above the mean surface.

### Reproduce the animation

From a development checkout with a C++17 compiler and FFmpeg, these commands render 48 distinct frames at 20 fps, then encode them as a silent MP4. Use a new directory for each take.

```sh
npm run trace:frames -- examples/slosh.buddy frames 48 20 432 8
ffmpeg -n -framerate 20 -i frames/%04d.png -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart slosh.mp4
```

The four numbers are frame count, frames per second, pixel width and samples per pixel. Frame zero is at time zero. For a single frame, try `node bin/buddy.js render examples/slosh.buddy 432 8 0.6 > wave.png`.

## Direct WebGL 2 renderer

The standalone study calls `NativeStage`. Its import graph contains only Buddy source modules. The renderer owns its geometry buffers, pose evaluation, camera projection, lighting, GLSL shaders, transparency passes and draw calls. It runs in the browser with JavaScript and WebGL 2. The surrounding study uses Inter for interface text and Lucide for buttons. The scene has no image, audio, video, external model or texture input.

The direct path currently accepts `world` with `grid off shadows off`, plus `joint`, `shell`, `strands`, `liquid`, `loft`, `tube` and `lathe` objects without game actions. It rejects unsupported commands and reports what needs the full editor. The full editor uses Three.js for scene management, rendering and export. Both paths use the Buddy parser, procedural geometry, physics solver and surface effects. Lighting and transparency differ between them.

In a browser project using Buddy Lang 0.4, create a canvas with a CSS width and height. Pass the program text as `source` to the following function.

```js
import { NativeStage } from 'buddy-lang/native'

export function play(canvas, source) {
  const stage = new NativeStage(canvas)
  stage.load(source)
  const start = performance.now()
  let frame
  function draw(now) {
    stage.tick(Math.max(0, now - start) / 1000)
    stage.render()
    frame = requestAnimationFrame(draw)
  }
  draw(start)
  return () => {
    cancelAnimationFrame(frame)
    stage.destroy()
  }
}
```

The clock is elapsed time in seconds. Set `stage.wire = true` to inspect triangles, set `stage.world.current` to a three-number array to change the force, or call `stage.tap(x, y)` to apply the world's impulse at normalized screen coordinates. The visible center is `(0, 0)`, left is −1 and top is 1. Update the source to persist a runtime change.

## Interaction

Preview and the standalone player run behaviors. Count increments on click. Toggle flips a local switch and reverses visibility in its target group. Hidden and visible objects can share a group to swap between two views. A player moves on the XZ plane. Its movement is bounded by the first visible island when present. Collectibles trigger by horizontal proximity or by click when no player exists. Preview resets interaction state on exit.

## Keyframe tracks

```text
world "Loop" focus 0
box track "0,-2,0,0,0,0,0,1|1,0,1,0,0,90,0,1.5|2,2,0,0,0,180,0,1" ease smooth repeat pingpong
```

Use `time,x,y,z,rx,ry,rz,scale` rows separated by pipes. Time is in seconds. The first time is zero. Supply 2–32 strictly increasing times up to 600 seconds. Position and rotation are offsets from the base transform. Rotation is in degrees and scale multiplies size. The limits are ±100 for offsets, ±3600° for rotation, and 0.05–20 for scale. A track string can contain 1,200 characters within the scene text budget.

Use `ease linear` (default), `smooth` or `step`. Use `repeat once` (default), `loop` or `pingpong`. Each object can have its own timing. Preview, HTML playback and WebM recording use the same clock. Static exports use the scene pose. A player or a built-in motion cannot also have a track. See [the timeline example](examples/timeline.buddy).

## Limits and exports

Files allow 65,536 JavaScript string units outside sculpt bands and pigments, 180 objects, 80 characters per label and 1,800 characters across quoted fields except `band`, `pigment` and `points`, which have their own length and vertex limits. The parser interprets data only. Use small scenes for interactive frame rates. Keep the source for future edits.

- **Buddy Lang** preserves editable source and behaviors.
- **HTML** includes a WebGL player, scene and fonts. All run locally.
- **GLB** carries visible static geometry and materials. It omits stage lighting, grid, editor overlays and actions.
- **PNG** captures the current canvas at its rendered resolution.
- **WebM** captures six seconds of the running canvas without sound, at a fixed 24 fps. Stop ends recording early.


## Offline CPU rendering

The development checkout includes a Node-only still renderer. Install Node.js 22.13+ and a C++17 compiler named `c++` on the system path. Tested with GCC on Linux. No third-party renderer, image assets, package installation or GPU are required for this command.

```sh
node bin/buddy.js check examples/water.buddy
node bin/buddy.js render examples/water.buddy 480 12 > draft.png
node bin/buddy.js render examples/water.buddy 1080 40 0 > study.png
```

`buddy render FILE [width] [samples] [seconds]` writes a binary PNG to standard output. Use a fresh destination file. Errors are JSON on standard error. The default is 720 pixels wide, 12 paths per pixel, at time 0. Height is the width divided by the world's `aspect`, rounded to the nearest pixel. The host chooses the work budget. Width is 16–4096, height at most 4096, samples 1–512, total camera samples at most 536870912, time 0–600 seconds. Large scenes can take minutes. The native worker has a 30-minute timeout per frame. It needs a writable temporary directory that permits execution.

### First experiment

```text
world "Lens" frame 3 aspect 1.5 focus 0.9 angle 0 pitch 14 grid off sunDirection -1 1 -0.5
sphere at 0 0.9 0 size 1.8 finish glass color #ffffff ior 1.52 roughness 0
box at 0 -0.1 0 width 12 height 0.2 depth 10 color #c0b29e grain 0.4
box at 0.35 1 -1.7 width 0.2 height 2 color #ca321a
```

Move the red bar or change `ior` to 1. Compare the visible bend in the bar. In [water.buddy](examples/water.buddy), set `hidden on` on the Water lathe and Drops joint to empty the glass. The Copper straw is one straight tube modeled with a hollow lathe. Its apparent displacement comes from the ray paths. Switch `caustics off` to remove the focused sunlight in the shadow. To try a different camera position at one second, add `orbit 5` to the header and supply 1 as the final argument.

### Surfaces and light

- Use `box`, `sphere`, `liquid`, `lathe`, `loft`, `tube` and `joint`. The renderer uses sharp box edges, analytic spheres and the same tessellated patches and motion transforms as the WebGL player. Hidden parents hide their descendants. Unsupported visible kinds fail with `E_RENDER_KIND`. Tracks, motion presets and camera orbit are sampled at the specified time.
- For a clear solid use `finish glass color #ffffff roughness 0`. Set `ior` from 1 to 3. It defaults to 1.52. Air is approximately 1, water 1.333 and common glass about 1.5. Each color channel specifies transmission over **one world unit** after converting sRGB to linear light. Longer paths absorb more light. Low nonzero roughness perturbs the surface normal. Glass uses volume transmission and ignores partial alpha. Zero opacity hides any shape.
- Model glass as closed volumes, with the camera outside. Each boundary crossing changes which volume the ray occupies. At overlaps, earlier objects have priority. Let the liquid extend slightly inside the wall of the glass and declare the glass first. Avoid coincident faces. Use separate nodes for overlapping solids. Open surfaces can give incorrect refraction.
- `finish metal` and `alloy` give tinted reflections. `lacquer` adds a reflective coat. Other opaque finishes use diffuse shading. `grain` from 0 to 1 adds procedural variation in world space to opaque surfaces. The default is 0. `finish light` and `glow` produce emission. Use geometry for a floor, reflectors or light blockers.
- `sun` sets the key light tint. `light` sets its strength and `background` lights the surrounding sky. Occlusion and shadows are intrinsic. Browser guides, the `shadows` switch, gallery stage, particles, medium presets, controls and game actions do not affect the offline image. The browser keeps its interactive preview shaders. The liquid preview also uses `ior`. Other optical controls apply to offline renders only.

### Rendering several frames

The optional `buddy-lang/trace` entry point exposes synchronous `render(source, options)` and `createRenderer()`. The first returns PNG bytes directly. The second provides a reusable renderer with a synchronous `render` method. It compiles the bundled C++ worker once in a private temporary directory and reuses the binary until closed. It sends only numeric scene data to the worker. The agent checker, MCP and browser do not start a compiler.

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { createRenderer } from 'buddy-lang/trace'

const source = readFileSync('examples/water.buddy', 'utf8').replace('angle -3', 'angle -3 orbit 5')
const renderer = createRenderer()
try {
  for (const time of [0, 0.5, 1]) {
    const png = renderer.render(source, { width: 360, samples: 8, time })
    writeFileSync('frame-' + time + '.png', png)
  }
} finally {
  renderer.close()
}
```

### Current limits

The renderer samples up to 20 surface interactions and four diffuse hits. It uses Fresnel probabilities, Snell refraction, exponential absorption and a finite photon map for sunlight concentrated by glass. The roughness model, photon density, highlight clamp and noise filter are approximations. Fine features can blur or show noise. Transparent shadows from the sky or emissive objects can be noisy. The original water study keeps the surface fixed. The slosh study uses a moving free surface. Volumetric fluid flow, spectral dispersion, temporal filtering and GPU path tracing remain future work. This example tests the optics of a coded scene. Photographic accuracy would require a measured reference and comparison.

Run `npm run test:trace` for the C++ optics checks and native PNG tests, including the ROVE GT geometry. Run `npm test` for syntax, validation and transform checks.


## Colored solids

A `sculpt` object contains geometry and vertex colors in the program itself. Each following `band` specifies one row from left to right, starting at the top of the object. Try the following small solid in the direct player.

```buddy
world "Tile" grid off shadows off focus 0 frame 4 angle 25 orbit 45
sculpt "Tile" width 2 height 2 depth 1
band "300,-200,#fe8033,#4934bc 400,-200,#ffc241,#724fee"
band "400,-200,#ef4451,#1234ab 300,-200,#ce3549,#5347cc"
```

Each space-separated cell holds front Z, rear Z, front sRGB and rear sRGB. Use integer coordinates from −1000 through 1000 in thousandths of the object's depth. Front must exceed rear. The first cell above spans Z = −0.2 through 0.3. A dash leaves a hole. Without any bands, the default sculpt is a single solid cell. Explicit bands must include an occupied cell. All rows have equal length, up to 384 cells per row and 384 rows per object. A world has a combined budget of 147,456 cells and 12,582,912 UTF-16 code units including bands and pigments. The JSON node stores rows joined by `|` in `bands`. Normal motion, parent, transform and keyframe controls apply to the complete object.

### Surface color detail

After the bands you can supply independent rows of high-resolution color. This example paints red and green across the front and blue across the back.

```buddy
world "Proof" grid off shadows off
sculpt "Tile"
band "500,-500,#ff0000,#00ff00"
pigment front "/wAAAP8A"
pigment rear "AAD/"
```

Each `pigment front` or `pigment rear` line holds one row of unsigned 8-bit sRGB triples in standard Base64. Every four characters represent one RGB sample. Rows run from top to bottom. Columns follow the sculpt's X axis from left to right in the front view. Reverse the columns of a photograph taken from behind to place it in these coordinates. Each side has equal-length rows, up to 1,440 columns and 1,440 rows. The world budget across all sides is 2,097,152 samples. In JSON use `frontRGB` and `rearRGB`, each with rows joined by `|`.

The color field spans the sculpt's width and height. It follows the triangles during animation. Captured colors include lighting, so the native player preserves them at the default light level. Sides without a field and connecting walls use the band colors. A pigment row requires at least one explicit band. Rows contain only color data, with no file references or executable expressions.

Use [Buddy3D](https://getbuddyai.app/buddy3d/) to generate a sculpt from photos, reopen a large .buddy file or inspect the wireframe. The direct WebGL player and editor support sculpt geometry. For movies, use `npm run capture -- scene.buddy turn.mp4 8 --native`. The C++ still renderer does not yet implement this object.
