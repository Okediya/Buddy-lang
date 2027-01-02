import { createApp, parseApp } from './app.js'
import { parseChat, chatLine, chatLimits, chatPlan, chatRanges } from './chat/plan.js'
import { dialoguePlan, dialogueLine, dialogueRanges, dialogueBits, dialogueLimit } from './dialogues.js'
import { maxMerges } from './chat/bytepair.js'
import { parsePretrain, pretrainLine, languageRanges, objectives, parameterCount } from './pretrain.js'
import {
  parse,
  format,
  kinds,
  props,
  labels,
  enums,
  ranges,
  limits,
  integers,
  boundsFor,
  sceneLimit,
} from './language.js'
import { caps, activations, parseModel, formatModel, plan, modelRanges } from './model-language.js'
import { bounds, operators, parseNetwork, formatNetwork } from './network.js'
import { BuddyError, sourceLimit } from './syntax.js'
import { isPainting, paintLimit, paintLine, paintNodes, parsePainting } from './painting.js'
import { parsePhoto, photoLine } from './photo.js'
import { parseVideoEdit, videoEditLine, editEffects, transformEffects } from './video-edit.js'
import { parseVoice, voiceLine, voiceOptions, voiceLimits, sounds, instruments } from './voice.js'

export { BuddyError }
function program(source) {
  if (typeof source === 'string' && source.length <= paintLimit && isPainting(source)) return 'painting'
  if (
    typeof source === 'string' &&
    source.length > sourceLimit &&
    source.length <= sceneLimit(source) &&
    /^(?:[ \t]*\/\/[^\n]*\n)*\s*world\s/.test(source)
  )
    return 'world'
  if (typeof source !== 'string' || source.length > sourceLimit)
    throw new BuddyError('E_SOURCE', 'Use up to 65536 characters')
  for (const line of source.split('\n')) {
    const s = line.trimStart()
    if (s && !s.startsWith('//')) return s.split(/\s+/, 1)[0]
  }
  return 'world'
}
export function parseProgram(source) {
  switch (program(source)) {
    case 'dialogues':
      return dialoguePlan(source).nodes
    case 'pretrain':
      return parsePretrain(source)
    case 'chat':
      return parseChat(source)
    case 'voice':
      return parseVoice(source)
    case 'videoedit':
      return parseVideoEdit(source)
    case 'photo':
      return [parsePhoto(source)]
    case 'painting':
      return parsePainting(source)
    case 'app': {
      const { label, description } = parseApp(source)
      const lines = source.split(/\r?\n/)
      const start = lines.findIndex((l) => l.trim() && !l.trim().startsWith('//'))
      return [
        { kind: 'app', label, description },
        ...lines
          .slice(start + 1)
          .filter((l) => l.trim())
          .map((line) => ({ kind: 'statement', line })),
      ]
    }
    case 'model':
      return parseModel(source)
    case 'network':
      return parseNetwork(source).nodes
    default:
      return parse(source)
  }
}
export function check(source) {
  const diagnostics = []
  let kind, summary
  try {
    kind = program(source)
    if (kind === 'dialogues') {
      const { nodes, train, valid } = dialoguePlan(source)
      summary = {
        title: nodes[0].label,
        train: train.length,
        valid: valid.length,
        turns: train.reduce((n, row) => n + row.length / 2, 0),
      }
    } else if (kind === 'pretrain') {
      const [config] = parsePretrain(source)
      const { label, objective, vocabulary, width } = config
      summary = { title: label, objective, vocabulary, maxParameters: parameterCount(vocabulary, width) }
    } else if (kind === 'chat') {
      const { config, inputs, outputs, parameters, rows } = chatPlan(source)
      summary = {
        title: config.label,
        ...(config.bytepair === undefined ? {} : { tokenizer: 'bytepair', merges: inputs.length - 256 }),
        vocabulary: inputs.length + outputs.length + 4,
        parameters,
        examples: rows.length,
      }
    } else if (kind === 'voice') {
      const [header, ...events] = parseVoice(source)
      summary = {
        title: header.label,
        lines: events.filter((n) => n.kind === 'say').length,
        sounds: events.filter((n) => n.kind === 'sound').length,
        notes: events.filter((n) => n.kind === 'note').length,
      }
    } else if (kind === 'videoedit') {
      const nodes = parseVideoEdit(source)
      summary = { title: nodes[0].label, duration: nodes[0].duration, objects: nodes.filter(n=>n.kind==='object').length, effects: nodes.filter(n=>n.kind==='effect'||n.kind==='transform').length }
    } else if (kind === 'photo') {
      const { label, depth, focus } = parsePhoto(source)
      summary = { title: label, depth, focus }
    } else if (kind === 'painting') {
      const nodes = parsePainting(source)
      const { label, width, height } = nodes[0]
      const layers = nodes.filter((n) => n.kind === 'layer').length
      summary = { title: label, width, height, layers, dabs: nodes.length - 1 - layers }
    } else if (kind === 'app') {
      const app = createApp(source)
      summary = {
        title: app.title,
        events: parseApp(source)
          .body.filter((n) => n.kind === 'on')
          .map((n) => n.id),
      }
    } else if (kind === 'model') {
      const nodes = parseModel(source, diagnostics)
      if (!diagnostics.length) {
        const p = plan(nodes)
        summary = {
          parameters: p.parameters,
          work: p.work,
          samples: p.samples.length,
          tests: p.tests.length,
        }
      }
    } else if (kind === 'network') {
      const { shape, parameters, ops } = parseNetwork(source)
      summary = { shape, parameters, ops }
    } else {
      kind = 'world'
      summary = { objects: parse(source, diagnostics).length - 1 }
    }
  } catch (e) {
    if (!(e instanceof BuddyError)) throw e
    diagnostics.push(e.diagnostic)
  }
  return {
    ok: !diagnostics.length,
    kind: kind ?? 'unknown',
    diagnostics,
    ...(!diagnostics.length ? { summary } : {}),
  }
}
const number = (minimum, maximum, type = 'number') => ({ type, minimum, maximum })
const int = (lo, hi) => number(lo, hi, 'integer')
const string = (maxLength) => ({
  type: 'string',
  minLength: 1,
  maxLength,
  pattern: '^[^\\u0000-\\u001f]+$',
})
const array = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems })
const label = string(limits.label)
const node = (kind, properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties: { kind: { const: kind }, ...properties },
  required: ['kind', ...required],
  additionalProperties: false,
})
function sceneNode(kind) {
  const properties = { label }
  for (const [key, v] of Object.entries(props({ kind }))) {
    if (key === 'kind') continue
    properties[key] = Array.isArray(v)
      ? array(number(...ranges[key]), 3, 3)
      : typeof v === 'number'
        ? (integers.has(key) ? int : number)(...boundsFor(kind, key))
        : typeof v === 'boolean'
          ? { type: 'boolean' }
          : enums[key]
            ? { enum: enums[key] }
            : limits[key]
              ? string(limits[key])
              : { type: 'string', pattern: '^#[a-fA-F0-9]{6}$' }
  }
  if (kind === 'sculpt') return node(kind, properties, ['bands'])
  return node(kind, properties, labels.includes(kind) ? ['label'] : [])
}
function contracts(kind) {
  if (kind === 'dialogues')
    return [
      node(
        'dialogues',
        {
          label: string(80),
          bits: { enum: dialogueBits },
          ...Object.fromEntries(
            Object.entries(dialogueRanges).map(([key, r]) => [
              key,
              (key === 'rate' ? number : int)(...r),
            ]),
          ),
        },
        ['label'],
      ),
      ...['pair', 'validate', 'then'].map((kind) =>
        node(kind, { label: string(4096), reply: string(4096) }),
      ),
      node('also', { label: string(4096) }),
    ]
  if (kind === 'pretrain')
    return [
      node('pretrain', {
        label: string(80),
        objective: { enum: objectives },
        ...Object.fromEntries(
          Object.entries(languageRanges).map(([k, r]) => [k, (k === 'rate' ? number : int)(...r)]),
        ),
      }),
    ]
  if (kind === 'chat')
    return [
      node(
        'chat',
        {
          label: string(80),
          bytepair: int(0, maxMerges),
          ...Object.fromEntries(
            Object.entries(chatRanges).map(([key, range]) => [
              key,
              (key === 'rate' ? number : int)(...range),
            ]),
          ),
        },
        ['label', ...Object.keys(chatRanges)],
      ),
      node('pair', {
        label: string(320),
        reply: { ...string(900), pattern: '^[^\\u0000-\\u0009\\u000b-\\u001f]+$' },
      }),
      node('also', { label: string(320) }),
    ]
  if (kind === 'voice') {
    const options = (key) =>
      Object.fromEntries(
        Object.entries(voiceOptions[key]).map(([name, range]) => [
          name,
          name === 'speaker' ? { enum: range } : number(...range),
        ]),
      )
    return [
      node('voice', { label, ...options('voice') }, ['label']),
      node('say', { label: string(voiceLimits.line), ...options('say') }, ['label']),
      node('sound', { sound: { enum: sounds }, ...options('sound') }, ['sound']),
      node('note', { instrument: { enum: instruments }, hz: number(25, 4000), ...options('note') }, [
        'instrument',
        'hz',
      ]),
      node('pause', { seconds: number(0.01, 60) }),
    ]
  }
  if (kind === 'videoedit')
    return [node('videoedit', {label:string(96),duration:number(.01,600)}), node('object',{label:string(32),name:string(96)}), node('key',{label:string(32),time:number(0,600),x:number(0,1),y:number(0,1),width:number(.005,1),height:number(.005,1),depth:number(0,1),confidence:number(0,1)}), node('effect',{label:string(32),start:number(0,600),end:number(0,600),effect:{enum:editEffects},amount:number(0,1),color:{type:'string',pattern:'^#[a-fA-F0-9]{6}$'}}), node('transform',{label:string(32),start:number(0,600),end:number(0,600),effect:{enum:transformEffects},dx:number(-1,1),dy:number(-1,1),scale:number(.25,3),rotation:number(-180,180)})]
  if (kind === 'photo')
    return [node('photo', { label: string(96), depth: number(0, 1), focus: number(0, 1) }, ['label'])]
  if (kind === 'painting')
    return [
      node('painting', {
        label: string(96),
        width: int(1, 4096),
        height: int(1, 4096),
        ground: { type: 'string', pattern: '^#[a-fA-F0-9]{6}$' },
        grain: number(0, 32),
        seed: int(0, 2147483647),
      }),
      node('layer', { label: string(96), strength: number(0, 2) }),
      node('dab', {
        at: array(number(-4096, 8192), 2, 2),
        radii: array(number(0.5, 4096), 2, 2),
        turn: number(-360, 360),
        tint: array(number(-255, 255), 3, 3),
      }),
    ]
  if (kind === 'app')
    return [
      node('app', { label, description: string(320) }),
      node('statement', {
        line: { type: 'string', minLength: 1, maxLength: 65536, pattern: '^[^\\r\\n]+$' },
      }),
    ]
  if (kind === 'world') return [sceneNode('world'), ...kinds.map(sceneNode)]
  if (kind === 'network')
    return [
      node('network', { label, input: { enum: ['shape', 'tokens'] }, shape: array(int(1, 4096), 1, 4) }),
      ...Object.entries(operators).map(([op, fields]) =>
        node(op, Object.fromEntries(fields.map((f) => [f, int(1, bounds[f])]))),
      ),
    ]
  if (kind !== 'model')
    throw new BuddyError(
      'E_KIND',
      'Choose world, voice, painting, photo, videoedit, app, chat, dialogues, pretrain, model or network',
    )
  const spec = Object.fromEntries(
    Object.entries(modelRanges).map(([k, r]) => [k, (k === 'rate' ? number : int)(...r)]),
  )
  const { inputs, classes, outputs, seed, units, epochs, rate } = spec
  const vector = array(number(-caps.magnitude, caps.magnitude), 1, caps.width)
  return [
    {
      ...node('model', { label, inputs, classes, outputs, seed }, ['label', 'inputs']),
      oneOf: [{ required: ['classes'] }, { required: ['outputs'] }],
    },
    node('dense', { units, activation: { enum: activations } }),
    node('train', { epochs, rate }, []),
    node('sample', { x: vector, y: vector }),
    node('test', { x: vector, y: vector }),
    node('predict', { x: vector }),
  ]
}
export function schema(kind = 'world') {
  const [head, ...tail] = contracts(kind)
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'array',
    minItems: kind === 'dialogues' ? 3 : ['network', 'voice', 'chat'].includes(kind) ? 2 : 1,
    maxItems: {
      dialogues: 1 + dialogueLimit,
      pretrain: 1,
      chat: 1 + chatLimits.rows,
      voice: voiceLimits.events + voiceLimits.notes + 1,
      photo: 1,
      videoedit: 600,
      painting: paintNodes,
      world: 181,
      network: 33,
      app: 32768,
      model: 8550,
    }[kind],
    prefixItems: [head],
    items: tail.length ? { oneOf: tail } : false,
  }
}
function matches(v, s) {
  if (s.const !== undefined) return v === s.const
  if (s.enum) return s.enum.includes(v)
  if (s.type === 'array') {
    if (!Array.isArray(v) || v.length < s.minItems || v.length > s.maxItems) return false
    for (let i = 0; i < v.length; i++) if (!matches(v[i], s.items)) return false
    return true
  }
  if (s.type === 'string')
    return typeof v === 'string' && v.length <= (s.maxLength ?? 7) && new RegExp(s.pattern).test(v)
  if (s.type === 'boolean') return typeof v === 'boolean'
  return (
    Number.isFinite(v) &&
    v >= s.minimum &&
    v <= s.maximum &&
    (s.type !== 'integer' || Number.isInteger(v))
  )
}
// Accept plain JSON only. Validate fields before concatenation and parse the result
// again to enforce order, cross-line constraints and source-level budgets.
export function emit(nodes) {
  const fail = (i) => {
    throw new BuddyError(
      'E_AST',
      'Invalid JSON node ' + (i + 1),
      { line: i + 1 },
      'Inspect the JSON schema and use typed fields.',
    )
  }
  if (!Array.isArray(nodes) || !nodes.length) fail(0)
  const kind = nodes[0]?.kind
  if (nodes.length > (kind === 'painting' ? paintNodes : 32768)) fail(0)
  const specs = new Map(contracts(kind).map((s) => [s.properties.kind.const, s]))
  let source = ''
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i],
      s = specs.get(n?.kind)
    if (!s || (i === 0) !== (n.kind === kind) || s.required.some((k) => !Object.hasOwn(n, k))) fail(i)
    if (kind === 'model' && i === 0 && Object.hasOwn(n, 'classes') === Object.hasOwn(n, 'outputs'))
      fail(i)
    for (const k of Object.keys(n))
      if (!Object.hasOwn(s.properties, k) || !matches(n[k], s.properties[k])) fail(i)
    if (kind === 'dialogues') source += dialogueLine(n)
    else if (kind === 'pretrain') source += pretrainLine(n)
    else if (kind === 'chat') source += chatLine(n)
    else if (kind === 'voice') source += voiceLine(n)
    else if (kind === 'app')
      source +=
        i === 0
          ? 'app ' + JSON.stringify(n.label) + ' description ' + JSON.stringify(n.description) + '\n'
          : n.line + '\n'
    else if (kind === 'photo') source += photoLine(n)
    else if (kind === 'videoedit') source += videoEditLine(n)
    else if (kind === 'painting') source += paintLine(n) + '\n'
    else if (kind === 'network' && i === 0) source = formatNetwork([n])
    else if (kind === 'network')
      source += [n.kind, ...operators[n.kind].map((k) => n[k])].join(' ') + '\n'
    else source += (kind === 'model' ? formatModel : format)([n])
    if (
      source.length >
      (kind === 'painting' ? paintLimit : kind === 'world' ? sceneLimit(source) : sourceLimit)
    )
      fail(i)
  }
  if (kind === 'app') createApp(source)
  else parseProgram(source)
  return source
}
