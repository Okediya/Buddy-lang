import { check } from 'buddy-lang/agent'
import { unsupported } from './model-a-prompts.mjs'
import { compileChat } from 'buddy-lang/chat'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { words, chatPlan, compactChat } from 'buddy-lang/chat'
import { topicFeatures } from '../model-a/meaning.js'
import { conversation } from '../model-a/session.js'
import { englishReader } from '../model-a/english.js'
import { nounIndex } from '../model-a/knowledge.js'
import { codeDataset } from '../scripts/lesson-code.mjs'

const read = (name) => readFileSync('examples/chat/' + name + '.buddy', 'utf8')
const json = (name) => JSON.parse(readFileSync('model-a/' + name + '.json'))
const model = compactChat(json('weights'), 6)
const plan = chatPlan(read('model-a'))
const pack = JSON.parse(gunzipSync(readFileSync('model-a/english-v1.bin')))
const english = englishReader(pack)
const nouns = nounIndex(JSON.parse(gunzipSync(readFileSync('model-a/nouns-v1.bin'))), pack)
import { scenes } from './conversation-cases.mjs'
function open(withAtlas = false) {
  let message
  const app = conversation(
    read('assistant'),
    model,
    () => message,
    plan.nodes.slice(1).map((n) => words(n.label).join(' ')),
    topicFeatures(plan.nodes),
    json('context'),
    {
      model: json('dialogue'),
      code: codeDataset(),
      codeModel: json('code'),
      lessons: read('lessons'),
      knowledge: read('knowledge'),
      answers: json('answers'),
      atlas: json('atlas'),
      atlasTraining: read('atlas'),
    },
  )
  app.setEnglish(english, nouns)
  if (withAtlas) app.setAtlas(JSON.parse(gunzipSync(readFileSync('model-a/atlas-v1.bin'))))
  return {
    app,
    async ask(q) {
      message = q
      await app.dispatch('send')
      return app.state().response
    },
  }
}

test('Model A keeps the thread through acknowledgements, corrections and follow-ups offline', async () => {
  const { app, ask } = open(true)
  for (const [starter, ...steps] of scenes) {
    await app.dispatch('clear')
    let previous = await ask(starter)
    for (const [question, expected] of steps) {
      const answer = await ask(question)
      assert(
        !app.state().unresolved && answer !== previous && expected.test(answer),
        [starter, question, answer].join(' → '),
      )
      previous = answer
    }
  }
})

const stories = [
  [
    'Can you tell me how gravity works?',
    ['Could you put that in easier words?', /pull|fall/i],
    ['how about a real life example?', /drop|fall|ball|jump/i],
    ['what did I just ask about?', /gravity/i],
  ],
  [
    'What is photosynthesis?',
    ['break it down for me please', /plant.*(food|sugar)/i],
    ['where would i see that in real life?', /leaf|plant|tree|algae/i],
    ['and what about the moon?', /earth|orbit/i],
    ['how come?', /gravity|sunlight/i],
  ],
  [
    'Explain training',
    ['how is that different from inference?', /train.*inference|inference.*train/is],
    ['no I meant weights', /number|parameter/i],
    ['could u give me a practical example', /weight|input|score/i],
  ],
  [
    'What is a loop?',
    ['can i see the buddy code for that', /for |repeat /i],
    ['what about a function instead', /function|reusable/i],
    ['show the code please', /fn /],
  ],
  [
    'define glacier',
    ['say that in simple english', /ice/i],
    ['can you compare that with an iceberg?', /glacier.*iceberg/is],
  ],
  [
    '',
    ['yo buddy im kinda overwhelmed today', /stress|weighing|overwhelm|worry|mind/i],
    ['work is the problem', /work|task|deadline/i],
  ],
  [
    '',
    ['idk how to start learning to code', /code|project|program/i],
    ['thats not what i was asking', /mean|miss|which|instead/i],
  ],
  ['', ['pls what does a nebula mean?', /gas|cloud/i], ['whats a mammal btw', /milk|vertebrate/i]],
  [
    '',
    ['can i use this if my wifi goes out', /offline|connection/i],
    ['do i need to get the english pack first', /built in|included|automatically/i],
  ],
  [
    '',
    ['what is inflation in simple terms', /prices|money/i],
    ['give me one concrete example', /price|buy|cost/i],
  ],
]
test('everyday questions and follow-ups in order', async (t) => {
  let total = 0,
    ok = 0
  const { ask, app } = open()
  for (const [first, ...rest] of stories) {
    await app.dispatch('clear')
    if (first) await ask(first)
    for (const [q, re] of rest) {
      const answer = await ask(q)
      total++
      if (re.test(answer)) ok++
      else t.diagnostic(q + ' -> ' + answer.slice(0, 95))
    }
  }
  t.diagnostic(ok + ' of ' + total + ' matched the expected concepts')
  assert.equal(ok, total)
})

