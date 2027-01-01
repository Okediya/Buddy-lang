import { chatPlan, compileChat, words } from 'buddy-lang/chat'
import { rephrase } from './meaning.js'

// Normalize shorthand before both the dictionary and the learned models.
// Do not rewrite a definition supplied by the person chatting.
const forms = new Map(
  Object.entries({
    u: 'you',
    ur: 'your',
    im: "i'm",
    idk: "i don't know",
    whats: "what's",
    thats: "that's",
    dont: "don't",
    didnt: "didn't",
    cant: "can't",
    pls: 'please',
    plz: 'please',
    cud: 'could',
    rn: 'right now',
    wanna: 'want to',
    '5o': 'to',
  }),
)
export function casual(input) {
  return words(input)
    .map((t) => forms.get(t) ?? t)
    .join(' ')
    .replace(
      /^(?:(?:hi|hey|yo|hello)(?: buddy| model a)? |buddy (?!lang)|please |ok |okay |so )+(?=\S)/,
      '',
    )
    .replace(/ (?:btw|please|pls|thanks|if you can)$/, '')
    .replace(/^(?:wassup|what's up|sup|howdy|hiya|how far|hello there|hey there)(?: buddy)?$/, 'hello')
    .replace(/\bwi fi\b/g, 'wifi')
    .replace(/^(?:can you |could you )?what (?:can|could) you tell me about /, 'tell me about ')
    .replace(
      /^(?:can you |could you )?(?:tell me more about|teach me about|what do you know about) /,
      'tell me about ',
    )
    .replace(/^how (?:do|would) you (?:describe|explain) /, 'explain ')
    .replace(/^what (?:do people mean when they say|is meant by) /, 'explain ')
    .replace(/\blike (?:i am|i'm|im) (?:5|five)(?: years old)?$/, 'like i am five')
    .replace(/ (?:in action|to a beginner)$/, '')
    .replace(/\b(?:another|one more) (example|use case)\b/g, 'an $1')
    .replace(/\b(?:kinda|sorta|really|just wondering|basically|actually)\b/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
}
const aliases = new Map([
  ['artificial intelligence', 'ai'],
  ['artificial intelligence ai', 'ai'],
  ['weight', 'weights'],
  ['model weights', 'weights'],
  ['training data', 'dataset'],
  ['datasets', 'dataset'],
  ['training a model', 'training'],
  ['model training', 'training'],
  ['coding', 'programming'],
  ['buddy language', 'buddy lang'],
  ['buddy', 'buddy lang'],
  ['3d modeling', '3d'],
  ['tokens', 'token'],
  ['loops', 'loop'],
  ['functions', 'function'],
  ['variables', 'variable'],
  ['neural networks', 'neural network'],
  ['apis', 'api'],
])
function canonical(name) {
  const text = name.replace(/^(?:an?|the) /, '').replace(/ (?:instead|again)$/, '')
  return aliases.get(text) ?? text
}
const shift =
  /^(?:and |but |now |no )?(?:i mean|i meant|what about|how about|what of|tell me about|let's talk about|switch to) (.+)$/
const direct =
  /^(?:explain|define|what is|what's|what are|tell me about|teach me about|help me understand) (.+)$/
const level =
  / (?:in simple (?:words|terms|english)|simply|like (?:i'm|i am) five|in (?:everyday|plain) (?:english|language)|for beginners)$/
const exampleOf =
  /^(?:(?:can|could|would) you )?(?:(?:give|show) me )?(?:an? |one )?(?:practical |real (?:life|world) )?examples? of (.+)$/
const codeFor =
  /^(?:(?:can|could|would) (?:i |you ))?(?:see |show (?:me )?|write |give me )?(?:the |some |a )?(?:buddy (?:lang )?)?code (?:for |of |to )?(?:an? )?(.+)$/

function replies(source) {
  const index = new Map()
  let answer
  for (const n of chatPlan(source).nodes.slice(1)) {
    answer = n.reply ?? answer
    index.set(n.label, answer)
  }
  return index
}

// Require both a model prediction and evidence in this turn. An unfamiliar
// subject must not disappear merely because its tokens are out of vocabulary.
const cues = {
  simplify:
    /\b(simple|simply|simplify|easier|easy|simpler|mean|english|shorter|words|kid|child|five|get|understand|break|rephrase|confused|summarize|nutshell|eli5|tldr|another way|saying|plain language|layman's)\b/,
  example: /\b(examples?|instance|practice|real life|where|use|like what|look like)\b/,
  deeper:
    /\b(why|happen|happens|how|causes|deeper|details?|depth|more|elaborate|continue|expand|further|go on|next)\b/,
  code: /\b(code|program|buddy)\b/,
  recap: /\b(ask|asked|asking|topic|question|recap|discussing|talking|talk|where were|saying)\b/,
  repair: /\b(missed|wrong|misunderstood|not|isn't|don't|didn't)\b/,
  overwhelmed:
    /\b(pressure|worried|overwhelm\w*|stress\w*|bad day|rough|anxious|lot|tough|vent|down|hard|not doing great|full|too much)\b/,
  work: /\b(work|school|exams|studies|job|boss|deadline\w*|tasks|workload)\b/,
  plan: /\b(plan|started|advice|handle|start|should|next|fix|figure|now)\b/,
  listen: /\b(vent|listen|talk|explain|advice)\b/,
  coding: /\b(coding|code|programming|programmer|coded)\b/,
  offline: /\b(offline|wifi|connection|data|internet|network|airplane)\b/,
  english: /\b(english|dictionary)\b/,
  updates: /\b(update|updates|learn|learning|train)\b/,
}
export function dialogueReader({ model, lessons, code, codeModel }, resolve, dictionary) {
  const predict = compileChat(model)
  const rows = replies(lessons)
  const programs = replies(code)
  const generate = compileChat(codeModel)
  function checkedCode(subject) {
    const key = 'code ' + subject
    if (!programs.has(key)) return
    const answer = generate(key)
    return answer.complete && answer.text === programs.get(key) ? answer.text : ''
  }
  const topics = new Set(
    [...rows.keys()].filter((k) => k.startsWith('simplify ')).map((k) => k.slice(9)),
  )
  const lookup = (key, topic) => rows.get(key + ' ' + topic) ?? ''
  const custom = new Map()
  for (const [label, answer] of rows) {
    if (!label.includes(' ') || /^(?:simplify|example|deeper) /.test(label)) continue
    const topic = [...topics].find((t) => (' ' + label + ' ').includes(' ' + t + ' ')) ?? ''
    custom.set(label, { answer, topic })
  }
  const subjectOf = (text) => {
    const prompt = rephrase(text.replace(level, '')).replace(
      /^(?:(?:can|could|would) you )?(?:tell me |explain )?how (?:(?:do|does) )?(.+?) works?$/,
      'explain $1',
    )
    const topic = canonical(prompt.match(direct)?.[1] ?? prompt)
    if (topics.has(topic)) return topic
    if (
      /^(?:how (?:do|can) i |can you (?:show me how to )?)(?:train|make|build|code) (?:an? |my own )?(?:chat )?model$/.test(
        text,
      )
    )
      return 'chatbot'
    const resolved = resolve(text)
    if (resolved) {
      const mapped = canonical(resolved.match(direct)?.[1] ?? resolved)
      if (topics.has(mapped)) return mapped
    }
    return ''
  }
  function classify(s) {
    const compact = s
      .replace(/^(?:i am|i'm)(?: feeling)? (overwhelmed|anxious|worried|stressed)\b/, 'i feel $1')
      .replace(/^how about (.*\bexamples?)$/, 'give me $1')
      .replace(/^(?:can|could|would) you (?:please )?remind me /, 'remind me ')
      .replace(/\bdetails\b/g, 'detail')
      .replace(/\b(?:of|for) (?:that|this|it)$/, '')
      .replace(/^(?:the )?(\w+) (?:is the problem|is stressing me out)$/, '$1')
      .replace(/what i was asking/, "what i'm asking")
    if (!compact || compact.length > 512 || words(compact).length > 20) return ''
    const { text, complete, confidence, coverage } = predict(compact)
    if (
      !complete ||
      confidence < 0.75 ||
      coverage < 0.85 ||
      !Object.hasOwn(cues, text) ||
      !cues[text].test(compact)
    )
      return ''
    if (
      /\b(?:never|not|no|don't|can't|isn't)\b/.test(compact) &&
      !['repair', 'simplify', 'coding', 'listen', 'offline'].includes(text)
    )
      return ''
    return text
  }
  // All state lives in the Buddy app. Both a topic change and an answer
  // are derived from the same input, even when several tabs are open.
  function turn(prompt, previous) {
    const text = casual(prompt)
    if (!text || text.length > 512 || words(text).length > 34) return null
    const isWord = previous.startsWith('word ')
    const subject = isWord ? previous.slice(5) : previous
    const result = (answer, topic = previous) => (answer ? { answer, topic } : null)
    const simple = (topic) => lookup('simplify', topic)
    const connected = text
      .replace(/\b(?:it|that|this)\b/g, subject)
      .replace(/\b(?:is|does) (.+) (?:spinning|rotating|rotate)$/, 'does $1 spin')
    if (previous && !isWord && custom.has(connected)) return custom.get(connected)
    if (custom.has(text)) return custom.get(text)
    if (
      /^(?:do|can|will|are) you (?:learn(?:ing)? from|train(?:ing)? on|use|save|store) (?:my|our|these) (?:messages|chats|conversations|data)(?: for training)?$/.test(
        text,
      )
    )
      return result(rows.get('updates'), '')
    if (previous && /^(?:how (?:do|can) i (?:use it|get started)|what does it do)$/.test(text)) {
      if (subject === 'buddy lang') return result(rows.get('how do i start with buddy lang'))
      if (!isWord && simple(subject)) return result(lookup('example', subject))
    }
    if (
      /^(?:what does (?:it|that) mean|explain (?:it|that|this) like i am five)$/.test(text) &&
      simple(subject)
    )
      return result(simple(subject))
    if (/^how (?:do|can) i (?:train|build|make|create) (?:my own|a) (?:chatbot|chat model)$/.test(text))
      return result(rows.get('how do i train a chatbot'), 'chatbot')
    if (
      /^(?:can|could|may) (?:i|we) (?:use|run) (?:you|this|this app|model a) (?:even )?if (?:my |the )?(?:internet|wifi|network) (?:goes (?:out|down)|stops working)$/.test(
        text,
      )
    )
      return result(rows.get('offline'), '')
    const describe = (topic) => simple(topic) || dictionary()?.lookup(topic, '') || ''
    const change = text.match(shift)
    if (/^(?:can you )?tell me more$/.test(text) && !isWord) return result(lookup('example', subject))
    const example = text.match(exampleOf)
    const program = text.match(codeFor)
    if (program && programs.has('code ' + canonical(program[1]))) {
      const topic = canonical(program[1])
      return result(checkedCode(topic), topic)
    }
    if (example) {
      const topic = canonical(example[1])
      if (topics.has(topic)) return result(lookup('example', topic), topic)
    }
    const comparing = text
      .replace(/^is (.+?) different from /, 'how is $1 different from ')
      .replace(/^explain (?:the )?difference /, 'difference ')
      .replace(/^how are (.+?) and (.+?) different$/, 'compare $1 and $2')
      .match(
        /^(?:can you )?(?:compare (.+?) (?:with|to|and)|how (?:is|does) (.+?) (?:different from|differ from|compare to)|(?:what's |what is )?the difference between (.+?) and|(.+?) (?:vs|versus)) (.+)$/,
      )
    if (comparing) {
      const topics = [comparing.slice(1, 5).find(Boolean), comparing[5]].map((t) =>
        /^(?:it|this|that)$/.test(t) ? subject : canonical(t),
      )
      const [left, right] = topics
      if (!left || !right || left === right) return null
      const a = describe(left),
        b = describe(right)
      if (a && b) return result(a + ' ' + b, simple(right) ? right : 'word ' + right)
      return null
    }
    const named = subjectOf(text)
    if (change && !/^(?:that|this|it|an? .*example|examples?)$/.test(change[1])) {
      const topic = canonical(change[1].replace(level, ''))
      if (topics.has(topic)) return result(simple(topic), topic)
      if (
        /^[a-z]{3,32}$/.test(topic) &&
        !/^(you|yourself|me|us|them|our|that|more)$/.test(topic) &&
        !resolve('what is ' + topic)
      )
        return result(dictionary()?.lookup(topic, ''), 'word ' + topic)
    }
    if (named && (level.test(text) || text === named || !resolve(text)))
      return result(simple(named), named)
    const action = classify(text)
    if (!action) return null
    if (action === 'recap')
      return result(
        subject
          ? 'We were talking about ' + subject + '.'
          : 'We haven’t picked a topic yet. What would you like to talk about?',
      )
    if (action === 'repair') return result(rows.get(action))
    if (action === 'code')
      return result(
        checkedCode(subject) ??
          (subject
            ? 'I don’t have a checked Buddy example for ' +
              subject +
              ' yet. I can show code for a loop, a counter or a small chatbot.'
            : ''),
      )
    if (action === 'work' || action === 'plan') {
      if (!['overwhelmed', 'work', 'listen'].includes(previous)) return null
      return result(rows.get(action), action)
    }
    if (['simplify', 'deeper', 'example'].includes(action)) {
      if (!subject) return null
      if (isWord) {
        const sense = dictionary()?.rank(subject)?.[0]
        if (!sense) return null
        if (action === 'simplify') return result(subject + ' means ' + sense.gloss + '.')
        if (sense.synonyms.length)
          return result('Related words for ' + subject + ' include ' + sense.synonyms.join(', ') + '.')
        return null
      }
      return result(lookup(action, subject))
    }
    return result(rows.get(action), action === 'coding' ? 'programming' : action)
  }
  return { turn, subjectOf }
}
