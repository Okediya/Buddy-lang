import { cursor, scan, types, typed, fail, evaluator } from './expressions.js'
import { sourceLimit } from './syntax.js'
import { parse as parseScene } from './language.js'

const blocks = ['if', 'for', 'component', 'on', 'grid', 'section']
const view = ['grid', 'section', 'heading', 'text', 'image', 'button', 'animate', 'use', 'scene']
const event = ['set', 'call']
const top = ['component', 'fn', 'on', 'state']
const keywords = [...view, ...event, ...top, 'if', 'for', 'let']
function statement(tokens, root, handler) {
  const { take, name, peek, here, expr, list, quoted } = cursor(tokens)
  const at = here(),
    kind = take()
  const n = { kind, at }
  function type() {
    take(':')
    if (!types.includes(peek())) fail(here(), 'Expected number, bool, string or tensor', 'E_TYPE')
    return take()
  }
  const params = () => list('(', ')', () => ({ id: name(), type: type() }))
  if (root) {
    if (kind !== 'app') fail(at, 'Start with app "Title" description "Summary"')
    n.label = quoted()
    take('description')
    n.description = quoted()
    if (!n.label.trim() || !n.description.trim() || n.label.length > 80 || n.description.length > 320)
      fail(at, 'Supply a title (1–80) and description (1–320)')
  } else {
    if (!keywords.includes(kind)) fail(at, 'Unknown statement ' + kind.slice(0, 40))
    if ((handler && view.includes(kind)) || (!handler && event.includes(kind)))
      fail(at, 'Unexpected ' + kind + ' in this block')
    switch (kind) {
      case 'let':
      case 'state':
        n.id = name()
        n.type = type()
        take('=')
        n.value = expr()
        break
      case 'fn':
      case 'component':
        n.id = name()
        n.params = params()
        if (new Set(n.params.map((p) => p.id)).size !== n.params.length) fail(at, 'Duplicate parameter')
        if (kind === 'fn') {
          n.type = type()
          take('=')
          n.value = expr()
        }
        break
      case 'for':
        n.id = name()
        take('in')
        n.value = expr()
        break
      case 'on':
        n.id = name()
        break
      case 'set':
        n.id = name()
        take('=')
        n.value = expr()
        break
      case 'use':
      case 'call':
        n.id = name()
        n.args = list('(', ')', () => expr())
        if (kind === 'call') {
          take('->')
          n.target = name()
        }
        break
      case 'button':
        n.value = expr()
        take(',')
        n.id = name()
        break
      case 'image':
        n.id = name()
        take(',')
        n.value = expr()
        break
      case 'animate':
        n.duration = expr()
        take(',')
        n.iterations = expr()
        take(',')
        n.frames = expr()
        break
      case 'section':
        break
      default:
        n.value = expr()
    }
  }
  if (peek()) fail(here(), 'Unexpected token ' + peek().slice(0, 40))
  if (blocks.includes(kind) || root) n.body = []
  return n
}
export function parseApp(source) {
  if (typeof source !== 'string' || source.length > sourceLimit)
    fail({}, 'Use up to 65536 characters', 'E_LIMIT')
  let root
  const stack = []
  for (const [i, text] of source.split(/\r?\n/).entries()) {
    const tokens = scan(text, i + 1)
    if (!tokens.length) continue
    const at = tokens[0]
    if (!root) {
      root = statement(tokens, true, false)
      stack.push(root)
      continue
    }
    const parent = stack.at(-1)
    if (tokens.length === 1 && at.word === 'end') {
      if (stack.length === 1) fail(at, 'Unexpected end')
      stack.pop()
    } else if (tokens.length === 1 && at.word === 'else') {
      if (parent.kind !== 'if' || parent.otherwise) fail(at, 'Unexpected else')
      parent.otherwise = []
    } else {
      const n = statement(tokens, false, stack[1]?.kind === 'on')
      if (top.includes(n.kind) && stack.length !== 1) fail(at, 'Declare ' + n.kind + ' at top level')
      const body = parent.otherwise ?? parent.body
      body.push(n)
      if (n.body) stack.push(n)
      if (stack.length > 24) fail(at, 'Too many nested blocks', 'E_LIMIT')
    }
  }
  if (!root) fail({}, 'Add an app declaration')
  if (stack.length > 1) fail(stack.at(-1).at, 'Missing end')
  return root
}