test('Buddy code model exactly reproduces each checked program, including newlines', () => {
  const source = codeDataset()
  const ask = compileChat(json('code'))
  let expected
  const distinct = new Set()
  for (const n of chatPlan(source).nodes.slice(1)) {
    expected = n.reply ?? expected
    const answer = ask(n.label)
    assert(answer.complete)
    assert.equal(answer.text, expected)
    assert(check(answer.text).ok)
    distinct.add(answer.text)
  }
  assert.equal(distinct.size, 8)
  assert.throws(() => chatPlan('chat "Bad"\npair "a\\nb" "c"'), /printable/)
  assert.throws(() => chatPlan('chat "Bad"\npair "a" "b\\tc"'), /printable/)
})
test('topic reset, attachment boundaries, memory, source validation and unsupported prompts', async () => {
  const { app, ask } = open()
  await ask('Remember that my bicycle is green.')
  await ask('Explain gravity')
  assert.equal(app.state().subject, 'gravity')
  await app.dispatch('clear')
  assert.equal(app.state().subject, '')
  assert.doesNotMatch(await ask('Give me an example'), /gravity|Earth/)
  await ask('Explain gravity')
  app.setText('The project starts in May.')
  await app.dispatch('changeText')
  assert.equal(app.state().subject, '')
  assert.match(await ask('Show me the code for that'), /couldn’t find/)
  await app.dispatch('clear')
  assert.match(await ask('Do you train on our chats?'), /stay in this tab/)
  assert.match(await ask('What is a chatbot?'), /chatbot/i)
  assert.match(await ask('show me the code'), /^chat "Sprout"/)
  for (const q of unsupported) {
    await app.dispatch('clear')
    const answer = await ask(q)
    if (q.includes('Mongolia')) assert.match(answer, /Ulaanbaatar/)
    else if (q.includes('chromodynamics')) assert.match(answer, /quarks/)
    else if (q.includes('overheating')) assert.match(answer, /vents/)
    else assert.equal(app.state().unresolved, true, q)
  }
})
test('additional multi-turn probe after the initial development set', async (t) => {
  const sessions = [
    [
      'Explain a database',
      ['Could you show me an everyday example?', /library|record|book/i],
      ['I meant a variable instead', /name|value/i],
      ['Can you write that in Buddy Lang?', /^app /],
    ],
    [
      'Tell me about the sun',
      ['Can you explain that more simply?', /star|light/i],
      ['What about Earth instead?', /planet|sun/i],
      ['Why is it spinning?', /angular momentum/i],
    ],
    [
      'What are neural networks?',
      ['Describe that like I am five', /patterns|examples|calculations/i],
      ['Do you have an example of this?', /digit|stroke/i],
    ],
    [
      'Define lighthouse',
      ['Compare that with a beacon', /lighthouse.*beacon/is],
      ['Can you remind me of the topic?', /beacon/i],
    ],
    [
      'What is a loop?',
      ['Now explain functions', /function|reusable/i],
      ['Can I see that as code?', /fn square/],
    ],
    [
      'I am under a lot of pressure',
      ['my deadlines', /work|plan/i],
      ['I just want you to listen', /listen|happened/i],
    ],
    [
      'What is training?',
      ['Can you go into the details?', /gradient|backpropagation|loss/i],
      ['Is it different from testing?', /testing.*training|training.*testing/is],
    ],
  ]
  const { app, ask } = open()
  let matches = 0,
    total = 0
  for (const [prompt, ...follow] of sessions) {
    await app.dispatch('clear')
    await ask(prompt)
    for (const [q, pattern] of follow) {
      const response = await ask(q)
      if (pattern.test(response)) matches++
      else t.diagnostic(q + ' -> ' + response.slice(0, 70))
      total++
    }
  }
  t.diagnostic(matches + ' of ' + total + ' additional turns matched')
  assert.equal(total, 16)
  assert.equal(matches, total)
})

