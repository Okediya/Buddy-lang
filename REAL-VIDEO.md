# First real drop

A model trained on simulated motion gave a rough gravity estimate from a real classroom video with help finding and measuring the ball. The earlier fully automatic detector failed on this scene.

## Results from one recording

| Method | Estimate in m/s² |
|---|---:|
| Earlier two-frame tracker with its original weights | About 0.11, tracking the wrong region |
| New model with assisted tracking | 10.68 |
| Ordinary quadratic fit using the same assisted track | 10.57 |
| New model given the teacher's reference positions, as a diagnostic | 9.94 |
| Quadratic fit using the reference positions | 9.98 |

Use 9.81 m/s² as an approximate Earth reference. The assisted estimate was 8.8% high. The quadratic fit on the same positions came slightly closer. The recording has 25 frames per second, so we checked the earlier model at both 0.48 and 0.52 seconds around its intended 0.5-second window. Its estimated center barely moved. The model expects the simulated ball diameter and no other strong foreground objects, conditions this room does not meet.

The new experiment begins with a human-selected point at (268, 128) pixels in the first frame and the published calibration of 161.143 pixels per metre. A hand-written tracker looks for changes in red intensity in a narrow vertical strip below the starting point. It subtracts the median background, searches for a peak and computes a weighted center in each frame. It uses the entire observation window, including future frames. The tracker is specific to this type of recording. Its mean absolute vertical difference from the author’s marks over the 16 frames after initialization was 5.47 pixels, about 3.4 cm.

The **learned part** takes 16 vertical displacements in metres, relative to the initial point. The first 17 video timestamps determine when Buddy samples synthetic falls. Eight Buddy world programs, five constant vertical drift settings and eight noise draws give 320 training rows. A seeded Buddy linear model learns to map the rows to acceleration divided by 10. Each world uses Buddy's analytical sphere motion, with a release height that avoids ground contact during the observation window. The model learns from simulated center positions. No frames, measured positions or annotations from the real recording enter its training rows.

The setup was designed after viewing the clip. We saved predictions before comparing them with the published track. The annotated positions are used only for scoring and a separate diagnostic. This is one example, with known timing, a visible ruler and a manually initialized, color-specific tracker. It cannot establish accuracy on unseen recordings or an advantage over a conventional physics calculation.

## Reproduce the measurements

Use Node.js 22.13+ and FFmpeg. The downloadable experiment bundle includes the original MP4 as `footage.mp4`, the unmodified Tracker data as `source.trk`, the previous detector weights in `study` and a finished replay in `evaluation/report.html`. From its root, run the last two commands below. In a source checkout, first extract the MP4 and TRK from the [original archive](https://www.compadre.org/osp/document/ServeFile.cfm?ID=11705&DocID=2583&TrackerSet=1) and use those local filenames. Generate the previous study with the first command, which needs a C++17 compiler. Each output directory must be new.

```sh
node examples/reality/transfer.mjs study
node examples/reality/real.mjs footage.mp4 predictions examples/reality/wee.json study
node examples/reality/score-real.mjs predictions source.trk footage.mp4
```

Open `predictions/report.html` offline. The model and its 320 training rows are in `trajectory.buddy`. The weights are in `trajectory.json`. The original data and measured positions are separated. The scoring script accepts only the example recording and matching Tracker file, verified by SHA-256. Decoder versions can slightly change the pixels and measurements.

## Try another recording

Use a stable, level, side-on camera. A red ball should drop straight down in front of a contrasting background. Place a ruler in the plane of motion. Choose a starting frame followed by 16 more frames of free fall before collision. Use an ordinary-speed MP4 up to 1080p with 17 frames spanning 0.24–0.70 seconds. Slow-motion playback timestamps can give the wrong acceleration. The script adapts the simulation to the observed timestamps. The reported test covers only the 25 fps setup above.

Copy `examples/reality/wee.json` and enter the zero-based start frame, starting center in pixels from the upper left and measured vertical pixels per metre. A ruler spanning 200 vertical pixels over 0.5 metres gives 400 pixels per metre. Skip the optional study argument to use only the assisted path.

```sh
node examples/reality/real.mjs drop.mp4 new-results calibration.json
```

Inspect `new-results/measurements.json` and check each center against the original frames. Large jumps, shadows, other red objects and horizontal motion can produce a false track. The software does not establish that the detected feature is a ball. It does not upload the file.

## Credit and license

The recording and Tracker annotations come from Loo Kang Wee, [Tracker Video Analysis: Bouncing Ball](https://www.compadre.org/Portal/items/detail.cfm?ID=11705), 2012, archived version updated April 29, 2023. The author released the resource under [Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/). The video and TRK are unchanged. Buddy's replay adds position marks, a chart, a slowed viewing window and new calculations. The third-party material keeps its original license separately from Buddy's MIT-licensed code.
