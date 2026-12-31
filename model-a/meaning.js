import { words } from 'buddy-lang/chat'

// Only normalize phrases with a close equivalent. Keep subjects, numbers,
// negation and modifiers so a new question can still go unanswered.
export function rephrase(input) {
  return input
    .replace(/^(?:hey|hi|hello)(?: buddy| model a)? /, '')
    .replace(
      /^(?:i'm new here |i was wondering |i wonder |i want to know |i would like to know |i'd like to know |do you know |would you mind |is it possible to |can you please )/,
      '',
    )
    .replace(
      /^(?:help me understand|define|defining|describe|walk me through|break down|what is meant by|tell me the meaning of|what do you mean by|what's meant by|teach me about|can you explain|can you describe|what's the idea behind) /,
      'explain ',
    )
    .replace(
      /\b(?:the idea of|the concept of|the basics of|the definition of|in plain english|in everyday language|in easy terms|in simple language|for beginners|like i'm five|as a beginner|to a beginner|to me please)\b/g,
      ' ',
    )
    .replace(
      /\b(?:in airplane mode|with no (?:internet|connection|wifi|wi fi|network)|without (?:an? |the )?(?:connection|wifi|wi fi|network|internet)(?: connection)?|when offline)\b/g,
      'offline',
    )
    .replace(/\b(?:a i|artificial intelligence)\b/g, 'ai')
    .replace(/\b(?:3 d|three dimensional)\b/g, '3d')
    .replace(/\bneural nets?\b/g, 'neural network')
    .replace(/\b(?:large language models?)\b/g, 'llm')
    .replace(/\b(?:united kingdom|great britain)\b/g, 'uk')
    .replace(/\b(?:usa|u s a|united states of america)\b/g, 'united states')
    .replace(/\b(?:sketch|illustrate|render|display)\b/g, 'draw')
    .replace(/\b(?:start out|begin|beginning)\b/g, 'start')
    .replace(/\b(?:developing|building|creating)\b/g, 'make')
    .replace(/\b(?:start to|start) (?:make|build|create)\b/g, 'make')
    .replace(
      /\b(?:learn to code|learn how to code|learning to program|learn to program)\b/g,
      'start coding',
    )
    .replace(/\b(?:do you go by|should i call you)$/, 'is your name')
    .replace(/\bhow were you (?:created|developed|built)\b/g, 'how were you made')
    .replace(/\b(?:programming language|coding language)\b/g, 'language')
    .replace(/\b(?:as its|serves as|known as)\b/g, ' ')
    .replace(/\b(?:start learning|learning) (?:programming|coding)\b/g, 'start coding')
    .replace(
      /\b(?:can i|can we) (?:chat|talk|use|run)(?: (?:to|with))? (?:you|this|model a) offline\b/g,
      'can you run offline',
    )
    .replace(/\b(?:get better at|improve my) studying\b/g, 'study better')
    .replace(/^name the /, 'what is the ')
    .replace(/\b(?:amusing|hilarious)\b/g, 'funny')
    .replace(/\b(?:on the planet|in the world)\b/g, 'on earth')
    .replace(/^(?:what's|what is) (.+) made (?:of|from)$/, 'explain $1')
    .replace(
      /^(?:can you |could you )?(?:share|tell me|give me) (?:a )?(?:fun )?fact about (.+)$/,
      '$1 fact',
    )
    .replace(/\b(?:down )?to the (?:ground|floor)$/, '')
    .replace(/\b(?:our|the) planet (?:get|have|has) /, 'we have ')
    .replace(/ +/g, ' ')
    .replace(/^explain (?:an? |the )?dataset$/, 'explain datasets')
    .replace(/^explain (?:an? |the )/, 'explain ')
    .replace(/ +/g, ' ')
    .trim()
}

// Compile sparse associations from the training pairs. This index consists
// of a question and an unordered set of features, never a stored reply.
const stop = new Set(
  'a an the us our my of to does do did at what why which who where how on when your i me in its is are were was be been and for we can will you explain tell about by that this or would could it they it s from like as should have has very there their other simple terms please simply mean some exactly really an also through just give show more'.split(
    ' ',
  ),
)
const aliases = new Map()
for (const group of [
  'train trained training trains',
  'ai artificial',
  'model models',
  'learn learns learning',
  'make makes made making produce produces produced',
  'agent agents',
  'debug debugging debugged',
  'program programming programs coding code',
  'shine shines reflect reflects reflected',
  'light sunlight sunlit',
  'wind windy',
  'plant plants',
  'fall falls falling',
  'work works working',
  'form forms formed caused cause causes',
  'use uses using used',
  'create created creates',
  'data dataset datasets',
  'see visible seeing',
  'save saved saves',
  'consist contains contain composed',
  'function functions',
  'loop loops',
  'weight weights',
  'remember memory',
  'message messages chat chats',
  'country nation',
  'neural neuron',
  'network networks',
  'language languages',
  'idea concept',
]) {
  const list = group.split(' ')
  for (const t of list) aliases.set(t, list[0])
}
function terms(s) {
  return [
    ...new Set(
      words(s)
        .map((w) => w.replace(/'s$/, ''))
        .filter((w) => !stop.has(w))
        .map((w) => aliases.get(w) ?? w),
    ),
  ]
}
export function topicFeatures(nodes) {
  const docs = []
  let doc
  for (const n of nodes) {
    if (n.kind === 'pair') {
      doc = null
      if (
        n.reply.includes(' at 0 1 0 ') ||
        !/^(?:what |why |how |explain |is |does |are |can |who )/.test(n.label)
      )
        continue
      doc = [words(n.label).join(' '), terms(n.reply).sort(), new Set()]
      docs.push(doc)
    }
    if (doc) for (const term of terms(n.label)) doc[2].add(term)
  }
  return docs.map(([q, body, group]) => [q, body, [...group].sort()])
}

// Ask the decoder independently before using a partially understood request.
// Require a distinctive term in the training group, a wide margin over the
// next group and the same full answer from both prompts.
export function corroborate(features, ask) {
  const df = new Map()
  const docs = features.map(([question, , group]) => {
    const terms = new Set(group)
    for (const t of terms) df.set(t, (df.get(t) ?? 0) + 1)
    return { question, terms }
  })
  return (prompt) => {
    if (
      !features.length ||
      /\b(?:who|whose|where|when|which|how (?:many|long|old|fast|big|much)|capital|president|today|latest|current|weather|cost|price|how much|medical|diagnose|buy|not|no|never|without|except|instead|invented|made by|vs|or|and|compare|difference|draw|paint|color|colou?r|[0-9]+|\w+n't)\b/.test(
        prompt,
      )
    )
      return ''
    const input = terms(prompt).filter((t) => df.has(t))
    if (!input.length || input.length > 8) return ''
    const raw = ask(prompt)
    if (!raw.complete || raw.coverage < 0.75 || raw.confidence < 0.93 || !raw.text) return ''
    let best = '',
      top = 0,
      next = 0
    for (const row of docs) {
      let score = 0
      for (const t of input) if (row.terms.has(t)) score += Math.log(docs.length / df.get(t))
      if (score > top) {
        next = top
        top = score
        best = row.question
      } else if (score > next) next = score
    }
    if (top < 3.5 || top < 1.35 * next) return ''
    const check = ask(best)
    return check.complete && check.text === raw.text && check.confidence >= 0.8 ? raw.text : ''
  }
}
const soft = new Set(
  'work ground use form see idea know thing things language make help start consist cause speak run country'.split(
    ' ',
  ),
)
export function meaningIndex(features) {
  const freq = new Map()
  const docs = features.map(([question, body]) => {
    const title = new Set(terms(question))
    const set = new Set([...body, ...title])
    for (const t of set) freq.set(t, 1 + (freq.get(t) ?? 0))
    return { question, title, set }
  })
  const weight = (t) => Math.log(1 + docs.length / (freq.get(t) ?? 1))
  return (prompt) => {
    if (
      /\b(?:not|never|no|don't|isn't|can't|wasn't|won't|except|without|rather|instead|versus|vs|compare|difference|price|cost|today|latest|current|tomorrow|invented)\b/.test(
        prompt,
      )
    )
      return ''
    const tokens = terms(prompt)
    if (!tokens.length || tokens.length > 10) return ''
    const core = tokens.filter((t) => !soft.has(t))
    if (!core.length || core.some((t) => !freq.has(t))) return ''
    let high = 0,
      best = '',
      runner = 0
    for (const { question, title, set } of docs) {
      if (!core.every((t) => set.has(t))) continue
      if (/^who /.test(prompt) && !/\b(?:you|your|model a)\b/.test(prompt) && /\byou\b/.test(question))
        continue
      const hits = tokens.filter((t) => set.has(t))
      const onTopic = hits.some((t) => title.has(t))
      const reversed = tokens.includes('country') && set.has('capital') && hits.length >= 1
      if (!reversed && !onTopic && (hits.length < 2 || !hits.some((t) => freq.get(t) <= 3))) continue
      if (hits.length < 2 && !reversed && (!onTopic || title.size > 1 || core.length > 1)) continue
      if (tokens.includes('capital') && !set.has('capital')) continue
      if (tokens.includes('country') && !reversed && !title.has('country')) continue
      if (
        /^(?:who|when|where)\b/.test(prompt) &&
        !reversed &&
        !question.startsWith(prompt.split(' ')[0] + ' ')
      )
        continue
      if (
        /^how (?:old|long|big|heavy|fast|much|many)\b/.test(prompt) &&
        !question.startsWith(prompt.split(' ').slice(0, 2).join(' '))
      )
        continue
      let score = 0
      for (const t of hits) score += weight(t) * (title.has(t) ? 2 : 1)
      score /= Math.sqrt(1 + title.size)
      if (score > high) {
        runner = high
        high = score
        best = question
      } else if (score > runner) runner = score
    }
    return high > runner * 1.12 ? best : ''
  }
}
