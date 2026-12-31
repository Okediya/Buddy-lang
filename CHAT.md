# Train a chat model in Buddy Lang

[Talk to Model A](https://getbuddyai.app/model-a/) · [Training examples](examples/chat/model-a.buddy) · [Conversation logic](examples/chat/assistant.buddy) · [Download the weights](https://getbuddyai.app/model-a/weights.json)

Model A is a small English chat experiment. It learns from question and answer pairs, including examples where the answer is Buddy code. It starts with random weights. Try asking “What are model weights?”, “Explain a loop”, or “Why does it rain?” It can also generate a single sphere, box, cylinder or tree in nine colors. It often repeats training answers and can get unfamiliar questions wrong.

Open the page online once. When **Ready offline** appears, bookmark the exact address, including the trailing slash. Reopen it in the same browser profile. The browser stores the page and model locally. Clearing site data or browser storage eviction can remove them. The separate 3D playground and external links need a connection.

## Write your first model

Save this as `sprout.buddy`, or use [the example](examples/chat/tiny.buddy).

```text
chat "Sprout"
pair "hello" "Hi! Ask me about basil."
also "hi"
pair "where should i plant basil" "Pick a sunny spot."
also "does basil need sun"
pair "when should i water basil" "Water when the top layer of soil feels dry."
also "when should i water it"
```

The first line names the model. Each `pair` teaches a prompt and a reply. An `also` line adds another way to ask the previous question. Add several examples of each idea and keep some variations separate for testing. Use data you have permission to share. Models this small can memorize exact text.

Install Buddy Lang 0.6.1 with Node.js 22.13 or later. This release includes the retrained Model A, all 1,859 training examples and both C and WebAssembly builds of the chat engine. No Python, compiler, network service or GPU is needed after installation.

```sh
npm install buddy-lang@0.6.1
npx buddy check node_modules/buddy-lang/examples/chat/tiny.buddy
npx buddy train node_modules/buddy-lang/examples/chat/tiny.buddy > sprout.json
npx buddy ask sprout.json "when should i water basil"
npx buddy build sprout.json > sprout.html
```

For your own file, replace the example path with `sprout.buddy`. You can also try the included Model A weights immediately.

```sh
npx buddy ask node_modules/buddy-lang/model-a/weights.json "draw a blue ball"
```

Open `sprout.html` in a browser. It contains the model, tokenizer, inference code and a simple chat window in one file. It can work offline. You can also pipe `train` straight into `build -` to create an HTML file without keeping the JSON separately. Progress goes to stderr.

To make changes, edit the `.buddy` file, train again and rebuild the HTML. Each run starts from scratch. Conversations do not update the weights.

## Train Model A

After installing the package, use the bundled WebAssembly trainer to train a new copy. Keep the output in a separate file to preserve the original weights.

```sh
npx buddy train node_modules/buddy-lang/examples/chat/model-a.buddy > my-model-a.json
npx buddy ask my-model-a.json "make a yellow cube"
```

To use the same native CPU trainer we used for this release, add `--cpu`. This requires a C11 compiler named `cc`. The remaining commands run from a [Buddy Lang checkout](https://github.com/Okediya/Buddy-lang/tree/v0.6.1). Run `npm ci` once there to install build dependencies.

```sh
node bin/buddy.js train examples/chat/model-a.buddy --cpu > my-model-a.json
node bin/buddy.js ask my-model-a.json "make a yellow cube"
node bin/buddy.js build my-model-a.json > my-model-a.html
```

You should see `box at 0 1 0 color #ffcd32`. A seed helps reproduce a run, though results can vary between hardware, math libraries, compiler versions and engines. The checked-in [artifact](model-a/weights.json) lets everyone test the same weights.

The current Model A uses the following settings. Omitting the settings gives the smaller language defaults of width 64, 4 heads, 2 layers, 55 epochs, rate 0.003 and seed 17.

```text
chat "Model A" width 96 heads 4 layers 2 epochs 32 rate 0.0016 seed 17
```

| Setting | Meaning | Allowed values |
| --- | --- | --- |
| `width` | Numbers per token | 8–128, divisible by heads |
| `heads` | Parallel attention heads | 1–8 |
| `layers` | Transformer blocks | 1–4 |
| `epochs` | Passes through the examples | 1–200 |
| `rate` | Initial learning rate | 0.00001–0.1 |
| `seed` | Initial random seed | 0–2147483647 |

Buddy Lang 0.6.1 supports up to 2,048 prompts, 2,048 vocabulary entries including special tokens and 65,536 source characters. A question can be up to 320 characters and a reply up to 900. Together they must fit 94 tokens. Questions are normalized to lowercase Unicode words. Punctuation and case alone cannot distinguish questions. Replies split on whitespace and keep punctuation. Each reply token retains its preceding spaces.

## What Buddy runs

The compiler turns `chat` into a typed Buddy network and tokenized training rows. The current Model A expands to this network.

```text
network "Model A" tokens 96
embedding 1765 96
transformer 4 2
linear 1765
```

[Buddy’s C engine](src/chat/core.c) runs both training and inference. The npm package embeds WebAssembly SIMD builds for Node and browsers. They share code with the optional CPU executable. JavaScript parses Buddy source, tokenizes words, shuttles numeric data into the engine and handles files and the UI. The model and conversation logic are written in Buddy Lang.

During training, the engine starts with random weights and uses causal attention. Each prediction can use only the earlier tokens and the current input. Backpropagation computes gradients for the learned embeddings, positions, attention, feed-forward layers, normalization, biases and output projection. The loss covers the answer and end marker. The first three targets carry five times the weight. AdamW uses batches of up to 32 with gradient clipping and learning rate decay. The exported `buddy.chat.v1` JSON holds settings, vocabulary, network, loss history and 32-bit weights encoded as base64. Model files contain data only.

At inference time the engine caches keys and values while generating each answer. It chooses the highest scoring allowed token at each step. The original [JavaScript decoder](src/chat-inference.js) remains available for comparison and as a fallback when WebAssembly is unavailable. Existing v1 files trained with PyTorch work with the new engine.

### Choose an engine

| Command | Runtime |
| --- | --- |
| `buddy train file.buddy` | Bundled C engine compiled to WebAssembly SIMD |
| `buddy ask file.json "hi"` | Bundled WebAssembly, with automatic JS fallback |
| `buddy train file.buddy --cpu` | Compile and run the C source directly with a local C11 compiler named `cc` |
| `buddy ask file.json "hi" --cpu` | Run the same C inference engine directly |
| `buddy train file.buddy --torch` | Optional reference path using Python and PyTorch. Set `BUDDY_PYTHON` to the interpreter path. |

The direct CPU option compiles the packaged source in a temporary directory on each invocation. We tested it on Linux. Use the bundled build to avoid compilation. To rebuild both WebAssembly modules from source, use Zig 0.14.1 with `npm run build:chat-engine` and inspect the generated diff. Check `ask.engine` for the selected inference engine or choose `compileChat(model, {engine: 'wasm'})` or `{engine: 'js'}`. The synchronous `trainChat` function accepts source and an optional `{onEpoch}` callback. In browsers, run it in a Web Worker so training does not block the interface. Restrictive web applications must allow WebAssembly compilation for training.

```js
import { chatPlan, compileChat, trainChat } from 'buddy-lang/chat'
import { readFileSync } from 'node:fs'
const source = readFileSync('examples/chat/model-a.buddy', 'utf8')
console.log(chatPlan(source).network)
const ask = compileChat(JSON.parse(readFileSync('model-a/weights.json', 'utf8')))
console.log(ask.engine, ask('draw a blue ball'))
const sprout = trainChat(readFileSync('examples/chat/tiny.buddy', 'utf8'))
console.log(compileChat(sprout)('hi'))
```

The low-level `ask` function drops unknown words. Its `coverage` reports the fraction recognized. The `confidence` field is the lowest selected-token probability, including the end marker. It does not measure factual correctness. Check `complete` and validate any generated code before use.

## How the site handles conversation

[The Buddy app](examples/chat/assistant.buddy) manages greetings by name, topic follow-ups and shape edits through local [host functions](model-a/session.js). Try “Draw a blue ball” followed by “Make it red”. When the model generates a recognized object line, the app adds a world header and links to the playground. The model itself receives one prompt at a time. The site labels app replies separately. The [local calculator](model-a/arithmetic.js) handles short arithmetic expressions like `15% of 260` and labels the result **Calculator**.

The web app builds a [search index](model-a/questions.js) of the training questions. It checks for common variations in wording and spelling, then sends a matching prompt to the model. The model still generates each token of the reply. Supported color and shape combinations go directly to the decoder. Prompts for generation are limited to 32 words after cleanup. If the app cannot match a question, it may offer a shorter one to tap. It also declines incomplete or low-confidence answers. The app can still match the wrong question or decline a useful one. The CLI and standalone HTML use the model directly and skip these site features.

The site keeps messages in the current tab. Reloading or starting a new chat clears the conversation. Dictation requires browser support for on-device English speech recognition and may require installing a language pack. Read-aloud requires a local English voice. Text chat works independently.

Run `npm run model-a` to build the full site into `site-dist/model-a/`. Serve the folder under `/model-a/` on HTTPS or localhost for offline caching. The generic HTML export only includes single-turn chat.

## What we tested

We trained the current model from scratch for 32 passes with the native CPU trainer. It has 573,541 learned parameters. Its 1,859 examples come from 223 `pair` statements plus alternative questions written with `also`. Many examples teach the same reply. This is a small English model that often repeats the examples. It does not learn from your chat.

We compared the [previous model and app](https://github.com/Okediya/Buddy-lang/tree/v0.6.0) with this version using the same [wording checks](tests/model-a-prompts.mjs). The exact prompts are absent from the training set. We used the 40 development prompts to guide the work and wrote the 20 harder prompts separately. These small sets help us compare versions. They cannot predict general conversation quality.

| Prompts with an expected term in the reply | Previous model alone | New model alone | Previous app | New app |
| --- | ---: | ---: | ---: | ---: |
| Development questions | 13/40 | 35/40 | 2/40 | 38/40 |
| Harder phrasing | 5/20 | 10/20 | 2/20 | 7/20 |

[The test](tests/model-a.test.js) resets the conversation for each question and checks the first reply with a regular expression. A match can be misleading and a correct paraphrase can miss. Declines and related-question suggestions count as misses. The raw model drops unfamiliar words and sometimes guesses. The app is more cautious. It declined all ten unsupported requests we checked.

We also withheld every example of a blue sphere, yellow box, orange cylinder and pink tree. The [drawing test](tests/chat.test.js) tries two names and six prompt templates per combination, checks that the expected lines were absent during training, and parses the generated scenes. All 48 decoded correctly. This only tests recombining familiar objects and colors. The [original PyTorch weights](https://github.com/Okediya/Buddy-lang/blob/48b31e50caf3e50b8db3cfde1d35d8b5276808bb/model-a/weights.json) remain available for comparison.

This command runs just the conversation checks and prints both scores.

```sh
node --test tests/model-a.test.js
```

Run `npm test` for the language, finite-difference gradient and model checks. Use `BUDDY_TEST_CC=1 npm test` to include direct CPU compilation and weight interoperability. Run `npm run test:chat` with Chromium installed to test the website online, after a browser restart with the origin stopped, and after an offline reload. Set `CHROMIUM` to your browser executable if it is outside `/usr/bin/chromium`.
