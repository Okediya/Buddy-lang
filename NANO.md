# Model A Nano

Nano is a small offline experiment in generating English from a conversation. It is a separate model from the [Model A web app](CHAT.md). It generates a reply one token at a time using its own weights. It has no lookup table of replies, online search, external AI service or access to earlier sessions.

If you have the **Model-A-Nano.html** file, save it and open it in a browser that allows local HTML and Web Workers. All the weights are inside the file. Open **Model details** to download the Buddy program and the JSON checkpoint. Choose **New chat** before changing subjects. The developer archive also contains the checkpoint as `model-a-nano.json`.

## Try a three-turn conversation

1. My name is Maya.
2. My favorite color is green.
3. What do you remember about me?

The four-bit model answered “Your name is Maya and you like green.” It saw the name and the color separately in training. We deliberately left out this combination. With “My name is Zuri” it incorrectly responded with a biography of Mark Zuckerberg. **Expect errors on unfamiliar names, subjects and open-ended conversations.** Do not rely on Nano for factual or high-stakes advice.

## The model

The actual [Buddy Lang program](examples/nano/model-a-nano.buddy) is four statements.

```buddy
network "Model A Nano" tokens 124
embedding 3712 384
transformer 6 4
linear 3712
```

The Buddy parser determines the tensor sizes. Each of the four causal transformer blocks has six attention heads, pre-layer normalization, a residual path and a GELU feed-forward layer. The decoder uses a fixed final layer normalization before projecting onto the shared vocabulary. The 124 positions cover the prompt, role markers, retained history and reply together. History is evicted in whole question–answer pairs, with room reserved for generation.

| Parameter group | Count |
| --- | ---: |
| Token and position embeddings | 1,473,024 |
| Four transformer blocks | 7,097,856 |
| Output projection and bias | 1,429,120 |
| **Total** | **10,000,000** |

The [training corpus builder](scripts/nano-data.mjs) reads Buddy `chat` programs, including [new conversations](examples/nano/conversations.buddy) and existing examples in [examples/chat](examples/chat). It also generates controlled combinations for stories, object locations and short conversations. Many examples share wording. No pretrained checkpoint, downloaded model, conversation logs from users or teacher model went into this training run.

The [native CPU trainer](src/chat/batch.c) is written in C and uses BLAS for matrix multiplication. JavaScript compiles the Buddy network, assembles data, learns a byte-pair tokenizer on training text only, selects the checkpoint and quantizes weights. [Inference](src/nano.js) uses Buddy's C decoder compiled to WebAssembly for this shape, with a JavaScript fallback. The training and inference engines are runtime code. The model architecture and source conversations are written in Buddy Lang.

## Run details

| Setting | Value |
| --- | --- |
| Training data | 3,090 examples including 1,303 multi-turn conversations |
| User–assistant pairs | 4,657 |
| Validation | 33 paraphrases of familiar concepts, with familiar target replies |
| Input positions per epoch | 97,210 |
| Supervised assistant tokens per epoch | 67,716 including end-of-turn markers |
| Initialization | Random, seed 119 |
| Optimizer | AdamW, gradient clipping, warm-up and cosine decay |
| Peak learning rate | 0.00065 |
| Batch | Up to 384 packed input positions, attention isolated by conversation |
| Training | 12 epochs, 3,191 updates, 1,166,520 input positions across all passes |
| Selected epoch | 12, lowest validation loss |
| Validation loss before and after | 8.28531 to 0.15586 nats per supervised token, before quantization |
| Final training loss | 0.00115 nats per supervised token |
| Four-bit weights | 6,250,000 bytes including a 32-bit scale per 32 weights |
| JSON checkpoint | About 8.37 MB including base64, vocabulary and metrics |

The training loss is much lower than validation loss. This model memorizes many examples. The validation questions are close to the training distribution. The controller masks user text from the loss and trains on every assistant turn. During inference it must generate its own earlier replies. Four-bit weights are expanded to 40 MB of float32 values at load time. Total runtime memory also includes the browser, tokenizer and attention cache.

## What the evaluation measures

The [evaluation script](scripts/nano-eval.mjs) uses greedy decoding and passes the model's own previous replies into later turns. It rejects an exact match between the evaluation question sequence and a training or validation question sequence. The 40 scored checks were separate from checkpoint selection. See [all replies and unscored stress tests](examples/nano/evaluation.json).

