# Pretrain a word model with Buddy Lang

[Try Model A](https://getbuddyai.app/model-a/) · [Next-word program](examples/pretrain/english.buddy) · [Masked-word program](examples/pretrain/masked.buddy) · [Training engine](src/pretrain.js)

[Download next-word weights](https://raw.githubusercontent.com/Okediya/Buddy-lang/main/model-a/pretrained/next.json) · [Download masked-word weights](https://raw.githubusercontent.com/Okediya/Buddy-lang/main/model-a/pretrained/masked.json)

Pretraining learns patterns directly from ordinary text. Given “the dog ran”, one task predicts “ran” from “the dog”. The other asks which word fits between “the” and “ran”. Both learn a list of numbers for each common word. In the web app these numbers help choose which dictionary definition best fits a sentence.

## Try built-in English

1. Open [Model A](https://getbuddyai.app/model-a/) online. The app automatically loads a 4,397,512-byte file with 76,883 English headwords, their definitions, related words and the masked model's word vectors.
2. Try “Define glacier”, then “What does trunk mean in a car?” Follow up with “The trunk of a tree.” The app shows up to three possible meanings. Look for the **WordNet 3.0** label.
3. Wait for **Ready offline** and reopen the same address in the same browser profile. Clearing site data removes the offline copy.

The full offline cache, including English, measured about 10.5 MB of response bodies in Chromium. Browser metadata, transfer size and working memory differ. Offline use requires Cache Storage, Web Crypto and gzip decompression. An update can reuse a saved dictionary if its SHA-256 matches the new manifest. [Web answers](CHAT.md#facts-follow-ups-and-web-answers) are on by default. Eligible public topics go to Wikipedia and a second reference service, even for known answers. Turn off the globe for local-only answers. Saved web results and source preferences can be cleared in settings.

The separate 1,862,262-byte noun graph is included in the same automatic installation. It links 82,115 noun senses through 84,427 parent relationships and indexes 117,798 names and phrases. Some names also occur in the base dictionary. The graph reuses existing definitions where possible. These records support retrieval and category checks. They are not additional neural network weights. The [WordNet license](model-a/wordnet-license.txt) applies to both files.

The [dictionary reader](model-a/english.js) uses WordNet definitions and synonyms. It checks word overlap, related words and simple grammar cues. It adds similarity scores from the learned vectors. No model generates the dictionary text. Personal definitions take priority, and the original 16-word context feature and attached-text mode continue to work separately. A word can have more senses than we kept. Some definitions are dated or technical, and the ranking can be wrong.

## Train on your own text

To start with the two trained models, run these commands in the current checkout.

```sh
node bin/buddy.js complete model-a/pretrained/next.json "he was going"
node bin/buddy.js complete model-a/pretrained/masked.json "she went [MASK] the house"
node scripts/evaluate-english.mjs model-a/pretrained/next.json
```

Use Node.js 22.13 or later in the current checkout. The npm 0.6.1 release predates this syntax. Save a UTF-8 file with a sentence or paragraph on each line. Reserve a different file for evaluation. Use text that you have the right to use and share. Trained vocabulary lists can expose private words from your corpus.

```text
pretrain "Model A English" objective next vocabulary 16384 width 64 window 5 epochs 4 rate 0.04 seed 17
```

```sh
node bin/buddy.js check examples/pretrain/english.buddy
node bin/buddy.js train examples/pretrain/english.buddy train.txt > next.json
node bin/buddy.js score next.json held-out.txt
node bin/buddy.js complete next.json "he was going"
node bin/buddy.js train examples/pretrain/masked.buddy train.txt > masked.json
node bin/buddy.js complete masked.json "the [MASK] ran"
```

`complete` returns the five highest scoring words and their probabilities. A masked prompt takes exactly one `[MASK]`. `score` uses the original vocabulary and weights without updating them. The JavaScript API also works offline.

```js
import { trainLanguage, compileLanguage } from 'buddy-lang/pretrain'
const program = 'pretrain "Demo" objective next vocabulary 32 width 16 window 2 epochs 5 rate 0.06 seed 1'
const checkpoint = trainLanguage(program, 'birds fly\nfish swim\n'.repeat(80))
const model = compileLanguage(checkpoint)
console.log(model.predict('birds'))
console.log(model.score('fish swim'))
```

| Setting | Allowed values | Meaning |
| --- | --- | --- |
| objective | `next` or `masked` | Use the prefix or both sides of a hidden word |
| vocabulary | 4–32,768 | Maximum number of word IDs, including the unknown-word bucket |
| width | 4–128 | Learned numbers per word |
| window | 1–12 | Maximum neighboring words on each available side |
| epochs | 1–30 | Passes through training lines |
| rate | 0.00001–0.2 | Initial learning rate |
| seed | 0–2,147,483,647 | Initialization and shuffling seed |

The engine is implemented in JavaScript with typed arrays and runs on CPU. It normalizes case and uses Unicode words. The fixed word vocabulary differs from the [byte-pair chat option](CHAT.md#train-with-byte-pairs). Rare and unfamiliar words map to `<unk>`. Each line is a separate sequence. The target word is excluded from its context. Input embeddings are pooled with distance weights, then a binary tree of learned classifiers assigns a normalized probability to every word. This is hierarchical softmax. Training starts with random input vectors and an output prior based on word counts, then uses stochastic gradient descent with a decreasing learning rate. Each `buddy.language.v1` checkpoint holds counts, vocabulary, configuration, training losses and eight-bit block-quantized weights. It can score text and suggest words. It does not train or replace the conversational transformer.

The CLI accepts up to 48 MiB of corpus data, eight million tokens, 500,000 distinct words, 128 characters per word and 65,536 characters per line. The product of word count, width and epochs is capped at 2.4 billion. Use separate input files or pipe one stream with `-`. A score requires at least one line with two words.

## What we trained

Both programs trained from scratch on 2,652,166 word occurrences, four passes each. Each checkpoint has 2,113,471 learned parameters, including 16,384 rows of 64-dimensional input vectors. The vocabulary contains 16,383 words and one unknown-word row. The browser uses a centered, normalized eight-bit copy of the masked input vectors. It leaves the two full prediction heads out of the web app.

The [corpus script](scripts/english-data.py) separates whole books before vocabulary construction. Training uses eight public-domain prose selections from the NLTK Gutenberg collection and the lemmas and glosses in WordNet 3.0. The eight selections are *Emma*, *Sense and Sensibility*, *Stories to Tell to Children*, *The Adventures of Buster Bear*, *The Ball and the Cross*, *The Wisdom of Father Brown*, *The Parent’s Assistant* and *Moby Dick*. The development book is *Persuasion*. We reserved *Alice’s Adventures in Wonderland* and *The Man Who Was Thursday* for the final text evaluation. The archive filenames in the script identify the exact texts.

| Evaluation on the two reserved books | Predicted positions | Word-frequency baseline | Trained model |
| --- | ---: | ---: | ---: |
| [Next word](examples/pretrain/english-report.json) | 82,778 | 799.06 | 369.12 |
| [Masked word](examples/pretrain/masked-report.json) | 84,866 | 788.27 | 328.12 |

The last two columns show perplexity. Lower is better for the same task. The baseline uses training frequencies alone. The tasks use different contexts and positions. The reserved books contained 84,869 word occurrences, including 4,179 mapped to `<unk>`. Predicting this shared bucket is easier than recovering the actual words. This test measures text prediction, not conversation quality.

We also tested [definition ranking](tests/english-prompts.mjs). On 20 development cases, the dictionary rules alone placed the intended meaning first 13 times. Adding next-word vectors gave 14, and masked vectors gave 15. We chose the masked model. On 20 further hand-written cases, the dictionary rules alone got 14 and the masked method got 18. These are small development checks of the reader on known words. We saw the second set while refining synonym handling. The definitions were available during training. These results do not establish general question-answering accuracy or measure the separate chat routing logic.

## Reproduce the English experiment

Run these commands from the repository root with Python 3, Node.js and curl. Python's standard library prepares the two archives. Buddy Lang performs the training. The source script verifies archive hashes and reads the contents in memory. The final command rebuilds the bundled dictionary and license in this checkout.

```sh
mkdir -p test-output/words
curl -fL https://wordnetcode.princeton.edu/3.0/WNdb-3.0.tar.gz -o test-output/words/wordnet.tgz
curl -fL https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/gutenberg.zip -o test-output/words/prose.zip
python3 scripts/english-data.py test-output/words | node scripts/train-english.mjs test-output/words english
python3 scripts/english-data.py test-output/words | node scripts/train-english.mjs test-output/words masked
python3 scripts/english-data.py test-output/words | node scripts/pack-english.mjs test-output/words/masked.json
python3 scripts/noun-data.py test-output/words/wordnet.tgz
node scripts/evaluate-english.mjs test-output/words/english.json
node --test tests/pretrain.test.js
```

The English data file retains single ASCII alphabetic headwords of 3–24 letters. It keeps up to five senses per word, preferring tagged entries and earlier senses. It removes example quotations, limits definition length and keeps up to three alternative names per sense. The [WordNet 3.0 license](model-a/wordnet-license.txt) applies to that material. Its notice is embedded in the file and reproduced with the full training artifacts and site licenses. Check the public-domain status of the selected books in your jurisdiction before reuse. No complete book is shipped in the web app.