// These prompts are excluded from the training pairs. This is a regression
// check because the matching rules have since been tuned against these cases.
test('additional follow-up wording, one fresh session per question', async (t) => {
  const probe = [
    ['Explain AI', 'How might I use it in real life?', /phone|face/i],
    ['What is a variable?', 'Could you say that more simply please?', /name|value/i],
    ['Explain photosynthesis', 'What is a good example of it?', /leaves|tomato/i],
    ['What is training?', 'How does that compare to inference?', /inference.*train|train.*inference/is],
    ['Tell me about the Moon', 'Could you explain why that happens?', /gravity|sunlight/i],
    ['What is a function?', 'Can you give me some Buddy code?', /fn square/],
    ['What is a CPU?', 'Ok but how about a GPU?', /parallel|processor|calculations/i],
    ['Explain neural networks', 'How do they work exactly?', /layer|weight/i],
    ['What is a dataset?', 'What did we start talking about?', /dataset/i],
    ['What is an API?', 'Could you give me one everyday example?', /weather|forecast/i],
    ['What is programming?', 'Let me see that written in Buddy Lang', /app "One step"/],
    ['What is a language model?', 'Why do they make mistakes?', /prediction|factually|predict/i],
    ['What is gravity?', 'Explain it as if I was a child', /fall|pull/i],
    ['What is a database?', 'What is it good for?', /data|record|library|information/i],
    ['Define canyon', 'What about a valley instead?', /valley/i],
    ['Can we talk?', 'I had a tough day at work', /happened|weighing|work|hard/i],
    ['What is an algorithm?', 'Could you run me through an example?', /list|search/i],
    ['What is inflation?', 'Put that in really plain English', /prices|money/i],
    ['What is the Sun?', 'Sorry I meant the Moon', /reflect|orbit|rocky/i],
    ['What is a chatbot?', 'Write the Buddy code for it', /chat "Sprout"/],
  ]
  const known = new Set(
    ['model-a', 'dialogue', 'lessons'].flatMap((name) =>
      chatPlan(read(name))
        .nodes.slice(1)
        .map((n) => words(n.label).join(' ')),
    ),
  )
  const { app, ask } = open()
  let matched = 0
  for (const [initial, question, pattern] of probe) {
    assert(!known.has(words(question).join(' ')), question)
    await app.dispatch('clear')
    await ask(initial)
    const answer = await ask(question)
    if (pattern.test(answer)) matched++
    else t.diagnostic(question + ' -> ' + answer.slice(0, 80))
  }
  t.diagnostic(matched + ' of ' + probe.length + ' follow-ups matched')
  assert.equal(probe.length, 20)
  assert.equal(matched, probe.length)
})

