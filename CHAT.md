# Train a chat model in Buddy Lang

For the separate 10-million-parameter causal transformer, see [Model A Nano](NANO.md). This guide covers the smaller chat models and the Model A web app.

[Talk to Model A](https://getbuddyai.app/model-a/) · [Training examples](examples/chat/model-a.buddy) · [Conversation logic](examples/chat/assistant.buddy) · [Download the weights](https://getbuddyai.app/model-a/weights.json)

Model A is a small English chat experiment. It learns from question and answer pairs, including examples where the answer is Buddy code. It starts with random weights. Try asking “What are model weights?”, “Explain a loop”, or “Why does it rain?” It can also generate a single sphere, box, cylinder or tree in nine colors. It often repeats training answers and can get unfamiliar questions wrong.

Open the page online once. When **Ready offline** appears, bookmark the exact address, including the trailing slash. Reopen it in the same browser profile. The browser stores the page and model locally. Clearing site data or browser storage eviction can remove them. The separate 3D playground and external links need a connection.

### Facts, follow-ups and Web answers

If your browser still shows the old “Try a shorter question” message, open [the update link](https://getbuddyai.app/model-a/latest/) while connected. This path sits outside the versioned cache so it can check the service worker before opening a new chat. You can leave your current chat open in its own tab.

Try “Who is Elon Musk?”, “Really?” and “When was he born?” The [Buddy reference file](examples/chat/knowledge.buddy) contains short, hand-written profiles and dated facts. The app handles a request for confirmation before removing filler words. It keeps the subject for follow-ups in this chat. “Really?” can produce a supporting detail or ask which claim to check. A follow-up alone does not independently verify a fact.

For another example, ask “Is a whale a mammal?” The [reference reader](model-a/knowledge.js) looks for a path from a word sense to successively broader categories in WordNet. It also uses names and phrases for queries like “Who was Marie Curie?” and “Where is Lagos?” No path means the reference is inconclusive. The data is from WordNet 3.0, which dates to 2006. Some entries are ambiguous or outdated.

**Web is on by default.** Try “What is Perplexity AI?” or “Who wrote Pride and Prejudice?” The [Buddy program](examples/chat/assistant.buddy) flags questions for checking even when it can answer locally. The [browser reader](model-a/sources.js) filters the current turn, checks connectivity and respects your Web preference. If Model A has a local answer, it shows it immediately and adds related references as they arrive. If the question was unresolved, it uses a matching excerpt or a short answer derived from it. A Wikipedia introduction can stream before the final result. Follow-ups such as “Really?” and “When was it founded?” can use the current passage locally.

| Question | Services checked |
| --- | --- |
| “Who is Elon Musk?” | Wikipedia and DuckDuckGo Instant Answers |
| “Who wrote Pride and Prejudice?” | Wikipedia and Open Library |
| “Who wrote the paper A Mathematical Theory of Communication?” | Wikipedia and Crossref |
| “Define glacier” | Wikipedia and Free Dictionary |

This is a limited set of public reference services. DuckDuckGo Instant Answers only returns summaries for some queries. A summary attributed to Wikipedia counts as the same source. Each check has a 6.5 second deadline. Title matching reduces unrelated results, but a related page does not verify every claim. Open the source to check its details. Services can be unavailable or out of date. Live prices, weather and arbitrary website browsing are outside the reader’s scope.

**For private questions, turn off the globe before sending.** The browser remembers the Web preference when local storage is available. Searches pause while offline or while text is attached. For “When was Ada Lovelace born?” the search term is “Ada Lovelace”. The selected services receive your IP address and the extracted topic, which can include most of a short question. Requests omit credentials, referrers, earlier messages, saved notes and attachments. The filter can miss sensitive information. Site update checks are separate.

**Learning on this device** is on by default. The [local reference store](model-a/learning.js) remembers up to 64 exact title matches or dismissals for 30 days. It keeps the published title, source, citation identifier when needed, category, date and excerpt. It does not save the conversation or the original question. An online question still triggers a new check. A result marked **Saved** with a date is a prior match, available even when offline or when Web is off.

* Choose **Helpful** or **Not relevant** to adjust how the browser ranks matching sources for that type of question. Each service starts with one positive and one negative vote. Future scores use the difference between positive and negative votes divided by the total, doubled and added to the source preference. A negative vote also dismisses that exact title from that service and removes its saved excerpt.
* Open settings to review **Saved topics**, remove one, turn off **Learn from web answers** to pause saving and reuse, or **Clear saved results and ratings**. Ratings stay in this browser until cleared. Starting a new chat clears the conversation and current passage. It leaves the separate reference store intact. If storage is unavailable, changes last only for this tab.
* A source can be wrong. Neither the text of a page nor a vote updates the transformer weights. Remote answers are handled as plain text. No chat history or feedback is sent to a training server.

### Offline world knowledge

Model A includes a [world reference](model-a/atlas-v1.bin) after the first successful load. Chatting with it takes no account, API key or additional setup. Wait for **Ready offline** before disconnecting.

| Source | Included records | Try asking |
| --- | ---: | --- |
| Pantheon 2025 | 122,949 public biographies | “Who is Usain Bolt?” then “Where was he born?” |
| GeoNames | 34,306 populated places | “Where is Lagos?” then choose a match by number |
| GeoNames | 250 countries and territories | “Which country is larger, Chad or Nigeria?” then “Which country has a larger population, Chad or Nigeria?” |
| PubChem | 118 elements | “What is the symbol for gold?” then “How many protons does it have?” |

The public app identifies the reference under the reply. The [source notice](model-a/atlas-sources.txt) describes each adaptation. The biography data is CC BY-SA 4.0 and the geography data is CC BY 4.0. The software license is separate. All records are stored in one gzip-compressed JSON collection. The installer checks its digest before reuse. It contains no user messages.

**What the model learns.** The [Buddy program](examples/chat/atlas.buddy) contains 252 example questions and answer patterns. The training script starts with random weights, runs 44 passes and compresses the 83,462 parameters to six bits each. The model reproduced 252 of 252 training targets. That result measures training recall. It does not measure factual accuracy or general intelligence.

**Where the facts come from.** The [local reader](model-a/atlas.js) matches a name in the reference and supplies the type of record in its place. The transformer can then turn “where was person born” into `@name was born in @place.` The reader checks the predicted pattern and available fields, inserts the name and place, and handles dates, units and comparisons. With two different people, “Who was born first?” uses both dates. When a name has several matching records, the app can offer a numbered choice. New chat clears the selection.

**Limits.** The 157,623 records are lookup data. A biography usually has one occupation, a birth date or year, a place and sometimes a date of death. A birthplace is not proof of nationality. Year-only dates and missing fields restrict age calculations. Ancient dates can be disputed. A missing death date cannot establish whether someone is alive. Place names and populations can refer to different geographic boundaries or years. This snapshot does not track personal whereabouts or live events. An unknown question can still fall through to Web when enabled.

**Reproduce the model and tests** from a checkout with Node.js 22.13 or newer.

```sh
node bin/buddy.js check examples/chat/atlas.buddy
npm run train:atlas
node --test tests/atlas.test.js
npm run test:chat
```

The [automated checks](tests/atlas.test.js) query all 118 element names, numbers and symbols and all 244 capital entries in this snapshot. They check agreement with the bundled data. They also exercise ambiguous names, withheld details, unfamiliar wording and comparisons.

To rebuild the data, put the five original downloads from the source notice into a directory as `people.bz2`, `cities.zip`, `countries.txt`, `regions.txt` and `elements.json`. Run `python3 scripts/pack-atlas.py DIRECTORY` from the repository root. The script verifies the input hashes and stops if an upstream file has changed. Review changed fields, dates, licensing and tests before accepting new hashes. The checked-in compressed collection is ready to use without Python. Run `npm run model-a` to build the offline app.

### Train the answer model

From the repository root with Node.js 22.13 or newer, run the following commands.

```sh
node bin/buddy.js check examples/chat/answers.buddy
npm run train:answers
node --test tests/grounded-answers.test.js
```

The [training script](scripts/train-answers.mjs) trains a 71,337-parameter transformer from scratch on 308 [Buddy examples](examples/chat/answers.buddy) for 32 passes and saves six-bit weights. It reproduced all 308 training targets after compression. These are training examples. The separate tests cover new wordings, imaginary names, missing evidence, and birthdays before and after a given date.

Try “Talia was born on 19 May 1988 in Lagos. Where was she born?” The [reader](model-a/answers.js) identifies the name, date and place. It passes the question and the names of the available fields to the local transformer. The transformer predicts words and placeholders such as `@name was born in @place @birth.` The reader checks each clause, fills in the fields, and calculates ages using complete dates and the device clock. Names and dates can be new to the model. The same reader works with a short single-statement attachment or a supported Wikipedia introduction. For a web answer, open **Source excerpt** to compare the original text with the generated answer.

The model has a limited set of sentence patterns. It can miss a date, mistake a subject or lack the facts to answer. When it cannot validate a generated web answer, the app can show the original excerpt. This remains a small experiment in answering from evidence, with limited reasoning and open-ended dialogue.

### Ask about something new

On [Model A](https://getbuddyai.app/model-a/), press **Add text** (the paperclip on a phone). Paste notes or open a UTF-8 text file, then choose **Use text**. Try these two lines.

```text
The Juniper workshop begins on Saturday at 9 am.
The Juniper workshop costs 18 euros.
```

Ask “When does the Juniper workshop start?” and then “How much does it cost?” You should see the relevant sentences with their line numbers. **Summarize** picks up to three sentences in their original order. Remove the attachment to return to general chat. This works offline and uses only the selected text. Avoid sensitive information on shared devices.

In a normal chat, try “Remember that my bicycle is violet.” Then ask “What color is my bicycle?” The Buddy program keeps recent facts you explicitly mark and simple relationship statements it recognizes, up to 3,000 characters in this chat. “Show my notes” lists them and “Forget my notes” clears that memory. Previous messages remain visible until you start a new chat or reload. Both actions clear facts and remove the attachment. This never updates the weights.

## Explore word meanings

English loads automatically in [Model A](https://getbuddyai.app/model-a/). Try “Define lighthouse” or “What does pupil mean in a human eye?” The [pretraining guide](PRETRAIN.md) explains the 76,883 dictionary entries, how the app ranks meanings and where it makes mistakes.

Select **Word meanings** on [Model A](https://getbuddyai.app/model-a/). Ask “What does bank mean?” The app asks for context. Try “I deposited money at the bank.” Then try “I sat on the bank of a river.” You can also ask in a single message, such as “What does bat mean in baseball?”

The experiment covers 38 meanings of 16 English words. Try **bank, bark, bat, cell, crane, date, key, light, match, model, mouse, pitch, python, spring, train** or **wave**. There are other meanings even for these words. You may get a clarification or a wrong answer.

**Teach a word** tries a different feature. Type “Zavi means a tiny blue robot.” Ask “What does Zavi mean?” Type a new definition to replace the old one. You can also teach a one-word synonym like “Vorel means river” and ask “What does bank mean in ‘Beside the Vorel’?” The app keeps these notes in the current chat and never trains on your messages. “Forget my notes” removes definitions and other saved facts. New chat and reload clear the conversation.

### How the context model works

The [training program](examples/chat/context.buddy) defines a separate 120,260-parameter transformer with two layers and four attention heads. We trained it from scratch with the bundled C engine for 32 passes on 1,668 prompts. The [training script](scripts/train-context.mjs) combines [word meanings and clues](scripts/context-data.mjs) with [example sentences](scripts/context-examples.mjs) and short variations. Each input uses the target word followed by a colon and context. The model predicts a definition one token at a time.

The [web reader](model-a/context.js) detects a word question and looks for familiar clues. It checks the model's predictions on individual clues and the sentence. It accepts only complete answers on the list of supported meanings for that word, with a minimum token probability of 0.8. It can use agreeing clues when the sentence alone gives an uncertain prediction. When confident results disagree or the reader lacks evidence, it asks for an example. The suggested sentences also appear in training. The [Buddy app](examples/chat/assistant.buddy) tracks the current word for follow-ups and clears it when the topic changes. Attached text stays separate.

Try the raw model from this checkout with Node.js 22.13 or newer.

```sh
node bin/buddy.js ask model-a/context.json "bank: river"
node bin/buddy.js ask model-a/context.json "bank: money"
node bin/buddy.js check examples/chat/context.buddy
node bin/buddy.js train examples/chat/context.buddy > my-context.json
node bin/buddy.js compact my-context.json 6 > my-small-context.json
node bin/buddy.js build my-small-context.json > context.html
```

The CLI and standalone page expect the training prompt format. Only the web app handles follow-ups and clarification. To regenerate the Buddy source and the six-bit checkpoint together, run `npm run train:context`. The app settings include the [source](https://getbuddyai.app/model-a/context.buddy) and [weights](https://getbuddyai.app/model-a/context.json).

### What the context tests found

We compared two checkpoints during development. The first trained on 1,554 examples. The second used 1,668, including more natural sentences. On the 38 development sentences, raw exact matches fell from 22 to 21 while the app improved from 33 to 35. We chose the second checkpoint for the app. It also reproduced 1,664 of its 1,668 training replies after compression.

| Sentences | Raw exact definitions | App exact definitions | App asked for context | App missed the word question |
| --- | ---: | ---: | ---: | ---: |
| 38 used in development, one per meaning | 21 | 35 | 1 | 2 |
| 10 harder sentences with unfamiliar clues | 1 | 0 | 10 | 0 |
| 16 new sentences written after model selection | 8 | 10 | 4 | 2 |

The [evaluation](tests/context.test.js) checks each [sentence](tests/context-prompts.mjs) against a specific definition. The raw model gets the target word and a lowercased sentence in its training format. The app first receives a question about the word and then the sentence as a follow-up. A missed question means the app routed the follow-up elsewhere. These examples use known target words and often reuse familiar clues. They give a narrow picture of performance. They do not establish general language understanding. Run `BUDDY_AUDIT_CHAT=1 node --test tests/context.test.js` to include the training replay.

## Connect facts offline

Open [Model A](https://getbuddyai.app/model-a/) and choose **Connect facts**. The app asks “Kira is faster than Ana. Drew is slower than Ana. Who is the fastest?” It answers **Kira** and quotes both statements. Ask “Who is the slowest?” and it uses the same facts to answer **Drew**. You can change the names or try these in a new chat.

| Try this | Expected answer |
|---|---|
| The badge is in the bag. The bag is inside the locker. Is the badge inside the locker? | Yes |
| Luna is a finch. All finches are birds. All birds have wings. Does Luna have wings? | Yes |
| Jo is older than Sam. Lee is older than Sam. Who is the oldest? | There is too little information to compare Jo and Lee. |
| Jo is older than Sam. Sam is older than Jo. Who is the youngest? | The facts conflict. |

Give statements separately to save them as chat notes. Facts inside a question carry into follow-up questions until you supply another set or leave that topic. With **Add text**, the app uses the attached text alone and cites the line numbers. Remove the attachment to use chat notes again.

### What the second model learns

The [Buddy app](examples/chat/assistant.buddy) manages conversation state. A local [JavaScript reader](model-a/relations.js) recognizes a limited set of English phrases for comparisons, order, location, categories and traits. It represents each fact as an arrow and searches for paths between the things you asked about. For example, “Drew is slower than Ana” gives an arrow from Ana to Drew on the speed graph. Height and age use separate graphs.

The [Buddy model](examples/ml/relations.buddy) receives only the directions along each candidate path. Each of six slots has two numbers. `1 0` follows an arrow, `0 1` goes against it and `0 0` leaves a slot empty. Six hidden ReLU units and three output scores give 99 trainable parameters. The model predicts forward, reverse or inconclusive. The reader rejects low scores, checks for contradictions and quotes the facts behind an answer. The original 573,541-parameter chat model stays unchanged.

The reader can miss facts or misread unfamiliar wording. Use short sentences, explicit names and one relationship per statement. It limits each path to six links and each graph to 64 facts, with a smaller search budget for questions like “Who is tallest?” Check the quoted evidence before relying on an answer. The web app and this checkout include the reader. The npm 0.6.1 chat command runs the original model alone.

### Reproduce the experiment

From the repository root, use Node.js 22.13 or newer. The [downloadable training file](https://getbuddyai.app/model-a/relations.buddy) is also available in the app settings.

```sh
node bin/buddy.js check examples/ml/relations.buddy
node bin/buddy.js run examples/ml/relations.buddy
node bin/buddy.js train examples/ml/relations.buddy > my-relations.json
node --test tests/relations.test.js
```

To regenerate both the examples and the [bundled weights](model-a/relations.json), run `npm run train:relations`. The [generator](scripts/train-relations.mjs) labels each path by following its arrows. Buddy trains from seed 17 for 500 epochs on 232 patterns with one to three links. The [tests](tests/relations.test.js) confirm that removing the evaluation rows leaves the trained weights unchanged.

The model classified all 496 longer patterns correctly, including 452 inconclusive paths and 22 in each direction. We compared architectures on these patterns during development. A separate check passed 72 generated English questions with shuffled statements across eight relationships, split evenly among yes, no and insufficient evidence. These checks cover a small, controlled task. They do not measure understanding of arbitrary conversation.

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

## Train with byte pairs

In the current checkout, add `tokenizer bytepair` and the maximum number of merges to a chat header. The original tokenizer remains the default for existing programs. The npm 0.6.1 release predates this option.

```text
chat "Greetings" width 16 heads 2 layers 1 epochs 100 rate 0.006 seed 17 tokenizer bytepair 64
pair "Hello?" "Hi!"
also "hello"
pair "👋" "🌍"
```

The [tokenizer](src/chat/bytepair.js) starts with all 256 UTF-8 bytes. It repeatedly joins common pairs within words, punctuation or whitespace. It learns up to 766 merges from the training prompts and replies. Omitting other settings is valid, as in `chat "Greetings" tokenizer bytepair 64`. Zero merges gives a byte-only model. The same merge rules apply to inputs and replies, which use separate embedding IDs. Two banks of 1,022 tokens and four special tokens fit the current vocabulary limit.

Case, punctuation, spaces and accents survive encoding. Valid Unicode strings can be represented even if none of their words appeared in training. Small models can still invent confident answers. A coverage of 1 means the input was encoded in full. It says nothing about the model's understanding. A training pair still has a 94-token budget. Unfamiliar text can take several tokens per character. Invalid generated UTF-8 is marked incomplete.

```js
import { bytePairCodec, trainBytePair } from 'buddy-lang/chat'
const vocab = trainBytePair(['train', 'trained', 'training'], 64)
const codec = bytePairCodec(vocab)
const ids = codec.encode('Yorùbá · 東京 👋')
console.log(codec.decode(ids))
```

The new formats are `buddy.chat.bpe.v1` and `buddy.chat.bpe.q1`. The first 256 vocabulary entries are hexadecimal byte values. Each following entry records the two earlier token IDs joined by a colon, in merge order. Both installed C runtimes and the JavaScript decoder consume the same IDs. A word-based checkpoint needs retraining before it can use byte pairs.

## What Buddy runs

The compiler turns `chat` into a typed Buddy network and tokenized training rows. The current Model A expands to this network.

```text
network "Model A" tokens 96
embedding 1765 96
transformer 4 2
linear 1765
```

[Buddy’s C engine](src/chat/core.c) runs both training and inference. The npm package embeds WebAssembly SIMD builds for Node and browsers. They share code with the optional CPU executable. JavaScript parses Buddy source, tokenizes words, shuttles numeric data into the engine and handles files and the UI. Buddy Lang defines the models, their training examples and the app’s state and event flow. JavaScript host functions handle tasks such as matching questions and looking up dictionary entries.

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

## Make an offline model smaller

The [compact model](https://getbuddyai.app/model-a/compact.json) and the commands below require the current GitHub checkout. The published 0.6.1 CLI uses full precision. Existing downloads at [weights.json](https://getbuddyai.app/model-a/weights.json) still work with it. You can use the web app without installing anything.

```sh
node bin/buddy.js compact model-a/weights.json 6 > small.json
node bin/buddy.js ask small.json "Explain inference"
node bin/buddy.js build small.json > small.html
```

The [encoder](src/chat/quantize.js) accepts full-precision `buddy.chat.v1` artifacts, groups 32 numbers at a time, and stores integer codes with a shared scale. The new `buddy.chat.q1` format supports 4, 6 (default) or 8 bits per code. The JavaScript equivalent is `compactChat(model, 6)` from `buddy-lang/chat`. Both decoders and `ask --cpu` expand weights to 32-bit floats on load. This saves storage. Working memory still includes the expanded model. Keep the original file for new exports and check quality on your own queries.

The site's main chat weights file shrank from 3,075,988 bytes to 686,273 bytes. The app builds its search indexes from the cached Buddy training file to avoid shipping a duplicate question list. The 6-bit version matched all 1,859 training replies and all 48 drawing prompts. The 4-bit version missed one training reply and lost some wording checks. Run `BUDDY_AUDIT_CHAT=1 npm test` to include the full replay.

The [service worker](model-a/sw.js) stores the six six-bit weight arrays as raw bytes and compresses the Buddy programs where supported. The [browser test](tests/chat.mjs) compares the reconstructed files byte for byte. Chromium cached about 10.5 MB of response bodies, including 4,397,512 bytes of English data, 1,862,262 bytes of noun relationships and 3,006,055 bytes of world facts. The app, sources and models together use about 1.23 MB of this cache. Browser metadata, initial network transfer and working memory are separate. The full-precision chat download is available online.

The browser checks this site's service worker on startup. The app requests update checks on reconnect and periodically while visible, with an hourly interval. You can also select **Check for updates** in settings. A release supplies hashes for the assets over HTTPS. The browser verifies the new files before replacing the working cache. An interrupted or mismatched update leaves the previous release available. A new version takes effect when you start a new chat or reload. The site never submits your conversations for training. Updates install published versions independently of optional web queries.

## Use Buddy programs as training data

Try “Explain photosynthesis”, “Put that in simpler words”, “Give me a real life example” and “What about the Moon?” For code, try “Explain a loop” followed by “Show me the code”. The current subject belongs to this chat. Starting a new chat or switching to attached text clears it.

* [dialogue.buddy](examples/chat/dialogue.buddy) contains 846 labeled turns. A 113,047-parameter transformer learns whether a message asks for an example, a simpler explanation, a correction or another action. The app checks how much of the message the model recognized and looks for supporting words. [lessons.buddy](examples/chat/lessons.buddy) supplies curated replies. These are retrieved examples and short explanations. They do not come from a general-purpose language model.
* [lesson-code.mjs](scripts/lesson-code.mjs) reads eight complete public programs, checks them and builds [code.buddy](https://getbuddyai.app/model-a/code.buddy). Each training pair connects a prompt to the exact source. An escaped newline (`\n`) inside a quoted chat reply lets one line of training data represent a multiline program. Question labels still use printable characters.
* A 33,261-parameter transformer learns 18 prompts for these programs. All 18 reproduce the checked source exactly after six-bit quantization. This tests memorization of eight programs. It says nothing about the model's ability to invent new working programs. Before showing these replies the app checks for an exact match to the reviewed source. It never runs the output. The original colored-shape generator is a separate feature.

Use the current checkout with Node.js and installed dependencies. The training command rewrites the two compact checkpoints. The build checks that their training data still matches. To add a program, edit the list in the dataset builder and keep each training pair within the chat limits.

```sh
node scripts/train-dialogue.mjs
npm run model-a
node bin/buddy.js check site-dist/model-a/code.buddy
node bin/buddy.js ask model-a/code.json "code loop"
node --test tests/dialogue.test.js
```

The initial [development conversations](tests/dialogue.test.js) matched the expected words on 4 of 25 turns before this work, with English already loaded. A second probe initially matched 7 of 16 turns. We used both sets during development and now match 25 of 25 and 16 of 16. These are regression checks. They do not estimate accuracy on new questions.

We expanded the conversation model from 345 to 846 examples and retrained it from scratch for 42 epochs. The app now keeps the topic when someone says thanks, follows corrections, and can carry a question like “Where was he born?” over to a new name. The [35-turn conversation check](tests/conversation-cases.mjs) went from 8 to 35 matching turns. The older 20 follow-ups went from 13 to 20. We used those examples to improve matching and responses. These scores check continuity and expected words on known cases. They do not measure general conversation quality.

## How the site handles conversation

[The Buddy app](examples/chat/assistant.buddy) manages greetings by name, topic follow-ups and shape edits through local [host functions](model-a/session.js). Try “Draw a blue ball” followed by “Make it red”. When the model generates a recognized object line, the app adds a world header and links to the playground. The model itself receives one prompt at a time. The site labels app replies separately. The [local calculator](model-a/arithmetic.js) handles short arithmetic expressions like `15% of 260` and labels the result **Calculator**.

The web app [matches questions](model-a/questions.js) using common word forms and spelling variants. A [topic index](model-a/meaning.js) links words in training questions and replies to possible prompts. It can find a subject using clues, such as the words “plants” and “sugar”. For some unfamiliar prompts the app also checks whether the raw model and a matching topic independently produce the same answer. A comparison such as “CPU vs GPU” can call the model twice and show both definitions. The matching logic is a feature of the app. The transformer still sees a single prompt at a time. The CLI and standalone HTML use the model directly.

Prompts for model generation are limited to 32 words after cleanup. The app can still pick a poor match, miss an answer or produce an incorrect one. When automatic lookup is unavailable or unsuccessful, the app may suggest a related question. The separate [text reader](src/chat/reading.js) accepts up to 100,000 characters and 5,000 sentence fragments. It uses word forms, a small English synonym list, weighted term matching and the previous question to select quotes. It can miss a relevant sentence or quote a sentence that only partly answers the question. File text is treated as data. The app can use the local answer model for a short factual statement. Files stay on the device.

The site keeps messages in the current tab. Reloading or starting a new chat clears the conversation. Dictation requires browser support for on-device English speech recognition and may require installing a language pack. Read-aloud requires a local English voice. Text chat works independently.

Run `npm run model-a` to build the full site into `site-dist/model-a/`. Serve the folder under `/model-a/` on HTTPS or localhost for offline caching. The generic HTML export only includes single-turn chat.

## What we tested

We trained the current model from scratch for 32 passes with the native CPU trainer. It has 573,541 learned parameters. Its 1,859 examples come from 223 `pair` statements plus alternative questions written with `also`. Many examples teach the same reply. This is a small English model that often repeats the examples. Its weights stay fixed during chat. The browser can separately learn source preferences from feedback.

The compact web app reuses the 0.6.1 checkpoint. Before adding the follow-up and code models, we compared it with the [0.6.1 app](https://github.com/Okediya/Buddy-lang/tree/v0.6.1). We reset the chat for each question and tested whether the first generated answer contained an expected term. The [original checks](tests/model-a-prompts.mjs) and [additional checks](tests/offline-prompts.mjs) are small English samples. They measure changes to this app and can count a partially relevant reply as a match. They do not measure general accuracy.

| Wording checks | 0.6.1 app | Compact app |
| --- | ---: | ---: |
| Development prompts | 38/40 | 39/40 |
| Harder prompts used while improving matching | 7/20 | 19/20 |
| Additional prompts used to assess the fallback | 2/20 | 9/20 |
| New prompts after matching rules were frozen | 5/20 | 12/20 |

The last set has no exact training questions. One prompt in the additional set also occurs in training. Even in the last set, a reply explaining how to start a Buddy project matched the word “world” without explaining why to use Buddy Lang. Both apps declined the ten unsupported prompts in the original checks. The raw 6-bit decoder retained the full model’s scores of 35/40 and 10/20 on the first two sets. The higher site scores come from the app’s matching and comparison features.

We also withheld every example of a blue sphere, yellow box, orange cylinder and pink tree. The [drawing test](tests/chat.test.js) tries two names and six prompt templates per combination, checks that the expected lines were absent during training, and parses the generated scenes. All 48 decoded correctly. This only tests recombining familiar objects and colors. The [original PyTorch weights](https://github.com/Okediya/Buddy-lang/blob/48b31e50caf3e50b8db3cfde1d35d8b5276808bb/model-a/weights.json) remain available for comparison.

This command runs the conversation checks and prints the current scores.

```sh
node --test tests/model-a.test.js tests/compact.test.js
```

Run `npm test` for the language, finite-difference gradient and model checks. Use `BUDDY_TEST_CC=1 npm test` to include direct CPU compilation and weight interoperability. Run `npm run test:chat` with Chromium installed to test the website online, after a browser restart with the origin stopped, and after an offline reload. Set `CHROMIUM` to your browser executable if it is outside `/usr/bin/chromium`.
