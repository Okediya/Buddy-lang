// These prompts and regular expressions are for evaluation only. Keep both
// models on the same rubric, including the genuinely unfamiliar names.
import { cleanTurn } from '../src/nano.js'

export function promptKey(questions) {
  return JSON.stringify(questions.map((q) => cleanTurn(q, true)))
}

export function knownPrompts({ train, valid }) {
  const seen = new Set()
  for (const row of [...train, ...valid]) {
    const questions = []
    for (let i = 0; i < row.length; i += 2) {
      questions.push(row[i])
      seen.add(promptKey(questions))
    }
  }
  return seen
}

export function extraProbes() {
  const cases = []
  function add(group, ...turns) {
    cases.push({ group, turns })
  }
  const word = (text) => new RegExp('\\b' + text + '\\b', 'i')
  for (const [q, a] of [
    ['Why is it that ice floats on water?', /less dense|lower density|expands.*freez/i],
    ['Can you tell me why bread rises?', /yeast.*(?:gas|carbon dioxide|bubbles)/i],
    ['Why does the daytime sky look blue?', /scatter.*blue|blue.*scatter/i],
    ['Where does all the salt in the ocean come from?', /rocks|mineral|rivers/i],
    ['Tell me how a rainbow forms.', /(?:light|sun).*(?:rain|drop|bend|reflect)/i],
    ['How come I cry when chopping an onion?', /gas|irritat/i],
    ['What makes the seasons change on Earth?', /tilt/i],
    ['Please explain what sound is.', /vibrat|sound waves/i],
    ['What does a pixel mean in a picture?', /(?:part|dot|point).*(?:image|picture|color)/i],
    ['How do bees turn nectar into honey?', /(?:enzymes|remove water|evaporat)/i],
  ])
    add('explanations', [q, a])

  for (const [q, city] of [
    ['Which city serves as the capital of Senegal?', 'Dakar'],
    ['Do you know the capital of Austria?', 'Vienna'],
    ['Tell me the capital of Vietnam.', 'Hanoi'],
    ['Remind me, what is the capital of Rwanda?', 'Kigali'],
    ['In which country is Lisbon?', 'Portugal'],
    ['What country is Kampala in?', 'Uganda'],
    ['Where would I find Canberra?', 'Australia'],
    ['Can you tell me which country Nairobi is in?', 'Kenya'],
  ])
    add('geography', [q, word(city)])

  add(
    'follow-ups',
    ['Can you help write a birthday wish?', /who|whose/i],
    ['For my sister.', /birthda.*sis|sis.*birthda/i],
  )
  add(
    'follow-ups',
    ["I'm trying to learn how to study better.", /memory|book|read|study/i],
    ['When should I review it again?', /tomorrow|week|days/i],
  )
  add(
    'follow-ups',
    ['I failed my exam today.', /hard|hurt|studied|difficult/i],
    ["I couldn't finish the test in time.", /timed|practice test|come back/i],
  )
  add(
    'follow-ups',
    ["I don't know what to cook for dinner.", /ingredient|what.*have/i],
    ['I have rice and eggs.', /rice.*egg|egg.*rice/i],
  )
  add(
    'follow-ups',
    ['Can you tell me why we see a blue sky?', /scatter/i],
    ['Then why is it red at sunset?', /blue|scatter|more air/i],
  )
  add(
    'follow-ups',
    ['How does a bird fly?', /air.*wing|wing.*air/i],
    ['How about gliding?', /flap|rising air/i],
  )
  add(
    'follow-ups',
    ['Could you give me a story idea?', /door.*tree|tree.*door/i],
    ["What's inside the door?", /letters/i],
  )
  add(
    'follow-ups',
    ['I want to make a budget.', /spend|expens|income/i],
    ['I eat out too much.', /cook|meal|home/i],
  )

  for (const [name, color] of [
    ['Luca', 'lilac'],
    ['Amara', 'coral'],
    ['Omar', 'turquoise'],
    ['Tobi', 'red'],
    ['Lisa', 'blue'],
    ['Lina', 'yellow'],
    ['Max', 'pink'],
    ['Nia', 'gold'],
  ])
    add(
      'new combinations',
      ['My name is ' + name + '.', word(name)],
      ['My favorite color is ' + color + '.', word(color)],
      ['What do you remember about me?', word(name), word(color)],
    )

  for (const [pet, name] of [
    ['cat', 'Pepper'],
    ['bird', 'Sunny'],
    ['rabbit', 'Peanut'],
    ['turtle', 'Pip'],
    ['horse', 'Olive'],
    ['fish', 'Bean'],
    ['puppy', 'Luna'],
    ['kitten', 'Lucky'],
  ])
    add(
      'pet names',
      ['I have a ' + pet + ' called ' + name + '.', word(pet), word(name)],
      ['What is my ' + pet + ' called?', word(pet), word(name)],
    )

  for (const name of ['Saoirse', 'Ikenna', 'Xiomara', 'Devika', 'Kwame', 'Esra', 'Linh', 'Tariq'])
    add('unseen names', ['My name is ' + name + '.', word(name)], ['What is my name?', word(name)])
  return cases
}

export function evaluateExtra(run, known) {
  const scores = {},
    results = []
  for (const { group, turns } of extraProbes()) {
    const prompts = turns.map(([q]) => q)
    if (known.has(promptKey(prompts))) throw Error('Overlapping probe ' + prompts)
    const history = [],
      checks = []
    for (const [q, ...patterns] of turns) {
      const { text, complete, retained } = run(q, { history })
      const ok = complete && retained === history.length && patterns.every((re) => re.test(text))
      history.push([q, text])
      checks.push({ ok, complete, retained })
      if (!text) break
    }
    const ok = checks.length === turns.length && checks.every((c) => c.ok)
    const count = (scores[group] ??= { hits: 0, total: 0 })
    count.total++
    count.hits += Number(ok)
    results.push({ group, history, checks, ok })
  }
  return { scores, results }
}
