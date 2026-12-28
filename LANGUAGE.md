# Buddy Lang world reference · 0.2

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

## Common object properties

A scene uses a right-handed coordinate system. X points right, Y up, and Z toward the front before orbiting. A name in quotes follows the kind. Text and button require a label. Table and chart use a label as a heading.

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
| cloud, coin, spark | Use size for scale | Center |

Width and height range from 0.1 to 30. Depth ranges from 0.01 to 10. Tables use pipes between rows and commas between cells. The first row is a header. Supply up to 10 rows of equal length, at most six columns. Charts accept up to 20 nonnegative numbers normalized to their maximum. Data fields allow 320 characters each.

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
