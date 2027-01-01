# Models in Buddy Lang

For conversational models, use [`chat` and the Model A tutorial](CHAT.md). Train from a few lines of Buddy source and export a standalone HTML chat. Version 0.6.0 includes a C engine compiled to WebAssembly for training and inference. Only the optional `--torch` chat path needs Python.

Use `model` for dense neural networks in JavaScript and `network` to describe a PyTorch architecture. The two formats use the same line-oriented source style. They have different execution backends.

## Learn a nonlinear rule

```text
model "Two switches" inputs 2 classes 2 seed 17
dense 8 tanh
train epochs 300 rate 0.03
sample 0 0 -> 0
sample 0 1 -> 1
sample 1 0 -> 1
sample 1 1 -> 0
predict 0 1
```

```sh
node bin/buddy.js run examples/ml/xor.buddy
node bin/buddy.js train examples/ml/xor.buddy > switches.json
node bin/buddy.js predict switches.json '[1,0]'
```

- Declare `inputs N` and either `classes C` for zero-based classification or `outputs N` for regression. Inputs and outputs are 1–256. Classes are 2–256. Seed defaults to 42 and accepts unsigned 32-bit integers.
- Add zero to eight `dense WIDTH ACTIVATION` lines. Width is 1–256. Activations are `relu`, `tanh` and `sigmoid`. The output layer is automatic. Classification uses softmax and cross entropy. Regression uses a linear output and mean squared error.
- One optional `train` line follows the layers. Defaults are 200 epochs and a learning rate of 0.01. Supported ranges are 1–10,000 and 0.000001–1. The CPU engine uses deterministic seeded initialization, typed arrays and full-batch Adam updates.
- `sample` supplies an input and a target. `test` holds out a labeled row from every update. `predict` takes just the input. A classification target is one integer. A regression target supplies one value per output. If no test rows are present, the metrics describe training only.

The XOR example checks memorization of all four possible inputs. The [regression example](examples/ml/line.buddy) fits a line and tests it at two held-out points. [Iris](examples/ml/iris.buddy) uses the corrected scikit-learn copy of Fisher's dataset. Every fifth row goes into the test set. That gives 120 training and 30 held-out examples. The included seed and settings classified 30/30 held-out examples correctly in the development run. That small split cannot establish production accuracy.

## JavaScript

```js
import { train, compile } from 'buddy-lang/ml'

const { model, metrics } = train('model "Line" inputs 1 outputs 1\ntrain epochs 500 rate 0.04', {
  samples: [{x:[0], y:[1]}, {x:[1], y:[3]}, {x:[2], y:[5]}],
  tests: [{x:[1.5], y:[4]}]
})
const infer = compile(model)
console.log(metrics, infer([3]).values)
```

Use `compile` once for repeated inference. It checks the artifact shape, copies the weights and reuses working buffers. Predictions return independent arrays. The portable `buddy.dense.v1` JSON stores input width and layers. Each layer lists units, activation and flattened rows of input weights with the bias last. Artifacts exclude training rows and optimizer state. Weights can still encode sensitive information.

Dense programs allow 100,000 parameters, 4,096 training rows, 4,096 test rows, 256 predictions and finite values with magnitude at most one million. The work estimate is the parameter count multiplied by `epochs × (training rows + 1) + training rows + test rows + predictions`. It must be at most 25 million. This is a guardrail, not a runtime guarantee. The editor runs training in a cancellable worker.

## Local inference

```sh
node bin/buddy.js serve switches.json 8081
```

In another terminal, send one vector or a batch.

```sh
curl -H 'Content-Type: application/json' -d '[0,1]' http://127.0.0.1:8081/predict
curl -N -H 'Content-Type: application/json' -d '[[0,0],[1,0]]' http://127.0.0.1:8081/stream
```

The server binds to loopback, checks Host and rejects browser Origin headers. The streaming endpoint accepts 1–128 vectors per JSON request and emits NDJSON rows. It is a development server. It has no authentication, TLS, multi-tenant isolation or public hosting defaults. Do not expose it directly to the internet.

## PyTorch