export function createApp(source, { capabilities = {} } = {}) {
  const root = parseApp(source)
  const fns = new Map(),
    components = new Map(),
    handlers = new Map(),
    stateTypes = new Map()
  const groups = { fn: fns, component: components, on: handlers, state: stateTypes }
  for (const n of root.body) {
    if (!top.includes(n.kind)) continue
    const map = groups[n.kind]
    if (map.has(n.id)) fail(n.at, 'Duplicate ' + n.kind + ' ' + n.id)
    map.set(n.id, n)
  }
  let state = new Map(),
    tree,
    busy = false
  function* run(body, draft) {
    let left = 100000,
      objects = 0,
      calls = 0,
      scenes = 0
    function spend(cost, at) {
      left -= cost
      if (left < 0) fail(at, 'Exceeded the 100000 step budget', 'E_BUDGET')
    }
    const evaluate = evaluator(fns, spend, draft)
    function assign(key, value, at) {
      const decl = stateTypes.get(key)
      if (!decl) fail(at, 'Unknown state ' + key, 'E_NAME')
      draft.set(key, typed(value, decl.type, at))
    }
    function* walk(lines, scope, out, depth) {
      if (depth > 24) fail(lines[0]?.at ?? root.at, 'Component nesting exceeds 24', 'E_LIMIT')
      for (const n of lines) {
        const { kind, id, at } = n
        spend(1, at)
        const ev = (node) => evaluate(node, scope)
        const value = () => ev(n.value)
        function bind(local, key, v) {
          if (stateTypes.has(key)) fail(at, 'Cannot shadow state ' + key, 'E_NAME')
          local.set(key, v)
        }
        if (kind === 'state') {
          if (!draft.has(id)) assign(id, value(), at)
          continue
        }
        if (top.includes(kind)) continue
        if (kind === 'let') {
          if (scope.has(id)) fail(at, 'Duplicate binding ' + id)
          bind(scope, id, typed(value(), n.type, at))
        } else if (kind === 'if') {
          const branch = typed(value(), 'bool', at) ? n.body : (n.otherwise ?? [])
          yield* walk(branch, new Map(scope), out, depth + 1)
        } else if (kind === 'for') {
          const values = typed(value(), 'tensor', at)
          if (values.length > 128) fail(at, 'Use at most 128 iterations', 'E_LIMIT')
          for (const v of values) {
            spend(1 + scope.size, at)
            const local = new Map(scope)
            bind(local, id, v)
            yield* walk(n.body, local, out, depth + 1)
          }
        } else if (kind === 'use') {
          const component = components.get(id)
          if (!component || n.args.length !== component.params.length)
            fail(at, 'Unknown component or wrong arity for ' + id)
          const local = new Map()
          component.params.forEach((p, i) => bind(local, p.id, typed(ev(n.args[i]), p.type, at)))
          yield* walk(component.body, local, out, depth + 1)
        } else if (kind === 'set') {
          assign(id, value(), at)
        } else if (kind === 'call') {
          if (!Object.hasOwn(capabilities, id) || typeof capabilities[id] !== 'function')
            fail(at, 'Host has not granted ' + id, 'E_ACCESS')
          if (!stateTypes.has(n.target)) fail(at, 'Unknown state ' + n.target)
          if (++calls > 16) fail(at, 'Limit of 16 host calls per event', 'E_LIMIT')
          const args = n.args.map(ev)
          const result = yield { id, args: structuredClone(args) }
          assign(n.target, result, at)
          if (Array.isArray(result)) draft.set(n.target, structuredClone(result))
        } else if (kind === 'animate') {
          const node = out.at(-1)
          if (!node || node.animation) fail(at, 'Place animate immediately after an element')
          const duration = ev(n.duration),
            iterations = ev(n.iterations),
            frames = typed(ev(n.frames), 'tensor', at)
          if (
            !Number.isInteger(duration) ||
            duration < 1 ||
            duration > 60000 ||
            !Number.isInteger(iterations) ||
            iterations < 1 ||
            iterations > 100
          )
            fail(at, 'Duration 1–60000 ms and iterations 1–100 required')
          if (
            frames.length < 2 ||
            frames.length > 64 ||
            frames[0][0] !== 0 ||
            frames.at(-1)[0] !== 1 ||
            frames.some(
              (f, i) =>
                f.length !== 6 ||
                (i > 0 && f[0] <= frames[i - 1][0]) ||
                Math.abs(f[1]) > 4096 ||
                Math.abs(f[2]) > 4096 ||
                f[3] < 0 ||
                f[3] > 10 ||
                Math.abs(f[4]) > 3600 ||
                f[5] < 0 ||
                f[5] > 1,
            )
          )
            fail(at, 'Use 2–64 ordered [offset,x,y,scale,degrees,opacity] frames from 0 to 1')
          node.animation = { duration, iterations, frames }
        } else {
          if (++objects > 512) fail(at, 'Use up to 512 elements', 'E_LIMIT')
          const node = { kind }
          if (kind === 'section' || kind === 'grid') {
            node.children = []
            if (kind === 'grid') {
              node.width = typed(value(), 'number', at)
              if (node.width < 100 || node.width > 1600) fail(at, 'Grid minimum must be 100–1600')
            }
            yield* walk(n.body, new Map(scope), node.children, depth + 1)
          } else {
            node.text = typed(value(), 'string', at)
            spend(node.text.length, at)
            if (kind !== 'text' && !node.text.trim()) fail(at, 'Supply a nonempty accessible label')
            if (kind === 'button' && !handlers.has(id)) fail(at, 'Unknown event ' + id, 'E_NAME')
            if (kind === 'scene') {
              if (++scenes > 4) fail(at, 'Limit of four 3D scenes per view', 'E_LIMIT')
              parseScene(node.text)
            }
            if (id) node.id = id
          }
          out.push(node)
        }
      }
    }
    // Resolve state from the draft on each read, including inside nested loops.
    const scope = new Map()
    const nodes = []
    yield* walk(body, scope, nodes, 0)
    return nodes
  }
  const render = (draft) => run(root.body, draft).next().value
  tree = render(state)
  return {
    title: root.label,
    description: root.description,
    view: () => structuredClone(tree),
    state: () => structuredClone(Object.fromEntries(state)),
    async dispatch(id) {
      if (busy) fail(root.at, 'Another event is running', 'E_BUSY')
      const handler = handlers.get(id)
      if (!handler) fail(root.at, 'Unknown event ' + id, 'E_NAME')
      busy = true
      try {
        const draft = new Map(state)
        const task = run(handler.body, draft)
        let step = task.next()
        while (!step.done) {
          const { id, args } = step.value
          step = task.next(await capabilities[id](...args))
        }
        const next = render(draft)
        state = draft
        tree = next
        return this.view()
      } finally {
        busy = false
      }
    },
  }
}
