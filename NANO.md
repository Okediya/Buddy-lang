# Model A Nano

[Open Nano 2](https://getbuddyai.app/model-a-nano/) · [Compare the two runs](https://getbuddyai.app/model-a-nano/comparison/) · [Download weights, training code and tests](https://getbuddyai.app/model-a-nano/Model-A-Nano-2-Developer-Kit.zip)

Nano is a small offline experiment in generating English from a conversation. It is a separate model from the [Model A web app](CHAT.md). It generates a reply one token at a time using its own weights. It has no lookup table of replies, online search, external AI service or access to earlier sessions.

The [second run](#the-second-run) uses 6,248 training conversations. The [original run](#original-run-details) used 3,090. Both have 10 million parameters. To train a smaller network with two Buddy files, start with [writing conversations](#write-conversations-in-buddy).

Save **Model-A-Nano-2.html** or the original **Model-A-Nano.html** and open the file in a browser that allows local HTML and Web Workers. All the weights are inside the file. Open **Model details** to download the Buddy program and the JSON checkpoint. Choose **New chat** before changing subjects. The developer archive also contains the checkpoint as `model-a-nano.json`.

## Try a three-turn conversation

1. My name is Maya.
2. My favorite color is green.
3. What do you remember about me?

The original four-bit model answered “Your name is Maya and you like green.” It saw the name and the color separately in training. We deliberately left out this combination. With “My name is Zuri” it incorrectly responded with a biography of Mark Zuckerberg. **Expect errors on unfamiliar names, subjects and open-ended conversations.** Do not rely on Nano for factual or high-stakes advice.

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

## Original run details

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

## Use the original checkpoint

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

For the first run, `node scripts/train-nano.mjs > trained.json` builds the same data and trains in one step. Each epoch produces training and validation loss on stderr. The CLI retains the best validation checkpoint, then writes a quantized `buddy.nano.q1` model to stdout. It does not save optimizer state for resuming. To change storage precision, set `training.bits` in the dataset to 4, 6 or 8. The network, tokenizer and packed training stream can be reproduced from the source examples. The SHA-256 of the packed training input was `09606af7d4bc3db51b2105fb7b5e459d0c05184fb08777e9e8a53cde2ffd9273`.

Custom datasets use `train` and `valid` arrays. Each item is a conversation alternating user text and assistant text. An optional `training` object sets `batch`, `epochs`, `rate`, `seed` and `bits`. For a small test use a smaller network and vocabulary. A byte-level vocabulary of 260 needs no merges. The four application IDs mark reserved, user, assistant and end of turn. Every training conversation must fit the configured context after tokenization.

Run `BUDDY_TEST_CC=1 node --test tests/nano.test.js` to include the compiled finite-difference and training tests. The release decoder can be rebuilt with Zig 0.14.1 via `node scripts/build-chat.mjs --nano`.


## Write conversations in Buddy

Buddy Lang 0.7.0 includes the `dialogues` syntax and `buddy-lang/nano`. Run `npm install buddy-lang@0.7.0` for the CLI and library. The examples below use the repository or developer kit. Open Nano in your browser and select **Save offline** for a single HTML file containing the trained weights.

A `network` file describes the model. A `dialogues` file teaches it what an exchange sounds like. Write the user's message first and the desired reply second. The trainer predicts the replies. It reads the user's words as context.

```buddy
dialogues "Study" epochs 30 rate 0.002 bits 4

pair "I have a test" "Which subject?"
also "I have an exam"
then "Biology" "Try drawing a cell from memory."
also "It's biology"

validate "I have a quiz" "Which subject?"
then "Biology" "Try drawing a cell from memory."
```

- `pair` starts a training conversation. `then` continues it.
- `also` adds one more way to say the preceding user message. It keeps that turn's answer. The two openings and two follow-ups above yield four complete training conversations.
- `validate` starts a separate conversation. It may have its own `then` and `also` lines. The trainer uses these examples to choose a checkpoint. It excludes them from tokenizer fitting and weight updates. Use another set of unseen questions to evaluate the selected model.
- End a conversation by starting another `pair` or `validate`. Each split needs at least one conversation. Keep opening prompts separate across splits, even after case and punctuation normalization.

The snippet illustrates the syntax. A useful tokenizer and model need more text. For a working exercise, start with the [practice network](examples/nano/practice.buddy) and the [full everyday file](examples/nano/everyday.buddy). Use Node.js 22.13 or newer, a C11 compiler and BLAS as in [the CPU setup](#train-from-random-initialization). Building browser HTML also needs `npm ci`. You can run the training and inference commands without installing JavaScript dependencies.

```sh
node bin/buddy.js check examples/nano/everyday.buddy
node bin/buddy.js train examples/nano/practice.buddy examples/nano/everyday.buddy > practice.json
node bin/buddy.js ask practice.json "Why do leaves change color?"
node bin/buddy.js build practice.json > practice.html
```

The practice model has 433,216 parameters. Its 42 conversations expand to 252 training examples and 42 validation examples. It can memorize a short answer but struggles with unfamiliar phrasing. To teach it a new topic, append a `pair`, a `then` and a differently worded `validate` to a copy of the file and train again. Give the model a third wording to test. Training starts from random weights each time.

All settings after the quoted title are optional. Use each setting once in any order.

| Setting | Default | Allowed values |
| --- | ---: | --- |
| `batch` | 384 | Integer from the network context length to 2,048 |
| `epochs` | 12 | 1 to 200 full passes |
| `rate` | 0.00065 | 0.000001 to 0.1 |
| `seed` | 119 | Integer from 1 to 2,147,483,647 |
| `bits` | 6 | 4, 6 or 8 for exported weights |

Use up to 65,536 characters per Buddy file, 2,048 lines of examples, 4,096 characters of printable text per message and 32 turns per conversation. Expansion is capped at 20,000 conversations and four million normalized characters. `buddy check` checks the data file on its own. Training also checks batch size, vocabulary and whether each conversation fits the selected network. Use `buddy schema dialogues`, `buddy parse` and `buddy emit` for tooling. In JavaScript, `dialoguePlan(source)` from `buddy-lang/nano` returns the expanded `train`, `valid` and `training` fields along with the parsed nodes and blocks.

## The second run

We kept the architecture and 124-token context. The second run started from random initialization with seed 119 and learned a new tokenizer from its training text. It mixed all the original material with everyday problems, school, home, science, geography, topic changes, pet names and more combinations of names and colors. The [recipe](scripts/nano-everyday.mjs) reads [Buddy dialogues](examples/nano/everyday.buddy), [country and capital pairs](examples/nano/capitals.buddy) and the original examples. It generates variants and longer conversations in JavaScript. No personal chat logs, web lookups or pretrained weights enter the run. The 6,248 training sequences include many generated variants that share wording.

| Training data | First run | Second run |
| --- | ---: | ---: |
| Training conversations | 3,090 | 6,248 |
| Conversations with a follow-up | 1,303 | 3,892 |
| User and assistant exchanges | 4,657 | 11,214 |
| Validation conversations | 33 | 125 |
| Input positions per epoch | 97,210 | 217,117 |
| Supervised tokens per epoch | 67,716 | 147,381 |
| Epochs | 12 | 8 |
| Input positions over all passes | 1,166,520 | 1,736,936 |

The full recipe uses 384 positions per batch and a peak rate of 0.00065. The smaller practice run uses its own settings from the `dialogues` header. The second run's packed input SHA-256 is `fff84be64c812f2ee1d6bfaaad6a57bd599fa23d64cf7431e6edd84437bbb733`. The 4-bit payload is 6,250,000 bytes in either version.

### What changed

We saved the sixth checkpoint after 3,581 updates. Its validation loss was 0.03055 nats per supervised token, down from 8.28077 before training. Validation loss rose to 0.04166 and 0.03991 on the last two passes while training loss continued to fall. All scores below use the four-bit exports after checkpoint selection.

| Check | Original | Second run |
| --- | ---: | ---: |
| Original 40 combined | 37/40 | 37/40 |
| New explanations | 2/10 | 7/10 |
| Geography | 0/8 | 7/8 |
| Everyday follow-ups | 0/8 | 7/8 |
| Held-out name and color combinations | 0/8 | 8/8 |
| Held-out pet and name combinations | 0/8 | 8/8 |
| Completely unfamiliar personal names | 0/8 | 0/8 |
| **50 additional checks combined** | **2/50** | **37/50** |

Three original checks changed from misses to passes and three went the other way. The new run missed a request to introduce itself, a question about computers and “What do you know about Elon Musk?” It still handled “Who is Elon Musk?” followed by “Really?” The model is sensitive to wording.

On the earlier unscripted examples it now recalled Zuri and teal together and remembered a dog called Rocket. We trained on each of these words in other combinations. It still substitutes familiar names for unfamiliar ones and sometimes invents facts. For example, a question about Rwanda got an answer about Nepal.

### Reproduce the comparison

To inspect the generated dataset, use `node scripts/train-nano.mjs --everyday --data > everyday.json`. To train, use the first command below. If you already have the second developer kit, start at the second command using its included `model-a-nano.json`.

```sh
node scripts/train-nano.mjs --everyday > model-a-nano.json
node scripts/nano-eval.mjs model-a-nano.json --everyday --extended > results.json
node bin/buddy.js build model-a-nano.json > nano.html
node tests/nano.mjs nano.html
node scripts/nano-report.mjs > comparison.html
```

The report uses the checked-in [original](examples/nano/evaluation.json), [extended baseline](examples/nano/first-extra.json) and [second run](examples/nano/everyday-evaluation.json) transcripts. To repeat the original evaluation with the extra questions, use `node scripts/nano-eval.mjs first.json --extended` with the first checkpoint. The evaluator verifies the packed input hash and tokenizer against the selected recipe before scoring.

The [50 extra tests](scripts/nano-probes.mjs) require a complete answer and the expected words at **every** turn. All preceding turns must still be in context. The original 40 checks score the final answer only. Both sets exclude full question sequences that appeared in training or validation, including prefixes. Related questions and answers can occur in training. The pet and color tests reserve entire combinations. The eight unfamiliar names occur nowhere in the second corpus. The five exploratory conversations influenced which topics we worked on, so we kept them out of the score.

A pass can include an incorrect claim and a good answer can miss the pattern. These tests measure the chosen tasks. They do not establish general conversational ability. The data, tokenizer and training schedule all changed. The losses across the two validation sets are not directly comparable.

## Experimental repair and local tools

The browser demo can optionally use two deterministic offline tools: a bounded arithmetic parser and explicit chat memory from up to 32 recent user messages. Those responses are labeled Local calculator or Local chat memory. Turn off the checkbox in Model details to evaluate the unchanged neural generator. Tools are not evidence of learned model reasoning; the Node compileNano API always generates from the weights.

The repair experiment starts from a previously trained Nano checkpoint, retaining the exact architecture and byte-pair vocabulary. The fine-tuning optimizer starts fresh. It uses a balanced set of new instruction examples and replay of varied earlier replies; its validation target texts are disjoint from the repair training answers. A third probe suite is held out from repair fitting and checkpoint selection. The original Nano 2 checkpoint is unchanged.

```sh
node scripts/train-nano-repair.mjs base.json best.f32 > candidate.json
node scripts/nano-repair-eval.mjs base.json candidate.json > compare.json
```

The optional raw float32 file is the selected, unquantized checkpoint, suitable for comparing storage precision. Do not promote a candidate solely because validation loss improved. Check conversational correctness, novel prompts, regressions on familiar prompts, and the offline app separately. This experiment is a targeted fine-tune, not a full causal pretraining stage.

For full training, the same Nano transformer now accepts a document-level causal text corpus (JSON with `train` and `valid` arrays of distinct licensed text documents, plus optional `training` settings). No unrelated word-prediction network is used. Reserve documents by source before preparing the corpus. The implementation rejects exact shared documents and identical encoded chunks, but near-duplicate filtering and source-level separation remain dataset preparation responsibilities. The initial tokenizer is learned only from training documents.

```sh
node scripts/train-nano-pretrain.mjs network.buddy corpus.json pretrained.f32 > pretrained.json
node scripts/train-nano-instruct.mjs pretrained.json dialogues.json pretrained.f32 instruct.f32 > candidate.json
```

The intermediate checkpoint's architecture and vocabulary are preserved. The optional float32 file avoids quantization between stages. This is groundwork for a future larger training run; it does not make the published Nano 2 checkpoint a pretrained model.

### Repair experiment, January 1, 2027

The 10M-parameter Nano 2 public checkpoint was fine-tuned on 506 conversations, including 240 diverse replay examples; validation used 12 new conversations. The selected epoch was 2 of 3. Held-out validation loss decreased from 7.64194 to 6.69457 nats/token. That did not translate into a reliable improvement in independent generation.

| Narrow probe group | Original 4-bit | Repair 4-bit | Repair 6-bit | Repair 8-bit |
| --- | ---: | ---: | ---: | ---: |
| Familiar | 5/5 | 5/5 | 5/5 | 5/5 |
| Paraphrase | 3/6 | 3/6 | 4/6 | 4/6 |
| Arithmetic | 0/3 | 0/3 | 0/3 | 0/3 |
| Instructions | 0/6 | 0/6 | 0/6 | 0/6 |
| Uncertainty | 0/1 | 0/1 | 0/1 | 0/1 |
| Memory | 1/5 | 1/5 | 0/5 | 0/5 |

These are deliberately challenging keyword-based checks, not a broad accuracy benchmark. The stronger paraphrase result even included a malformed reply. The repaired weights are **not recommended for release**. The local calculator and memory tools are tested independently because their successes do not establish learned reasoning. A small native CPU smoke test verified the new two-stage pipeline, with document loss decreasing from 5.5863 to 2.4103 and subsequent instruction loss decreasing from 5.1352 to 2.0581. These tiny smoke results verify execution only, not the quality of a future 10M pretraining run.

## Experimental 2,048-token context

The released Nano 2 still has 124 positions. A new 2,048-position experimental network uses the same 384-wide, six-head, four-block architecture and 3,712-token vocabulary, with 10,738,816 parameters. The long WebAssembly engine keeps only keys and values across positions, reusing scratch arrays for each step. It has separate bounds from the original Nano 2 engine; short legacy checkpoints continue to use their original engine. The JavaScript fallback also supports the new context length. The new default answer cap is 64 tokens for long models, independent of the context window.

Run `node bin/buddy.js check examples/nano/model-a-nano-long.buddy`. To rebuild the long engine with verified Zig 0.14.1, run `node scripts/build-chat.mjs --nano-long`. Native training accepts batches smaller than the context if every encoded row fits the batch. Long models support width up to 384, eight heads, four blocks, and 2,048 positions.

### Context-extension pilot

The extension utility preserves the original token embeddings, all previously trained positions, and the transformer parameters; subsequent position embeddings are initialized deterministically and **must be trained**. It is not evidence that a new context window alone is learned.

From an external pilot working directory containing the original checkpoint `nano-base.json`:

```sh
node /path/to/Buddy-lang/scripts/extend-nano-context.mjs nano-base.json 2048 nano-2048-init.f32 > nano-2048-init.json
mkdir -p sources
for id in 1661 37134 35 11; do
  curl -fL "https://www.gutenberg.org/cache/epub/$id/pg$id.txt" -o "sources/$id.txt"
done
python /path/to/Buddy-lang/scripts/nano-pilot-corpus.py
node /path/to/Buddy-lang/scripts/nano-pilot-pretrain.mjs
node /path/to/Buddy-lang/scripts/nano-pilot-dialogues.mjs
node /path/to/Buddy-lang/scripts/train-nano-instruct.mjs pilot-pretrained.json pilot-instruct.json pilot-pretrained.f32 pilot-instructed.f32 > pilot-instructed.json
node /path/to/Buddy-lang/scripts/nano-long-eval.mjs nano-base.json nano-2048-init.json pilot-instructed.json > comparison.json
```

The pilot text sources are original public-domain works from Project Gutenberg: [The Adventures of Sherlock Holmes](https://www.gutenberg.org/ebooks/1661) (Doyle, died 1930), [The Elements of Style](https://www.gutenberg.org/ebooks/37134) (Strunk, died 1946), [The Time Machine](https://www.gutenberg.org/ebooks/35) (Wells, died 1946), and a whole held-out work [Alice's Adventures in Wonderland](https://www.gutenberg.org/ebooks/11) (Carroll, died 1898). The recipe records original sources, split, authors, and SHA-256 of the downloaded text. No raw books are distributed in the repository. Old literary text is useful for linguistic pretraining but insufficient for modern factual knowledge or instruction following.

### Pilot results (January 1, 2027)

* 2,048-position native/WASM path verified. An independent test consumed over 1,750 context tokens with matching JavaScript and WASM results. The original 124-position checkpoint is unchanged.
* Warm-start text stage: 38,774 input positions over one epoch, 220 text chunks and 25 chunks held out by entire book. Validation loss: 9.40142 to 6.76917.
* Instruction stage: 1,346 conversations, 106,187 input positions, maximum training row 432 positions, held-out validation loss 6.68031 to 6.07937. Longer positions above 432 still need training.
* Multi-turn lexical probes (24 deliberately difficult checks, using the model's own preceding replies): original 124-context 7/24, expanded but untrained 2,048-context 10/24, after pilot training 7/24. These are not semantic accuracy scores. All eight earlier turns could fit within the long window, but incorrect or nonsensical replies still occurred; the pilot weights do not pass the release gate.

Keep the live model unchanged. A materially larger, diverse corpus, more varied multi-turn instruction data with truly held-out entities and tasks, long sequence curriculum, and substantially more training are needed. Running the entire architecture on new weights in a browser is not by itself evidence of a good conversation model.

### GPU training experiment

Open [Buddy-Nano-GPU.ipynb](notebooks/Buddy-Nano-GPU.ipynb) in a CUDA-enabled Google Colab runtime. This uses the original Buddy vocabulary and tensor layout, torch scaled dot-product causal attention, exact GELU (the native approximation agrees within numerical tolerance), assistant-only loss for dialogues, and ordinary next-token loss for text. It exports plain little-endian float32 weights and Buddy's existing quantized format, not pickle. The default is a warm-start experiment; a separate from-scratch run is selectable. Keep private checkpoint files in your own Drive. The notebook resumes from the best saved weights with a fresh optimizer; latest weights are also written separately after each epoch.

The broader corpus recipe downloaded eleven public-domain books, with all validation books held out. The actual tokenized training split contained 878,074 input positions, 919 encoded rows and 95 validation rows. This is a first larger English-language experiment, not enough evidence of conversational competence. Historical science text is not a reliable source of current scientific facts.

On CPU, two tiny models initialized from identical float32 weights agreed with the native trainer on initial validation loss within 0.000001 for both dialogue and text objectives. A 10,738,816-parameter warm-start training smoke test processed 2,890 input positions, exported the checkpoint, and loaded it through Buddy's CLI. The CUDA path is untested until a GPU runtime is available. No GPU performance or production quality claim is made.

### First real GPU run (January 1, 2027)

On a free Tesla T4 (PyTorch 2.14.1 CUDA 13.0), three epochs processed 2,634,222 text input positions with observed throughput 23,237–25,103 tokens/second (including epoch evaluation). Held-out text loss decreased from 9.60394 to 4.54337. Three dialogue epochs each processed 106,187 input positions (58,428 supervised). Best held-out dialogue loss was 5.10665 in epoch 1; subsequent validation worsened to 5.45694 as training loss fell to 0.29700, a strong overfitting signal. On the 24 targeted multi-turn lexical checks, release scored 7, untrained context extension scored 10, and GPU-trained candidate scored 6. The trained candidate is not release-ready; no production model was changed.

### Human-annotated instruction corpus

The optional recipe `scripts/nano-human-dialogues.mjs` uses the publicly released [OpenAssistant/oasst1](https://huggingface.co/datasets/OpenAssistant/oasst1) human-generated, human-annotated conversation trees (Apache-2.0, pinned dataset revision fdf72ae0827c1cda404aff25b6603abec9e3399b). Use the official ready-message artifact `2023-04-12_oasst_ready.messages.jsonl.gz` (SHA-256 286a6e9a5a413b3272ae9c0b5a20d327983dea1c24342ae28cb244a6da65185c). This is training data, not third-party model weights. Keep the raw data outside the repository. Attribution and source hash are recorded in the output manifest.

The recipe retains reviewed English messages, rank-zero assistant branches when ranked, high quality/helpfulness, and privacy/safety-label filtering. It excludes likely private identifiers, model-identity contamination, and some high-risk topics; automated filters are imperfect, and this is an experimental training corpus rather than a verified safety dataset. It selects one conversation per tree, splits by whole tree hash, deduplicates normalized initial prompts, and uses Buddy's tokenizer to cap complete conversations at 1,900 positions. The initial run produced 596 training conversations (315,248 input positions, 92 multi-turn and 52 at least 1,000 positions) and 60 validation conversations (34,826 positions). Maximum training row: 1,798 positions.

```sh
curl -fL https://huggingface.co/datasets/OpenAssistant/oasst1/resolve/fdf72ae0827c1cda404aff25b6603abec9e3399b/2023-04-12_oasst_ready.messages.jsonl.gz -o ready.jsonl.gz
node scripts/nano-human-dialogues.mjs pretrained.json ready.jsonl.gz human-conversations.json
node scripts/nano-gpu-prepare.mjs pretrained.json human-conversations.json human.bin human-meta.json pretrained.f32
python python/train_nano_gpu.py human.bin human.f32 human-metrics.json --tokens 4096
node scripts/nano-gpu-export.mjs human-meta.json human.f32 human-metrics.json human.json
```

Evaluate against separate multi-turn generation checks, not validation loss alone, before considering any release.

### Human-only fine-tuning result

The second T4 run started from the text-pretrained checkpoint, ran two epochs over the 315,248-position human corpus (283,829 supervised tokens each epoch), and reduced independent human-dialogue validation loss from 5.56280 to 4.78171. Both epochs ran at about 29–30k input positions per second. However, the quantitative generation check was **0/24**, and manual inspection showed extreme repetitive, incoherent replies. This is not a releasable model. A lower held-out teacher-forced loss did not transfer to autoregressive conversational quality.

A separate conservative replay experiment uses the original extended 2,048-position Nano weights rather than the text-pretrained checkpoint, combines the original pilot's replay with the human dialogue corpus, deduplicates normalized openings with validation priority, and runs one epoch at learning rate 0.00003. The preparation script produced 1,798 training conversations, 75 validation conversations, 384,855 input positions, and 52 training sequences of at least 1,000 positions. The existing release and both previous experiments remain unchanged.

The conservative replay GPU run processed 384,855 input positions (323,577 supervised) in one epoch at 27,674 positions/second. Held-out mixed loss decreased from 9.50019 to 6.34450. It scored 6/24 on the same multi-turn generation probes: it recovered greetings and familiar factual answers, but failed personal fact recall and quickly repeated or drifted after follow-ups. It is not an improvement over the original release (7/24) or the untrained context extension (10/24). None of the experimental weights are promoted. These tests do not isolate model-size limitations from data limitations; the next meaningful experiment should compare a fresh, much more diverse pretraining corpus and a larger model, rather than repeat the same checkpoint fine-tuning.

### Fresh pretraining at larger corpus scale

This experiment keeps the 10,738,816-parameter architecture, 2,048 positions and Buddy's existing tokenizer for a controlled comparison, but initializes every model weight from scratch. No prior model weights are used. The [Cosmopedia-100k](https://huggingface.co/datasets/HuggingFaceTB/cosmopedia-100k) dataset (Apache-2.0, pinned revision 8fdb6dada238c1d46dd8cf61da2fb4f9c36f654d) consists of synthetic textbooks, articles and stories generated by Mixtral; it supplies training **text**, not third-party weights. It is not verified ground truth and automated filters are not a safety guarantee. Source parquet hashes: train-00000 fe285ca4164b581ccd268962027c7d100c2d2df35dab41784c8f92d08c51dce7; train-00001 187fbbe2b128a18d36733065456d0f68f0e331c4cb1943e1b369f087fae4db84.

The new streaming preparation tool accepts bounded JSONL documents, uses the existing Buddy tokenizer, deduplicates exact and normalized prefix matches, holds out entire documents, and writes the same native weight-compatible row stream without raising the normal inline source-size limit. It supports up to 100M positions subject to row-count and runtime constraints. Initial preparation produced approximately 10 million unique input positions and 200k separate validation positions, compared with 878,074 distinct input positions in the earlier book experiment. A 10k-position CPU smoke run validated the stream, fresh initialization, optimization, quantized export and CLI loading; the untrained pilot's repetitions are expected and not a quality claim. The trainer now reports progress and optionally saves partial checkpoints separately from validation-selected weights.

```sh
python scripts/nano-modern-text.py documents.jsonl train-00000.parquet train-00001.parquet
node scripts/nano-stream-prepare.mjs nano-2048-init.json documents.jsonl fresh.bin fresh-meta.json 10000000
python python/train_nano_gpu.py fresh.bin fresh.f32 fresh-metrics.json --fresh --tokens 4096 --log-every 100 --save-every 500
node scripts/nano-gpu-export.mjs fresh-meta.json fresh.f32 fresh-metrics.json fresh.json fresh
```

The next experiment should compare a larger architecture only after measuring the fresh base's language learning. A larger offline runtime needs its own phone memory and latency validation.

### Fresh 10M base experiment results

The fresh random-initialized base completed one epoch of 9,999,823 input positions on a Tesla T4. Observed throughput: 23,058.86 positions/second, 2,929 optimizer steps; held-out text loss decreased from 8.3088 to 3.9004. Three mixed conversational fine-tuning epochs each processed 384,855 input positions (323,577 supervised) at approximately 24.6–25.1k positions/second. The held-out dialogue loss fell from 4.42006 to 4.16124. Still, the trained model scored 0/24 on the independent lexical conversation probes; it generated syntactically plausible sentences but answered the wrong questions. No experimental weights are release-ready. Data quantity, diversity and model capacity need separate controlled experiments.

## Nano XL experimental architecture

This separate architecture has 30,072,448 parameters, 2,048 context positions, width 512, eight attention heads and eight transformer blocks; vocabulary remains 3,712 tokens. It keeps the Buddy decoder/weight layout and runs through the GPU trainer. The native BLAS trainer rejects this larger architecture explicitly. The separate XL WebAssembly decoder does not increase the legacy Nano engine's fixed memory allocation.

```sh
node bin/buddy.js check examples/nano/model-a-nano-xl.buddy
node scripts/nano-xl-vocab.mjs nano-base.json vocabulary-xl.json
node scripts/nano-stream-prepare.mjs vocabulary-xl.json documents.jsonl xl.bin xl-meta.json 30000000
python python/train_nano_gpu.py xl.bin xl.f32 xl-metrics.json --fresh --tokens 4096 --log-every 100 --save-every 500
node scripts/nano-gpu-export.mjs xl-meta.json xl.f32 xl-metrics.json xl.json fresh
```

Build the dedicated XL engine using Zig 0.14.1: `node scripts/build-chat.mjs --nano-xl`. The decoder unpacks directly into WebAssembly memory to avoid a duplicate full float32 weight array. Four-bit storage requires ~18.8 MB binary (~25.1 MB base64), excluding vocabulary and metadata; the full-precision inference memory and key/value cache are significantly larger than the quantized storage. Treat XL as an experimental desktop/GPU candidate until latency, peak memory, and battery behavior are measured on representative phones. A successful engine test is not an indication of conversational intelligence.

Architecture verification: 225 Node tests passed, none failed (seven optional skips); application build passed. The actual full XL WASM allocated 204,341,248 bytes (~195 MiB), 4-bit binary weights use 18,795,280 bytes. On the Dot Linux benchmark CPU using deterministic synthetic tensors, 128-position prefill took 896 ms, 32 generated steps took 249 ms, and the remainder of a 2,048-position prefill after 160 positions took 34.37 seconds. The full 2,048 positions were consumed successfully. These are single-machine synthetic-tensor timings, not an Android benchmark, and the long-prompt latency is a concern. XL remains experimental.