test('Buddy requests checks for public facts and keeps local notes out of searches', async () => {
  const { app, ask } = open()
  await ask('Who is Elon Musk?')
  assert.equal(app.state().checkWeb, true)
  await ask('What is Perplexity AI?')
  assert.equal(app.state().checkWeb, true)
  await ask('Remember that my bicycle is violet.')
  assert.equal(app.state().checkWeb, false)
  await ask('What color is my bicycle?')
  assert.equal(app.state().checkWeb, false)
  await app.dispatch('clear')
  await app.acceptWebResult(
    'A Book',
    'A Book was written by Someone. First published in 1945.',
    'Who wrote A Book?',
    'Open Library',
  )
  assert.match(await ask('When was it published?'), /1945/)
  assert.equal(app.state().origin, 'Open Library')
  assert.match(await ask('Really?'), /Open Library/)
  await app.dispatch('clear')
  assert.equal(app.state().sourceName, '')
})

test('name and confirmation survive the next turn and clear on reset', async () => {
  const { app, ask } = open()
  assert.match(await ask('Who is Elon musk'), /entrepreneur.*SpaceX/)
  assert.match(await ask('really'), /Tesla.*2003.*Musk/)
  assert.match(await ask('where was he born?'), /Pretoria/)
  assert.match(await ask('Who was Marie Curie?'), /Nobel/)
  assert.match(await ask('Really?'), /Curie/)
  await app.dispatch('clear')
  assert.doesNotMatch(await ask('really'), /Musk|Curie/)
  assert.match(await ask('Is a whale a mammal?'), /Yes.*whale.*mammal/is)
  assert.match(await ask('Are dogs animals?'), /dog.*animal/is)
  assert.doesNotMatch(await ask('Is a whale a bicycle?'), /^Yes/)
  assert.match(await ask('Where is Lagos?'), /Nigeria/)
  assert.match(await ask('What is quantum mechanics?'), /quantum physics/i)
  await app.acceptWebResult('A verified title', 'A verified result')
  assert.match(await ask('really?'), /Wikipedia.*verified title/i)
})

test('web questions use a local passage until the subject changes or the user clears it', async () => {
  const { app, ask } = open()
  assert.match(await ask('Can you browse the web?'), /automatically.*Wikipedia/)
  assert.match(await ask('Is this private?'), /globe/)
  const source = 'Marian Clay (8 April 1919 – 7 April 2001) was a British artist. Clay lived in Bristol.'
  await app.acceptWebResult('Marian Clay', source, 'Who was Marian Clay?')
  assert.equal(app.state().evidence, source)
  assert.match(app.state().response, /British artist.*born.*1919.*died.*2001/)
  assert.match(await ask('How old was she when she died?'), /81 years old/)
  assert.match(await ask('When exactly was she born?'), /8 April 1919/)
  assert.match(await ask('Where was she born?'), /couldn’t verify/)
  assert.match(await ask('Tell me more'), /Clay/)
  await ask('What is 2 times 3?')
  assert.equal(app.state().evidence, '')
  assert.doesNotMatch(await ask('Really?'), /Marian|Clay/)
  await app.acceptWebResult(
    'Moon Bakery',
    'Moon Bakery makes bread. It was founded by Jessie Nu in 2001.',
  )
  assert.equal(await ask('Who founded it?'), 'It was founded by Jessie Nu in 2001.')
  assert.equal(await ask('When was it founded?'), 'It was founded by Jessie Nu in 2001.')
  await app.acceptWebResult('Marian Clay', source)
  app.setText('Sasha Bell was born on May 14, 1989 in Kyoto.')
  await app.dispatch('changeText')
  assert.equal(app.state().evidence, '')
  assert.match(await ask('Where was Sasha Bell born?'), /Sasha Bell was born in Kyoto/)
  await assert.rejects(app.acceptWebResult('Marian Clay', source))
  await app.dispatch('clear')
  assert.equal(app.state().evidence, '')
  assert.doesNotMatch(await ask('Where was she born?'), /Kyoto|Clay/)
})
