# Buddy Lang world reference

This reference covers the `world` program type. See [apps](APPS.md) and [models](AI.md) for other programs. Each nonempty, non-comment line in a 3D .buddy file creates a node. The first node must be a world. Object order defines the Layers list. The renderer uses depth for occlusion.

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
| medium | air | Background lighting style. Choose air, water or space. Set forces separately |
| gravity | 9.81 | Downward strand acceleration, −40 to 40 |
| current | 0 0 0 | X, Y, Z strand acceleration and particle drift, each −20 to 20 |
| particles | 0 | Volume density from 0 to 1, up to 2,400 points |
| impulse | 0 | Radial tap force from 0 to 15, active during playback without a player |
| orbit | 0 | Camera rotation around the target, −360 to 360 degrees per second |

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
| shell, strands | See [living worlds](#living-worlds) | Local Y axis and strand socket ring |
| cloud, coin, spark | Use size for scale | Center |

Width and height range from 0.1 to 30. Depth ranges from 0.01 to 10. Tables use pipes between rows and commas between cells. The first row is a header. Supply up to 10 rows of equal length, at most six columns. Charts accept up to 20 nonnegative numbers normalized to their maximum. Data fields allow 320 characters each.

## Living worlds

This development build adds a procedural surface, connected parts, simulated strands and environmental controls. [Medusa](examples/medusa.buddy) uses the same commands as this shorter example. The scene and motion come from the source. The runtime generates the meshes from the profile and the simulated positions of the strands.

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

Use `finish` with box, sphere, ring, cylinder, shell and strands. The default is `standard`. Choose `metal` for a reflective surface, `pearl` for a shifting edge tint, `membrane` for fine veins and speckles, or `light` for a self-lit color. The shaders compute these details from surface coordinates, lights and viewing angle. Set `opacity` from 0 to 1 (default 1), `roughness` from 0 to 1 (default 0.48 for shells and strands, 0.68 for solids), and `glow` from 0 to 4 (default 0). Glow brightens the surface itself. Layered transparency and reflections are approximations. GLB captures the base materials and static meshes. Use HTML to keep the shaders, physics and animation.

### Direct WebGL 2 renderer

The standalone study calls `NativeStage`. Its import graph contains only Buddy source modules. The renderer owns its geometry buffers, pose evaluation, camera projection, lighting, GLSL shaders, transparency passes and draw calls. It runs in the browser with JavaScript and WebGL 2. The surrounding study uses Inter for interface text and Lucide for buttons. The scene has no image, audio, video, external model or texture input.

The direct path currently accepts `world` with `grid off shadows off`, plus `joint`, `shell` and `strands` objects without game actions. It rejects unsupported commands and reports what needs the full editor. The full editor uses Three.js for scene management, rendering and export. Both paths use the Buddy parser, procedural geometry, physics solver and surface effects. Lighting and transparency differ between them.

In a browser project using this development build, create a canvas with a CSS width and height. Pass the program text as `source` to the following function.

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

Files allow 65,536 JavaScript string units, 180 objects, 80 characters per label and 1,800 characters across quoted fields. The parser interprets data only. Use small scenes for interactive frame rates. Keep the source for future edits.

- **Buddy Lang** preserves editable source and behaviors.
- **HTML** includes a WebGL player, scene and fonts. All run locally.
- **GLB** carries visible static geometry and materials. It omits stage lighting, grid, editor overlays and actions.
- **PNG** captures the current canvas at its rendered resolution.
- **WebM** captures six seconds of the running canvas without sound, at a fixed 24 fps. Stop ends recording early.
