# Train a chat model in Buddy Lang

[Talk to Model A](https://getbuddyai.app/model-a/) · [Training examples](examples/chat/model-a.buddy) · [Conversation logic](examples/chat/assistant.buddy) · [Download the weights](https://getbuddyai.app/model-a/weights.json)

Model A is a small English chat experiment. It learns from question and answer pairs, including examples where the answer is Buddy code. It starts with random weights. It can talk about a few topics and generate a single sphere, box, cylinder or tree in nine colors. It often repeats training answers and can get unfamiliar questions wrong.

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

Use the GitHub checkout for these new commands. They are newer than npm 0.5.0. With Node.js 22.13 or later, run the following in a terminal.

```sh
git clone https://github.com/Okediya/Buddy-lang.git
cd Buddy-lang
npm ci
node bin/buddy.js check examples/chat/tiny.buddy
node bin/buddy.js ask model-a/weights.json "draw a blue ball"
```

To train, install Python and PyTorch in a virtual environment. We tested on CPU with Python 3.12 and PyTorch 2.8.0. The commands below are for macOS and Linux. On Windows, set `BUDDY_PYTHON` to the path of your environment’s Python executable.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
export BUDDY_PYTHON="$PWD/.venv/bin/python"
node bin/buddy.js train examples/chat/tiny.buddy > sprout.json
node bin/buddy.js ask sprout.json "when should i water basil"
node bin/buddy.js build sprout.json > sprout.html
```

Open `sprout.html` in a browser. It contains the model, tokenizer, inference code and a simple chat window in one file. It can work offline. You can also pipe `train` straight into `build -` to create an HTML file without keeping the JSON separately. Progress goes to stderr.

To make changes, edit the `.buddy` file, train again and rebuild the HTML. Each run starts from scratch. Conversations do not update the weights.

## Train Model A

```sh
node bin/buddy.js train examples/chat/model-a.buddy > my-model-a.json
node bin/buddy.js ask my-model-a.json "make a yellow cube"
node bin/buddy.js build my-model-a.json > my-model-a.html
```

You should see `box at 0 1 0 color #ffcd32`. A seed helps reproduce a run, though results can vary with PyTorch versions and hardware. The checked-in [artifact](model-a/weights.json) lets everyone test the same weights.

The optional full header shows every setting in order. Omitting all settings selects these defaults.

```text
chat "Model A" width 64 heads 4 layers 2 epochs 55 rate 0.003 seed 17
```

| Setting | Meaning | Allowed values |
| --- | --- | --- |
| `width` | Numbers per token | 8–128, divisible by heads |
| `heads` | Parallel attention heads | 1–8 |
| `layers` | Transformer blocks | 1–4 |
| `epochs` | Passes through the examples | 1–200 |
| `rate` | Initial learning rate | 0.00001–0.1 |
| `seed` | Initial random seed | 0–2147483647 |

Use up to 768 prompts, 2,048 vocabulary entries including special tokens and 65,536 source characters. A question can be up to 320 characters and a reply up to 900. Together they must fit 94 tokens. Questions are normalized to lowercase Unicode words. Punctuation and case alone cannot distinguish questions. Replies split on whitespace and keep punctuation. Each reply token retains its preceding spaces.

## What Buddy runs

The compiler turns `chat` into a typed Buddy network and tokenized training rows. The current Model A expands to this network.

```text
network "Model A" tokens 96
embedding 598 64
transformer 4 2
linear 598
```

[The trainer](python/train_chat.py) builds this architecture through [Buddy’s PyTorch backend](python/buddy_torch.py). It uses causal attention and trains on reply tokens plus the end marker. The first three targets have five times the loss weight. AdamW uses batches of up to 32, gradient clipping and a decaying learning rate. The exported `buddy.chat.v1` JSON holds settings, vocabulary, network, loss history and 32-bit weights encoded as base64. It contains no Python objects or executable code.

[The JavaScript runtime](src/chat-inference.js) runs the same layers in Node or a browser. It caches keys and values while generating each answer and chooses the highest scoring allowed token at each step. No model provider, API key or additional pretrained model is used. The training program and conversation state are Buddy code. The compiler, training backend, inference engine and browser interface use JavaScript and Python.

```js
import { chatPlan, compileChat } from 'buddy-lang/chat'
import { readFileSync } from 'node:fs'
const source = readFileSync('examples/chat/model-a.buddy', 'utf8')
console.log(chatPlan(source).network)
const ask = compileChat(JSON.parse(readFileSync('model-a/weights.json', 'utf8')))
console.log(ask('draw a blue ball'))
```

The low-level `ask` function drops unknown words. Its `coverage` reports the fraction recognized. The `confidence` field is the lowest selected-token probability, including the end marker. It does not measure factual correctness. Check `complete` and validate any generated code before use.

## How the site handles conversation

[The Buddy app](examples/chat/assistant.buddy) manages greetings by name, topic follow-ups and shape edits through local [host functions](model-a/session.js). Try “Draw a blue ball” followed by “Make it red”. When the model generates a recognized object line, the app adds a world header and links to the playground. The model itself receives one prompt at a time. The site labels app replies separately, limits prompts to 24 words and declines incomplete, low-confidence or unfamiliar prompts. These checks can miss mistakes.

The site keeps messages in the current tab. Reloading or starting a new chat clears the conversation. Dictation requires browser support for on-device English speech recognition and may require installing a language pack. Read-aloud requires a local English voice. Text chat works independently.

Run `npm run model-a` to build the full site into `site-dist/model-a/`. Serve the folder under `/model-a/` on HTTPS or localhost for offline caching. The generic HTML export only includes single-turn chat.

## What we tested

Model A has 183,254 parameters and trains on 751 examples. We withheld every training example of a blue sphere, yellow box, orange cylinder and pink tree. [The test](tests/chat.test.js) checks two names and six prompt templates for each combination, verifies that the target object lines were absent from training and parses each generated scene. The checked-in model matched all 48. This is a narrow test of recombining known shapes and colors. It provides no estimate of general conversation quality.

Run `npm test` for the language and model checks. Run `npm run test:chat` with Chromium installed to test the website online, after a browser restart with the origin stopped, and after an offline reload. Set `CHROMIUM` to your browser executable if it is outside `/usr/bin/chromium`.
