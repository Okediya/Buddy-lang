# Buddy3D

[Make a 3D photo](https://getbuddyai.app/buddy3d/) · [Try a portrait](https://getbuddyai.app/buddy3d/#portrait) · [Turn a 360° car](https://getbuddyai.app/buddy3d/#rove-gt)

Buddy3D is an experimental, open picture format. A `.buddy3d` file holds a Buddy Lang program and its picture data. You can reopen it on a different computer or phone.

## Make a 360° animation asset

Open [Buddy3D](https://getbuddyai.app/buddy3d/) and choose a JPG, PNG or WebP. The first 360° conversion fetches about 43 MB of runtime and model files. The photo is processed on your device. A single well-lit subject against a plain background works best. A transparent background lets you provide the silhouette directly.

**Start at the original camera angle.** The first view shows the actual mesh. Tap **Original** to compare it with the uploaded photo. Tap **3D** to return, drag to turn, or select **Auto** to spin. The grid button shows the triangles.

- **3D relief** retains the composition and lifts parts of the scene toward you according to their estimated depth. Start with [Mona Lisa](https://getbuddyai.app/buddy3d/#portrait) or [Moraine Lake](https://getbuddyai.app/buddy3d/#lake). The best view is near the original angle. The back is plain unless you add a rear photo.
- **360° asset** isolates an object and adds volume behind its visible surface. Try the [apple](https://getbuddyai.app/buddy3d/#apple). **Add rear photo** fits a view taken from behind at a similar height. Without it, the converter estimates the back from the outline and colors near the sides.
- **Depth photo** packages the original file and an estimated depth map for a limited range of motion. The steps below explain how to recover the original.

Buddy3D starts in full frame when the detected subject touches the image border, fills nearly the entire image or occupies a small fraction of it. Select **Isolate subject** or **Use full frame** to change that choice for opaque photos. A transparent background directly defines the silhouette.

The two mesh modes generate a [Buddy Lang sculpt](LANGUAGE.md#colored-solids). Depth Anything V2 Small estimates relative depth and U²-Net estimates the subject outline. The geometry grid has up to 352 cells on its longest edge. A separate color field samples the visible surface at up to 1,440 pixels on its longest edge, or 1,024 per view with a rear photo. The renderer keeps photographed lighting on these surfaces. The zoom control changes the view without resampling the stored data.

A single photo cannot determine hidden surfaces. There is one depth interval per occupied cell. Expect stretching near the sides, especially for glass, hair, intersecting objects and complex poses. An extra rear view supplies real colors and relative depth aligned by row to the front outline. It cannot verify the shape between the two views.

- **Download .buddy3d** saves a self-contained world for the phone viewer. Mesh files include detailed RGB samples of the subject or full frame. Anyone with the file can recover visible photo content and the name. The original file and its metadata are excluded from the mesh.
- **Save .buddy code** downloads the editable geometry. Change `orbit`, scale the sculpt or add a motion track. Open the file in Buddy3D or the editor from this checkout.
- **Export animated GLB** writes a standalone indexed mesh with normals, vertex colors, UV coordinates and a removable eight-second turntable. Each captured surface becomes an embedded lossless PNG material using `KHR_materials_unlit`. Band-only sculpts still use vertex colors alone. In Blender, use File → Import → glTF 2.0, switch to Material Preview and press Play. This is a rigid prop. Character joints and deformation rigs need separate work.

[Explore the apple](https://getbuddyai.app/buddy3d/#apple) · [Code](buddy3d/examples/apple.buddy) · [Animated GLB](https://getbuddyai.app/buddy3d/apple.glb) · [Attribution](buddy3d/credits.txt)

```sh
node bin/buddy.js check buddy3d/examples/apple.buddy
node bin/buddy.js glb buddy3d/examples/apple.buddy > apple.glb
npm run capture -- buddy3d/examples/apple.buddy apple.mp4 8 --native
```

The GLB command accepts a world containing one sculpt and exports its local geometry with a new rotation track. Use the native capture command to render Buddy scene animation and lighting. It needs FFmpeg, Chromium and the development dependencies.

## Create and share a depth photo

1. Choose a still JPG, PNG or WebP in the [viewer](https://getbuddyai.app/buddy3d/). Photos are limited to 16 MiB, 50 megapixels and 12,288 pixels per side.
2. Select **Depth photo** after conversion. The depth model and runtime account for about 38 MB of the initial download. A worker on your device estimates depth. It sees a small copy of the pixels. There is no upload endpoint or account requirement.
3. Drag, select Auto, or select Tilt and allow motion access on a phone. Arrow keys move the view. Home resets it. Compare with Original or adjust Depth strength.
4. Select **Download .buddy3d**. Send the file and the viewer address to the recipient. **The original file travels with your depth map, including any location metadata.** Remove sensitive metadata before creating a picture you will share.
5. On a phone, visit [getbuddyai.app/buddy3d/](https://getbuddyai.app/buddy3d/), tap **Open .buddy3d or .buddy** and select the file in Files or Downloads. No model is required to reopen it. Use **Save original** to recover the original bytes.

The viewer tries WebGL 2 first. If it cannot start, the drawing buffer stays black, or graphics access is lost, Buddy3D switches to a software renderer. You can also [open compatibility mode directly](https://getbuddyai.app/buddy3d/?compat=1) or select **Compatibility mode** in the footer. It uses Canvas 2D with simplified lighting and a smaller preview. Rotation, depth movement and full-resolution exports remain available. Converting new photos requires WebAssembly SIMD. Tilt requires a motion sensor, a secure site and permission. A regular photo gallery or social feed needs a compatible viewer for this file type. Copying the viewer link alone does not share your photo.

Depth is estimated from one viewpoint. The renderer projects the original colors onto a grid and moves a virtual camera. This produces parallax with no generated background. Thin objects, reflections and edges may stretch, and hidden sides are unknown. Original mode uses the original browser image. The animated texture is limited to 3,072 pixels on its long edge to save GPU memory.

## Write a photo program

Use Node.js 22.13 or newer. The npm package includes the photo parser, picture tools, mesh and GLB APIs, and a sample apple sculpt.

```sh
npm install buddy-lang@0.6.0
npx buddy check node_modules/buddy-lang/examples/photos/lake.buddy
npx buddy glb node_modules/buddy-lang/buddy3d/examples/apple.buddy > apple.glb
npx buddy picture node_modules/buddy-lang/examples/rove-gt.buddy > car.buddy3d
npx buddy extract car.buddy3d > car.buddy
```

The remaining examples use paths from the source checkout. In a project with the npm package, import the picture APIs from `buddy-lang/picture` and the photo parser from `buddy-lang/photo`.

```buddy
photo "Moraine Lake" depth 0.65 focus 0.5
```

The entire program is a single declaration. Give it a quoted name of up to 96 printable characters. Both settings are optional numbers from 0 to 1. The example shows the defaults. A depth of 0 leaves the image still. Focus chooses the plane that stays in place, from 0 for distant scenery to 1 for the nearest surface. The file supplies the original image and an 8-bit grid of relative inverse depths. Photo source has no file paths, network references or executable code.

```sh
node bin/buddy.js schema photo
node bin/buddy.js check examples/photos/lake.buddy
node bin/buddy.js extract lake.buddy3d > lake.buddy
```

You can also supply your own depth samples. Run this from the repository root with Node in module mode.

```js
import { readFile, writeFile } from 'node:fs/promises'
import { packPhoto, readPicture } from './src/picture.js'

const source = await readFile('examples/photos/lake.buddy', 'utf8')
const image = await readFile('buddy3d/examples/lake.jpg')
const grid = await readFile('buddy3d/examples/lake.depth')
const photo = packPhoto(source, image, {
  width: grid.readUInt16LE(0),
  height: grid.readUInt16LE(2),
  map: grid.subarray(4),
})
await writeFile('lake.buddy3d', photo)
const picture = readPicture(photo)
await writeFile('original.jpg', picture.image)
```

## Package a world

For an object you can inspect from every angle, provide real 3D geometry. Both browser rendering paths share Buddy Lang geometry and camera controls. Use `grid off shadows off` with its supported objects, including lofts, tubes, lathes, shells, strands and liquids. See [ROVE GT](examples/rove-gt.buddy). The full editor supports additional object types. The format stores the source and initial camera. It does not record viewer gestures.

```sh
node bin/buddy.js picture examples/rove-gt.buddy buddy3d/examples/rove-gt.png > ROVE-GT.buddy3d
node bin/buddy.js extract ROVE-GT.buddy3d > restored.buddy
```

The poster is optional. Use `packPicture(source, {poster, angle, pitch, zoom})` in JavaScript. Angles default to the world values and zoom defaults to 1. When sharing to a service without a Buddy3D player, link to the hosted example or post a rendered clip.

## Version 1 wire format

Use the extension `.buddy3d` and transfer as `application/octet-stream`. All multibyte numbers use little-endian byte order.

| Offset | Type | Meaning |
| --- | --- | --- |
| 0 | 8 bytes | ASCII BUDDY3D followed by LF |
| 8 | uint16 | Version 1 |
| 10 | uint16 | Kind 0 for world, 1 for photo |
| 12 | uint32 | Payload byte count P |
| 16 | uint32 | Image byte count I |
| 20, 24, 28 | float32 each | Angle, pitch in degrees and zoom |
| 32 | P bytes | Program payload |
| 32 + P | I bytes | Image |
| 32 + P + I | uint32 | CRC-32/ISO-HDLC of all preceding bytes |

World payloads contain a UTF-8 Buddy world. The image can be empty or a single PNG poster up to 16 MiB, 16,777,216 pixels and 8,192 pixels per side. Angles range from −180 to 180 and zoom ranges from 0.125 to 12.

Photo payloads start with uint16 width and uint16 height, both from 2 to 512, followed by width × height unsigned bytes in top-to-bottom row-major order, then the UTF-8 photo source. Sample 0 is farthest and 255 nearest. The grid spans the upright image after applying EXIF orientation. The image section holds the unchanged JPEG, PNG or WebP. The camera fields must be 0, 0 and 1.

Reject unknown kinds and versions, truncated sections, extra bytes, invalid checksums and invalid source. Source is limited to 65,536 UTF-16 code units outside sculpt bands and pigment rows. Worlds with sculpt bands allow 12,582,912 total code units. Older readers may reject these worlds. CRC detects accidental damage and provides no authentication. Decode image bytes as data and validate dimensions before allocating textures. Never evaluate a file as script. See [reader](src/picture.js), [photo stage](src/photo-stage.js) and [tests](tests/picture.test.js).

## Build the static viewer

Run once from a checkout on a computer with curl and tar. The build verifies SHA-256 digests for the model and runtime. The browser receives the pinned quantized weights in two parts to fit individual static asset size limits.

```sh
npm ci
mkdir -p test-output/buddy-depth
(
  cd test-output/buddy-depth
  curl -fsSL https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx -o model.onnx
  curl -fsSL https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx -o u2netp.onnx
  curl -fsSL https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.22.0.tgz -o runtime.tgz
  tar -xzf runtime.tgz package/dist/ort.wasm.min.js package/dist/ort-wasm-simd-threaded.mjs package/dist/ort-wasm-simd-threaded.wasm
  curl -fsSL https://raw.githubusercontent.com/microsoft/onnxruntime/v1.22.0/LICENSE -o ORT-LICENSE.txt
  curl -fsSL https://raw.githubusercontent.com/microsoft/onnxruntime/v1.22.0/ThirdPartyNotices.txt -o ORT-NOTICES.txt
)
npm run buddy3d
npm run test:buddy3d
```

Set CHROMIUM to override /usr/bin/chromium. Set BUDDY3D_ASSETS to use an existing asset directory. Serve the contents of site-dist/buddy3d over HTTPS or localhost. Serve .mjs as JavaScript and .wasm as application/wasm. Allow self-hosted scripts, workers, fonts and requests and blob images on the page. The depth.js worker needs script-src 'self' 'wasm-unsafe-eval' and connect-src 'self'. The rest of the site needs no added WebAssembly permissions. See [credits and licenses](buddy3d/credits.txt).
