# 4D Edit (experimental)

4D Edit is a local object-based video editor. Upload a browser-supported clip (up to 60 seconds and 250 MB), pause on an object, and click its surface or draw a region. The editor tracks its image-space bounds forward and backward in time. The **Space + time** view shows the trajectory on a relative-depth layer, not a photogrammetric or physically reconstructed 3D scene. Select **Estimate depth** to run the existing Buddy3D neural depth worker on up to five frames and interpolate the relative depth. The first use downloads its same-origin model assets; video pixels stay on the device. Depth maps are independently normalized estimates and cannot provide metric depth or accurate unseen geometry.

The video is decoded, tracked, edited and exported in the browser. It does not leave the device. Preview resolution is capped at 960 pixels on the longest edge. Export uses WebM canvas recording at up to 30 fps, including the source audio when the browser supports capturing it. Recording may run in real time and cannot guarantee the original codec or exact frame rate.

## Buddy Lang source

Each scene is a checked, editable Buddy Lang program. Normalized coordinates are measured from the upper-left corner, time is in seconds and depth is a relative layer value (0 far, 1 near). Keys interpolate; an uncertain track interval is not edited. Time ranges are inclusive.

```buddy
videoedit "Orb study" duration 6
object "object-1" name "Orange orb"
key "object-1" at 0 box 0.1 0.4 0.12 0.2 depth 0.5 confidence 1
key "object-1" at 6 box 0.75 0.4 0.12 0.2 depth 0.5 confidence 0.9
effect "object-1" from 1 to 5 recolor amount 0.8 color "#2766d7"
```

Run `node bin/buddy.js check scene.buddy`, `node bin/buddy.js schema videoedit`, or import `buddy-lang/video-edit` from the 4D-enabled source checkout. The app honors validated object, key and effect nodes. Click **Buddy Lang source** to copy, edit or download the program; a proposed program can only refer to existing selected object IDs.

Local commands include recolor, blur, pixelate, brighten, darken, isolate, outline, and relative depth. For example, "make it blue from 1 to 4 seconds" or "blur it 60%". These are deterministic, bounded commands, not a general-purpose language model. Unsupported generative removal, appearance replacement and geometry reconstruction fail explicitly. A clicked color region works best on distinctive surfaces, and a drawn box works as a manual region. Fast motion, changing angles, cuts, occlusion and multicolor subjects can cause uncertainty or drift; refine the track on a clearer frame.

## Connect an AI agent

Run the **4D-enabled** source checkout as a local MCP server:

```
node bin/buddy.js mcp --playground
```

Ask the connected agent to call `buddy_connect` and paste the private link into 4D Edit's Connect AI dialog at the official origin. Explicitly share the scene source. The agent can use `buddy_read`, `buddy_schema`, `buddy_check`, and `buddy_propose`. Only the owner applies a reviewed proposal. No video frames are sent to the agent bridge; it receives only the scene program you share. The bridge is local, origin-restricted and expires in 30 minutes. A public staging origin cannot pair with the production-only bridge.

## Develop and publish

```
node --test tests/video-edit.test.js
python -m http.server 8765
node scripts/build-4dedit.mjs /path/to/buddy-website/4dedit
```

The build produces the self-contained website HTML, CSS and JS bundle, including the original six-second sample video. The existing Buddy web workspace, auth and billing are independent of this static route.