| Probe | Passed | Passed with a final reply absent verbatim from training |
| --- | ---: | ---: |
| Rephrased questions about familiar topics | 13 of 16 | 1 |
| Held-out animal and object combinations | 12 of 12 | 12 |
| Held-out name and color combinations across three turns | 12 of 12 | 12 |

The four-bit and six-bit exports scored the same on these checks. The three wording misses were a database question, a machine learning question and a joke. The joke made sense but the pattern expected different words. For stories, the test checks that both requested terms occur. “New” means a full reply string did not appear in training after normalization. The stories share a learned structure, so these scores show recombination of familiar pieces. They cannot establish creativity, general intelligence or general accuracy. The additional unscripted situations at the end of the report reveal errors including invented details, repeated phrases and broken sentences.

## Use the checkpoint

Use Node.js 22.13 or newer from this checkout. The commands below assume you saved the JSON checkpoint in the current directory. For building the offline HTML, first install the locked dependencies with `npm ci`.

```sh
node bin/buddy.js check examples/nano/model-a-nano.buddy
node bin/buddy.js ask model-a-nano.json "Tell me a story about a rabbit and a flower."
node scripts/nano-eval.mjs model-a-nano.json > results.json
node bin/buddy.js build model-a-nano.json > nano.html
node tests/nano.mjs nano.html
```

The browser check requires Chromium. Set `CHROMIUM` to the executable path if needed. It loads the standalone HTML contents in an offline browser at desktop and mobile widths, checks exported files and validates the same generated answer on both inference engines. This tests browser behavior, not physical phones or OS-specific file handlers.

```js
import { readFileSync } from 'node:fs'
import { compileNano } from 'buddy-lang/nano'

const ask = compileNano(JSON.parse(readFileSync('model-a-nano.json', 'utf8')))
const history = []
for (const question of ['My name is Maya.', 'My favorite color is green.', 'What do you remember about me?']) {
  const { text } = ask(question, { history })
  console.log(text)
  history.push([question, text])
}
```

Set `temperature` to a number from 0 to 2 for optional top-12 sampling. Zero selects the most likely token. Higher values can make the output less coherent. The optional `onText` callback receives the text generated so far.

## Train from random initialization

Use a little-endian CPU, a C11 compiler named `cc`, and a BLAS development library that supplies `cblas_sgemm`. On Linux the default link flag is `-lblas`. On macOS the backend uses Accelerate. For this run the machine had two CPU cores available and a Linux SciPy wheel providing LP64 OpenBLAS. To use that backend set `BUDDY_BLAS=scipy` and `OPENBLAS_NUM_THREADS=2`. Python only locates the shared library for that option. Thread count, compiler and BLAS versions can affect final weights.

```sh
node scripts/train-nano.mjs --data > conversations.json
node bin/buddy.js train examples/nano/model-a-nano.buddy conversations.json > trained.json
node scripts/nano-eval.mjs trained.json > trained-results.json
```

Equivalently, `node scripts/train-nano.mjs > trained.json` builds the same data and trains in one step. Each epoch produces training and validation loss on stderr. The CLI retains the best validation checkpoint, then writes a quantized `buddy.nano.q1` model to stdout. It does not save optimizer state for resuming. To change storage precision, set `training.bits` in the dataset to 4, 6 or 8. The network, tokenizer and packed training stream can be reproduced from the source examples. The SHA-256 of the packed training input was `09606af7d4bc3db51b2105fb7b5e459d0c05184fb08777e9e8a53cde2ffd9273`.

Custom datasets use `train` and `valid` arrays. Each item is a conversation alternating user text and assistant text. An optional `training` object sets `batch`, `epochs`, `rate`, `seed` and `bits`. For a small test use a smaller network and vocabulary. A byte-level vocabulary of 260 needs no merges. The four application IDs mark reserved, user, assistant and end of turn. Every training conversation must fit the configured context after tokenization.

Run `BUDDY_TEST_CC=1 node --test tests/nano.test.js` to include the compiled finite-difference and training tests. The release decoder can be rebuilt with Zig 0.14.1 via `node scripts/build-chat.mjs --nano`.
