import { compile } from 'buddy-lang/ml'
import network from './relations.json' with { type: 'json' }

// The model sees the direction of each step, never the entity names.
// An empty slot is [0, 0]. Class zero rejects an inconclusive path.
const predict = compile(network)
export function pathClass(path) {
  if (!path.length || path.length > 6) return 0
  const x = Array(12).fill(0)
  for (const [i, step] of path.entries()) x[2 * i + Number(step.reverse)] = 1
  const result = predict(x)
  return result.probabilities[result.class] >= 0.9 ? result.class : 0
}

// Each axis has its own graph. Height must never imply age, for example.
const degrees = new Map(),
  relations = new Map(),
  extremes = new Map()
for (const [axis, a, b, first, last] of [
  ['height', 'taller', 'shorter', 'tallest', 'shortest'],
  ['age', 'older', 'younger', 'oldest', 'youngest'],
  ['weight', 'heavier', 'lighter', 'heaviest', 'lightest'],
  ['speed', 'faster', 'slower', 'fastest', 'slowest'],
  ['size', 'larger', 'smaller', 'largest', 'smallest'],
  ['size', 'bigger', 'smaller', 'biggest', 'smallest'],
  ['price', 'more expensive', 'cheaper', 'most expensive', 'cheapest'],
  ['heat', 'hotter', 'colder', 'hottest', 'coldest'],
  ['time', 'earlier', 'later', 'earliest', 'latest'],
  ['level', 'higher', 'lower', 'highest', 'lowest'],
]) {
  relations.set(a + ' than', [axis, false])
  relations.set(b + ' than', [axis, true])
  degrees.set(a, first)
  degrees.set(b, last)
  extremes.set(first, [axis, false])
  extremes.set(last, [axis, true])
}
for (const [axis, a, b] of [
  ['time', 'before', 'after'],
  ['level', 'above', 'below'],
  ['side', 'left of', 'right of'],
  ['latitude', 'north of', 'south of'],
  ['longitude', 'east of', 'west of'],
  ['depth', 'in front of', 'behind'],
  ['inside', 'inside', 'contains'],
  ['inside', 'in', 'contains'],
]) {
  relations.set(a, [axis, false])
  relations.set(b, [axis, true])
}
const phrases = [...relations.keys()].sort((a, b) => b.length - a.length).join('|')
const comparison = new RegExp(
  '^(.+?) (?:is |was |comes |came |happens |happened )?(?:to the )?(' + phrases + ') (.+)$',
  'iu',
)
const proper = /^[\p{L}\p{N}][\p{L}\p{N}'’ -]{0,55}$/u
const stop =
  /\b(?:not|never|except|than|or|and|if|either|both|maybe|probably|might|only|unless|some|sometimes|usually|most|no|none|who|what|why|how|which|is|are|can|could|would|should|does|was|were|every|all|then|but|that|may)\b/i
function key(s) {
  return s
    .trim()
    .toLowerCase()
    .replace(/^(the|an?) /, '')
}
function singular(s) {
  const irregular = /\b(mice|people|children|geese)$/i.exec(s)
  if (irregular) {
    const noun = { mice: 'mouse', people: 'person', children: 'child', geese: 'goose' }
    return s.slice(0, irregular.index) + noun[irregular[1].toLowerCase()]
  }
  if (/(?:ches|shes|xes|zzes|sses)$/i.test(s)) return s.slice(0, -2)
  if (/ies$/i.test(s)) return s.slice(0, -3) + 'y'
  return s.replace(/([^sui])s$/i, '$1')
}
const valid = (s) => proper.test(s) && !stop.test(s) && s.split(' ').length <= 5
const unknown = 'I can’t tell from the facts provided.'
const conflict = 'The facts conflict, so I can’t draw a reliable conclusion.'
const limited = 'That chain is too complex. Try fewer facts or a shorter question.'
function edge(raw, line) {
  const text = raw.trim().replace(/\s+/g, ' ')
  if (!text || text.length > 150 || /[?]/.test(text)) return
  const m = comparison.exec(text)
  if (m) {
    const [axis, rev] = relations.get(m[2].toLowerCase())
    const a = m[1],
      b = m[3]
    if (!valid(a) || !valid(b)) return
    if (!/^(.+?) (?:is|was|comes|came|happens|happened|contains) /i.test(text)) return
    return { axis, a: rev ? b : a, b: rev ? a : b, text, line }
  }
  // Accept explicit categories and universal claims, without assuming that
  // an example of one category describes every member of that category.
  const kind = /^(?:(all|every|each|no) )?(.+?) (is (?:not )?(?:a kind of |an? )|are )(.+)$/iu.exec(text)
  if (kind) {
    if (/^are /i.test(kind[3]) && !kind[1]) return
    const plural = /^(all|no)$/i.test(kind[1])
    const a = plural ? singular(kind[2]) : kind[2]
    const b = /^are /i.test(kind[3]) ? singular(kind[4]) : kind[4]
    if (!valid(a) || !valid(b)) return
    const negative = /^no$/i.test(kind[1]) || /^is not /i.test(kind[3])
    return { axis: 'kind', a, b: negative ? '!' + key(b) : b, text, line }
  }
  const trait =
    /^(?:(all|every|each|no) )?(.+?) (can|cannot|can't|can’t|can not|has|have|needs?|(?:does|do) not (?:have|need)) (.+)$/iu.exec(
      text,
    )
  if (!trait) return
  const [, quantifier, subject, verb, value] = trait
  const a = /^(?:all|no)$/i.test(quantifier) ? singular(subject) : subject
  if (!valid(a) || !valid(value) || /^(?:i|we|it|you|they|me)$/i.test(a)) return
  const negative = /^(?:cannot|can't|can’t|can not|do(?:es)? not .+)$/i.test(verb)
  if (negative && /^no$/i.test(quantifier)) return
  const neg = negative || /^no$/i.test(quantifier)
  const relation = /needs?$/i.test(verb) ? 'needs:' : /^can/i.test(verb) ? 'can:' : 'has:'
  const b = (neg ? '!' : '') + relation + value
  return { axis: 'kind', a, b, text, line }
}

function sentences(source) {
  return source.split(/\r\n?|\n/).flatMap((row, i) =>
    row
      .split(/[.;!]+/)
      .map((s) => ({ s: s.trim(), line: i + 1 }))
      .filter((x) => x.s),
  )
}
function clauses(raw, line) {
  const s = raw.replace(/^if /i, '')
  const parts = s.split(/, (?:and )?| and /i).map((v) => edge(v, line))
  return parts.every(Boolean) ? parts : []
}

export function isFact(message) {
  if (
    !message ||
    /[?]/.test(message) ||
    /^(?:if|tell|give|help|write|show|say|explain|do|did|let|remember|forget|where|when|today|tomorrow|yesterday|it|i|we|you|they|he|she)\b/i.test(
      message,
    )
  )
    return false
  const rows = sentences(message)
  return (
    rows.length > 0 &&
    rows.every(({ s, line }) => {
      const facts = clauses(s, line)
      return (
        facts.length > 0 &&
        facts.every((f) => !/^(?:i|you|it|we|they|he|she|this|that|there|my name)$/i.test(f.a))
      )
    })
  )
}

function parseQuestion(text) {
  let q = text
    .trim()
    .replace(/[?.!]+$/, '')
    .replace(/^(?:so |then |tell me |can you tell me )/i, '')
  if (!q || q.length > 160) return
  let m = /^(?:who|which|what) (?:is|comes|came|was) (?:the )?(.+)$/i.exec(q)
  if (m) {
    const term = m[1].toLowerCase()
    const pair = term.match(/^([^,]+?),? (.+) or (.+)$/)
    if (pair) {
      const r = relations.get(pair[1] + ' than')
      if (r && valid(pair[2]) && valid(pair[3]))
        return { axis: r[0], rev: r[1], a: pair[2], b: pair[3], choice: true, term: pair[1] }
    }
    const r = extremes.get(
      (degrees.get(term) ?? term).replace(/^first$/, 'earliest').replace(/^last$/, 'latest'),
    )
    if (r) return { axis: r[0], rev: r[1], extreme: degrees.get(term) ?? term }
  }
  m = /^where (?:is|was) (.+)$/i.exec(q)
  if (m && valid(m[1])) return { axis: 'inside', a: m[1], where: true }
  m = /^(does|do) (.+?) (have|need|contain) (.+)$/i.exec(q)
  if (m) {
    const a = /^do$/i.test(m[1]) ? singular(m[2].replace(/^all /i, '')) : m[2]
    if (/^contain$/i.test(m[3])) return { axis: 'inside', a, b: m[4], rev: true }
    return { axis: 'kind', a, b: (/^need$/i.test(m[3]) ? 'needs:' : 'has:') + m[4] }
  }
  m = /^(are|can) (.+)$/i.exec(q)
  if (m) return { axis: 'kind', phrase: m[2], category: /^are$/i.test(m[1]) }
  m = /^(?:is|was|does|did) (.+)$/i.exec(q)
  if (m) {
    const r = comparison.exec(m[1].replace(/ (?:come|happen) (before|after) /i, ' $1 '))
    if (r && valid(r[1]) && valid(r[3])) {
      const [axis, rev] = relations.get(r[2].toLowerCase())
      return { axis, rev, a: r[1], b: r[3] }
    }
    const group = /^(.+?) (?:a kind of |an? )(.+)$/i.exec(m[1])
    if (group && valid(group[1]) && valid(group[2])) return { axis: 'kind', a: group[1], b: group[2] }
  }
}

function evidence(path, fromFile) {
  const quotes = [
    ...new Set(path.map(({ edge: e }) => (fromFile ? 'Line ' + e.line + ' · ' : '') + e.text + '.')),
  ]
  return '\n\n' + quotes.join('\n')
}

// Enumerate simple paths in either direction, bounded independently of the
// text limit. Every path, including a single edge, goes through the model.
function graph(edges, classify) {
  const names = new Map(),
    adjacent = new Map()
  function add(a, b, edge, reverse) {
    names.set(key(a), a)
    if (!adjacent.has(key(a))) adjacent.set(key(a), [])
    adjacent.get(key(a)).push({ to: key(b), edge, reverse })
  }
  for (const e of edges) {
    add(e.a, e.b, e, false)
    add(e.b, e.a, e, true)
  }
  // A cycle in an ordering makes the whole connected comparison unreliable,
  // including branches where the contradiction is beyond the queried pair.
  const checked = new Set()
  function cyclic(start) {
    if (checked.has(start)) return false
    const component = new Set([start])
    for (const id of component) for (const { to } of adjacent.get(id)) component.add(to)
    const visiting = new Set()
    function visit(id) {
      if (checked.has(id)) return false
      if (visiting.has(id)) return true
      visiting.add(id)
      for (const link of adjacent.get(id)) if (!link.reverse && visit(link.to)) return true
      visiting.delete(id)
      checked.add(id)
      return false
    }
    for (const id of component) if (visit(id)) return true
    return false
  }
  let budget = 4000
  function paths(start) {
    if (cyclic(start)) return { error: conflict }
    const seen = new Set([start]),
      queue = [{ at: start, steps: [], seen }],
      forward = new Map(),
      backward = new Map()
    for (const { at, steps, seen } of queue) {
      for (const link of adjacent.get(at) ?? []) {
        if (--budget < 0) return { error: limited }
        const next = link.to
        if (seen.has(next)) {
          if (next === at) return { error: conflict }
          continue
        }
        if (steps.length >= 6) continue
        const path = [...steps, link],
          direction = classify(path)
        if (direction === 1 && !forward.has(next)) forward.set(next, path)
        if (direction === 2 && !backward.has(next)) backward.set(next, path)
        if (forward.has(next) && backward.has(next)) return { error: conflict }
        queue.push({ at: next, steps: path, seen: new Set([...seen, next]) })
      }
    }
    return { forward, backward }
  }
  return { names, paths }
}

function solve(q, facts, fromFile, classify) {
  const edges = facts.filter((f) => f.axis === q.axis)
  if (!edges.length) return ''
  if (edges.length > 64) return limited
  const { names, paths } = graph(edges, classify)
  if (q.extreme) {
    if (names.size > 24) return limited
    let answer = ''
    for (const [id, name] of names) {
      const { forward, backward, error } = paths(id)
      if (error) return error
      const all = q.rev ? backward : forward
      if (all.size !== names.size - 1) continue
      const path = [...all.values()].flat()
      if (path.length > 48) return limited
      answer =
        name +
        ' is ' +
        (q.extreme === 'first' || q.extreme === 'last' ? '' : 'the ') +
        q.extreme +
        '.' +
        evidence(path, fromFile)
      if (answer.length > 3900) return limited
    }
    return answer || unknown
  }
  let { a, b } = q
  if (q.phrase) {
    const words = q.phrase.split(' ')
    // Match the longest known subject before the verb, keeping names like "A".
    for (let i = words.length - 1; i > 0; i--) {
      const subject = words.slice(0, i).join(' ')
      const id = q.category || /^all /i.test(subject) ? singular(subject.replace(/^all /i, '')) : subject
      if (!names.has(key(id))) continue
      a = id
      const rest = words.slice(i).join(' ')
      b = q.category ? singular(rest) : 'can:' + rest
      break
    }
  }
  if (!a || !names.has(key(a))) return ''
  const { forward, backward, error } = paths(key(a))
  if (error) return error
  if (q.where) {
    if (!forward.size) return unknown
    const pathsToContainers = [...forward.values()].sort((a, b) => b.length - a.length)
    const path = pathsToContainers[0]
    if (pathsToContainers.length > 1 && pathsToContainers[1].length === path.length) return unknown
    return names.get(key(a)) + ' is inside ' + names.get(path.at(-1).to) + '.' + evidence(path, fromFile)
  }
  if (q.axis === 'kind') {
    for (const id of forward.keys()) if (forward.has('!' + id)) return conflict
    const yes = forward.get(key(b)),
      no = forward.get('!' + key(b))
    if (yes && no) return conflict
    if (yes || no) return (yes ? 'Yes.' : 'No.') + evidence(yes || no, fromFile)
    return unknown
  }
  const yes = (q.rev ? backward : forward).get(key(b)),
    no = (q.rev ? forward : backward).get(key(b))
  if (!yes && !no) return unknown
  const answer = q.choice ? names.get(key(yes ? a : b)) + ' is ' + q.term + '.' : yes ? 'Yes.' : 'No.'
  return answer + evidence(yes || no, fromFile)
}

function request(message) {
  const rows = sentences(message)
  if (!rows.length) return null
  const last = rows.pop()
  const pieces = last.s.split(
    /(?:, | and )(?=(?:then |so )?(?:what|who|is|are|was|where|which|can|does|do|did) )/i,
  )
  const q = parseQuestion(pieces.pop())
  return q ? { q, extra: [...rows.map((row) => row.s), ...pieces] } : null
}

export function relationContext(message, previous) {
  const parts = request(message)?.extra
  if (!parts?.length) return previous
  if (parts.some((s) => !clauses(s, 0).length)) return ''
  return parts.join('\n')
}

export function relationReader(source = '', fromFile = false, classify = pathClass) {
  const facts = sentences(source).flatMap(({ s, line }) => clauses(s, line))
  return function infer(message, previous = '') {
    const input = request(message)
    if (!input) return ''
    const { q, extra } = input
    if (fromFile) return extra.length ? '' : solve(q, facts, true, classify)
    const additional = extra.length ? extra : previous.split('\n').filter(Boolean)
    const parsed = additional.map((s) => clauses(s, 0))
    if (parsed.some((group) => !group.length)) return unknown
    const result = solve(q, [...facts, ...parsed.flat()], false, classify)
    return result || (extra.length ? unknown : '')
  }
}
