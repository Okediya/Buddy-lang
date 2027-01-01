# Buddy Lang roadmap

**0.7.0 developer preview** · [Try it](https://getbuddyai.app/buddy-lang/) · [Releases](https://github.com/Okediya/Buddy-lang/releases) · [Report an issue](https://github.com/Okediya/Buddy-lang/issues)

The preview is for experiments and small projects. Priorities can change with feedback. Future work has no promised dates. We track each area by what someone can reproduce today and what remains to prove.

| Area | Available now | Next evidence or milestone |
|---|---|---|
| Model A Nano | [10 million parameters, trained from scratch](NANO.md#the-second-run) with multi-turn Buddy datasets and offline inference | Test unfamiliar names, facts and variations in wording. The second run missed all eight unseen names. |
| Language and debugging | Typed app state, functions, conditions, bounded loops, components, JSON Schema and CLI diagnostics | Check more branches before execution. Add source ranges, completions and repair examples. |
| 2D painting | [Layered paintings](PAINTING.md), deterministic brush rendering, replay and PNG export | Improve large-program editing and brush controls. Character rigging and timeline-based 2D animation remain open. |
| 3D, motion and games | Extruded text, scenes, controls, charts, keyframes, animated objects and offline WebM export | Test camera controls and performance on low-end phones. Prototype longer timelines and import of external 3D meshes with size limits. |
| Voice and sound | [Eight English speakers and nine sound effects](VOICE.md), timing, stereo mixing and WAV output | Test pronunciation and latency on more devices. Explore additional languages. |
| Buddy3D | [Depth pictures, sculpted meshes and animated GLB export](BUDDY3D.md) | Improve side views and test reconstruction with more camera angles. A single photo leaves hidden surfaces uncertain. |
| Web apps | Responsive grids, accessible HTML controls, metadata, named image assets, explicit host grants, API and SQLite examples | Add keyboard and screen reader tests, more responsive templates and clearer permission errors. |
| Tensors and ML | Tensor math, deterministic dense classification and regression in JS, Python clustering | Verify numeric agreement across runtimes using shared datasets and tolerances. |
| Chat | [Native CPU and WebAssembly transformer](CHAT.md), portable weights and single-file HTML chat | Evaluate more unseen conversations, measure memory on mobile and explore checkpoint recovery. |
| Python and architectures | PyTorch modules for CNNs and causal transformers, browser shape checks | Broaden layer coverage and publish repeatable shape, training and memory tests. |
| Training and fine-tuning | CPU training, full tuning, LoRA and experimental packed 4-bit adapters in Python | Compare memory use, loss and throughput with documented baselines. Add checkpoint recovery. |
| Generation and reinforcement learning | Tiny next-byte examples for text, images, sound and video tensors, plus a policy-gradient example | Test better datasets and reward evaluation. These examples ship without pretrained models. |
| Deployment | Model JSON, JS prediction, local HTTP and NDJSON streaming | Document authenticated deployment, request limits and isolation before recommending public serving. |
| Acceleration | PyTorch can select CUDA or MPS. The development checks ran on CPU. | Verify actual GPU runs and report hardware, warm-up, memory and speed. Native Buddy GPU kernels remain exploratory. |
| AI and automation | MCP tools, optional local pairing, provider drafts, manual review and one-time source sharing | Test more clients, interrupted sessions and provider compatibility. Maintain explicit control of code execution. |

## Executable datasets in this checkout

[First bounce](DATASET.md) pairs Buddy source with synthetic images, object masks, depth, movement, sound and video. The first benchmark holds the camera and materials fixed and changes only gravity. The dataset command ships in 0.6.0.

[Camera and material tests](DATASET.md#does-the-model-work-outside-the-original-camera-setup) now compare a simple color detector with a Buddy classifier trained on object masks. The second approach improves wide shots. Steep angles remain a failure case.

[The first recorded drop](REAL-VIDEO.md) exposed a foreground detection failure. An assisted tracker and a new model trained on simulated motion estimated gravity within 8.8% of the Earth reference on one clip. A standard curve fit on the same measurements was slightly closer. Next, evaluate automatic tracking on independent recordings with different backgrounds and camera angles. Treat recorded voices and other source media as separate assets with explicit licenses and provenance.

## Living worlds in 0.4

The [Medusa study](examples/medusa.buddy) tests a first set of reusable features on both the full editor and a [direct WebGL 2 renderer](LANGUAGE.md#direct-webgl-2-renderer). Buddy source defines a joint hierarchy, five deforming surfaces, four bundles of simulated strands, materials, lighting and camera movement. Changing the code changes the generated geometry. The study uses no imported images or models.

The next milestones toward independent photorealistic rendering each need a reproducible scene.

1. [ROVE GT](examples/rove-gt.buddy) models a hard-surface vehicle with procedural curves, lofts and revolved profiles. Inspect its topology in wireframe. Next, add automatic bevels and test panel continuity at mixed resolutions.
2. [Water](examples/water.buddy) tests an [offline CPU path tracer](LANGUAGE.md#offline-cpu-rendering) with glass, absorption and focused sunlight. Run `npm run test:trace` to check optical calculations and changing illumination. Next, match camera and lighting measurements from a photographed glass, quantify image differences and check how reflections hold up across frames.
3. [Ripple](examples/ripple.buddy) and [the moving glass](examples/slosh.buddy) share a volume-preserving wave model for a circular tank. Test how a moving vessel drives the water next. Pouring, splashes and arbitrary containers remain open.
4. Add colliders, skeletons and weighted skinning. Verify joint limits, foot contact and deformation under motion.
5. Extend the direct renderer to more object types and shadow maps. Compare frames, timing and memory with the full editor on multiple GPUs. Publish a compatibility table for both rendering paths.

## Before 1.0

- Define syntax and artifact compatibility, with migration tests for saved projects.
- Publish a supported browser, Node and Python version matrix and reproducible performance results.
- Audit the playground, host permissions and agent workflows. Document failures and recovery alongside working examples.

To propose a change, open an issue with a small `.buddy` file, the expected result, the actual result and your environment. Omit keys, private links and sensitive data. See [Contributing](CONTRIBUTING.md).