Use Python 3.12, Node.js 22.13+ and a recent PyTorch. The CPU tests used PyTorch 2.8.0. From the checkout create a virtual environment and install the matching build for your hardware. See [PyTorch installation](https://pytorch.org/get-started/locally/) for acceleration options.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
npm run test:python
```

Run the following from the checkout with `PYTHONPATH=python`.

```python
from pathlib import Path
import torch
import buddy_torch as buddy

model = buddy.build(Path("examples/ml/digits.buddy").read_text())
print(model)
x = torch.zeros(12, 1, 8, 8)
x[::2, :, 2] = 1
x[1::2, :, :, 3] = 1
y = torch.arange(12) % 2
losses = buddy.fit(model, x, y, epochs=20, rate=.03)
print(losses[0], losses[-1])
print(next(buddy.infer(model, [x])).argmax(1))
```

The example learns to distinguish two synthetic line patterns. It does not ship a trained digit recognizer.

- `network "Vision" shape 1 8 8` describes channels, height and width without a batch axis. General tensors can have 1–4 input dimensions. Use `conv2d CHANNELS KERNEL`, `pool2d KERNEL`, `flatten`, `linear WIDTH`, `relu`, `sigmoid` or `tanh`. Convolutions use stride 1 and no padding. Pooling is max pooling with stride equal to kernel size.
- `network "Bytes" tokens 64` allows sequences of up to 64 token IDs. Follow with `embedding VOCAB WIDTH`, `transformer HEADS DEPTH` and `linear VOCAB`. The transformer uses learned positions, pre-normalized causal attention and a GELU feed-forward block. See [tokens.buddy](examples/ml/tokens.buddy).
- The JavaScript front end validates shapes and normally limits a network to 32 declarations after the header, 16 million parameters, 1,048,576 elements per intermediate example and an estimated two billion multiply-accumulates per example. Long token networks (more than 256 positions) instead allow up to 34 million parameters, 8,388,608 intermediate elements and 110 billion estimated multiply-accumulates. The dedicated Nano XL configuration uses the GPU trainer; the native Nano trainer remains limited to 16 million parameters. These limits do not constrain host-supplied batches, GPU memory or Python code. Use isolation and quotas for untrusted workloads.
- `buddy.build` returns normal PyTorch modules. `buddy.fit` trains raw logits or regression outputs using minibatch AdamW and gradient clipping. Pass `task="tokens"` for next-token labels. `buddy.from_dense(Path("switches.json").read_text())` imports a trained JavaScript artifact for prediction. Classification imports include softmax. Remove that final layer before training logits.
- `buddy.finetune(model,x,y,mode="lora",rank=4)` changes the supplied base in place. Choose `full`, `lora` or `qlora` once on a fresh or previously trained base. The adapter modes train rank-r residuals on linear children and freeze everything else. The experimental 4-bit path packs NF4 codes in bytes with 64-value block scales. It reconstructs weights during each forward pass. It has no fused 4-bit kernels, double quantization, optimizer paging or large-checkpoint loader.
- `buddy.kmeans` clusters numeric rows. `buddy.reinforce` trains a discrete-action policy using a trusted host environment. See [the tests](python/test_backend.py) for an executable reward example and fine-tuning checks.
- `python python/media.py` trains four toy next-byte models and samples text, an 8×8 grayscale image tensor, 64 unsigned audio samples and a four-frame 4×4 video tensor. These examples intentionally overfit tiny patterns. They demonstrate data flow and supply no pretrained media models or perceptual-quality claims.

### Hardware and benchmarks

The Python backend selects CUDA, Apple MPS or CPU, in that order. Pass `device="cpu"` to force CPU. PyTorch selects available native kernels for scaled dot-product attention. Optional `mixed=True` requires BF16-capable CUDA. `buddy.optimize(model, compile_graph=True)` opts into PyTorch graph compilation on supported installations. GPU execution, BF16 and graph compilation were not verified on the CPU development machine.

Run `npm run bench` to measure source checking, full training and single-input predictions after a warm-up. It reports the median of seven batches with the runtime, processor and metrics. Inference excludes parsing, model loading, HTTP, GPU and disk I/O. This is a microbenchmark of one small model. Compare the same workloads on your own hardware.
