import { BuddyError } from './syntax.js'

const precedence = new Map([
  ['or', 1],
  ['and', 2],
  ['==', 3],
  ['!=', 3],
  ['>', 4],
  ['>=', 4],
  ['<', 4],
  ['<=', 4],
  ['+', 5],
  ['-', 5],
  ['*', 6],
  ['/', 6],
  ['%', 6],
])
const functions = [
  'str',
  'round',
  'abs',
  'sqrt',
  'sin',
  'cos',
  'range',
  'at',
  'sum',
  'mean',
  'transpose',
  'matmul',
  'add',
  'mul',
  'softmax',
]
export const types = ['number', 'string', 'bool', 'tensor']
export function fail(at, message, code = 'E_SCRIPT') {
  throw new BuddyError(code, message, at)
}
export function scan(text, line) {
  const tokens = []
  const re =
    /\s+|\/\/.*|"(?:[^"\\]|\\.)*"|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|->|==|!=|<=|>=|[\[\](),:+*/%<>=-]/gy
  let pos = 0
  while (pos < text.length) {
    const m = re.exec(text)
    if (!m) fail({ line, column: pos + 1 }, 'Expected an expression token')
    if (m[0].startsWith('//')) break
    if (!/^\s/.test(m[0])) tokens.push({ word: m[0], line, column: pos + 1 })
    pos = re.lastIndex
    if (tokens.length > 512) fail({ line }, 'Use up to 512 tokens on one line', 'E_LIMIT')
  }
  return tokens
}
export function cursor(tokens) {
  let i = 0
  const here = () =>
    tokens[i] ?? { line: tokens.at(-1).line, column: tokens.at(-1).column + tokens.at(-1).word.length }
  const peek = () => tokens[i]?.word
  const take = (expected) => {
    if (!peek() || (expected && peek() !== expected))
      fail(here(), 'Expected ' + (expected ?? 'an expression'))
    return tokens[i++].word
  }
  function name() {
    if (!/^[a-zA-Z_]\w*$/.test(peek() ?? '') || ['true', 'false', 'not', 'and', 'or'].includes(peek()))
      fail(here(), 'Expected an identifier')
    return take()
  }
  function quoted() {
    if (!peek()?.startsWith('"')) fail(here(), 'Expected a quoted string')
    try {
      return JSON.parse(take())
    } catch {
      fail(tokens[i - 1], 'Invalid string escape')
    }
  }
  function list(open, close, read) {
    take(open)
    const values = []
    if (peek() !== close) {
      values.push(read())
      while (peek() === ',') {
        take()
        values.push(read())
      }
    }
    take(close)
    return values
  }
  function expr(min = 0, depth = 0) {
    if (depth > 32) fail(here(), 'Expression nesting exceeds 32', 'E_LIMIT')
    const at = here(),
      s = peek()
    const inner = () => expr(0, depth + 1)
    let a
    if (s === '-' || s === 'not') a = { op: take(), at, right: expr(7, depth + 1) }
    else if (s === '(') {
      take()
      a = inner()
      take(')')
    } else if (s === '[') a = { op: 'tensor', at, args: list('[', ']', inner) }
    else if (s?.startsWith('"')) a = { op: 'literal', at, value: quoted() }
    else if (s === 'true' || s === 'false') a = { op: 'literal', at, value: take() === 'true' }
    else if (s && Number.isFinite(Number(s))) a = { op: 'literal', at, value: Number(take()) }
    else {
      const id = name()
      a = peek() === '(' ? { op: 'call', at, id, args: list('(', ')', inner) } : { op: 'var', at, id }
    }
    while (precedence.has(peek()) && precedence.get(peek()) >= min) {
      const loc = here(),
        op = take()
      a = { op, at: loc, left: a, right: expr(precedence.get(op) + 1, depth + 1) }
    }
    return a
  }
  return { here, peek, take, name, quoted, list, expr }
}

export function tensorShape(value, at) {
  if (!Array.isArray(value) || !value.length || value.length > 4096)
    fail(at, 'Expected a nonempty vector or matrix', 'E_SHAPE')
  const matrix = Array.isArray(value[0])
  const width = matrix ? value[0].length : 1
  if (!width || width * value.length > 4096) fail(at, 'Tensors allow 4096 elements', 'E_LIMIT')
  for (let i = 0; i < value.length; i++) {
    if (!matrix) {
      if (!Number.isFinite(value[i])) fail(at, 'Expected finite numbers', 'E_NUMBER')
    } else {
      const row = value[i]
      if (!Array.isArray(row) || row.length !== width) fail(at, 'Use a rectangular matrix', 'E_SHAPE')
      for (let j = 0; j < width; j++)
        if (!Number.isFinite(row[j])) fail(at, 'Expected finite matrix values', 'E_NUMBER')
    }
  }
  return matrix ? [value.length, width] : [value.length]
}
export function typed(value, type, at) {
  if (type === 'tensor') tensorShape(value, at)
  else if (
    type === 'number'
      ? !Number.isFinite(value)
      : type === 'bool'
        ? typeof value !== 'boolean'
        : typeof value !== 'string' || value.length > 4096
  )
    fail(at, 'Expected ' + type + ' within supported limits', 'E_TYPE')
  return value
}
const sized = (n, f) => Array.from({ length: n }, (_, i) => f(i))
function builtin(name, args, at, spend) {
  const n = args[0],
    m = args[1],
    num = (v) => typed(v, 'number', at)
  if (args.length !== (['matmul', 'add', 'mul', 'at'].includes(name) ? 2 : 1))
    fail(at, 'Wrong argument count for ' + name)
  if (name === 'str') return typed(Array.isArray(n) ? JSON.stringify(n) : String(n), 'string', at)
  if (['round', 'abs', 'sqrt', 'sin', 'cos'].includes(name)) return num(Math[name](num(n)))
  if (name === 'range') {
    if (!Number.isInteger(n) || n < 1 || n > 128) fail(at, 'range expects 1–128', 'E_LIMIT')
    return sized(n, (i) => i)
  }
  const [rows, cols] = tensorShape(n, at)
  spend(rows * (cols ?? 1))
  if (name === 'at') {
    if (!Number.isInteger(m) || m < 0 || m >= rows) fail(at, 'Index out of bounds', 'E_SHAPE')
    return n[m]
  }
  if (name === 'sum' || name === 'mean') {
    const a = cols ? n.flat() : n
    return num(a.reduce((x, y) => x + y, 0) / (name === 'mean' ? a.length : 1))
  }
  if (name === 'softmax') {
    if (cols) fail(at, 'softmax takes one vector', 'E_SHAPE')
    const max = Math.max(...n),
      ex = n.map((x) => Math.exp(x - max)),
      sum = ex.reduce((a, b) => a + b, 0)
    return ex.map((v) => v / sum)
  }
  if (name === 'transpose') {
    if (!cols) fail(at, 'transpose takes a matrix', 'E_SHAPE')
    return sized(cols, (j) => n.map((row) => row[j]))
  }
  const [r, c] = tensorShape(m, at)
  if (name === 'matmul') {
    if (!cols || !c || cols !== r) fail(at, 'matmul requires (m × k) and (k × n)', 'E_SHAPE')
    spend(rows * cols * c)
    if (rows * c > 4096) fail(at, 'Result exceeds 4096 elements', 'E_LIMIT')
    return sized(rows, (i) => sized(c, (j) => num(n[i].reduce((s, x, k) => s + x * m[k][j], 0))))
  }
  if (rows !== r || cols !== c) fail(at, 'Tensor shapes differ', 'E_SHAPE')
  const f = (x, y) => num(name === 'add' ? x + y : x * y)
  return cols ? n.map((row, i) => row.map((x, j) => f(x, m[i][j]))) : n.map((x, i) => f(x, m[i]))
}

export function evaluator(fns, spend, state) {
  function evaluate(a, scope, depth = 0) {
    if (depth > 64) fail(a.at, 'Expression depth exceeds 64', 'E_LIMIT')
    spend(1, a.at)
    const { op, at } = a,
      ev = (x) => evaluate(x, scope, depth + 1)
    const num = (x) => typed(x, 'number', at),
      bool = (x) => typed(x, 'bool', at)
    if (op === 'literal')
      return typed(a.value, typeof a.value === 'boolean' ? 'bool' : typeof a.value, at)
    if (op === 'var') {
      if (!scope.has(a.id) && state.has(a.id)) return state.get(a.id)
      if (!scope.has(a.id)) fail(at, 'Unknown variable ' + a.id, 'E_NAME')
      return scope.get(a.id)
    }
    if (op === 'tensor') {
      const values = a.args.map(ev)
      const [n, m] = tensorShape(values, at)
      spend(n * (m ?? 1), at)
      return values
    }
    if (op === 'call') {
      const args = a.args.map(ev)
      if (functions.includes(a.id)) return builtin(a.id, args, at, (cost) => spend(cost, at))
      const fn = fns.get(a.id)
      if (!fn || fn.params.length !== args.length)
        fail(at, 'Unknown function or wrong arity for ' + a.id, 'E_NAME')
      const local = new Map()
      fn.params.forEach(({ id, type }, i) => local.set(id, typed(args[i], type, at)))
      return typed(evaluate(fn.value, local, depth + 1), fn.type, at)
    }
    if (!a.left) return op === 'not' ? !bool(ev(a.right)) : -num(ev(a.right))
    const x = ev(a.left)
    if (op === 'and') return bool(x) && bool(ev(a.right))
    if (op === 'or') return bool(x) || bool(ev(a.right))
    const y = ev(a.right)
    if (op === '==' || op === '!=') {
      if (typeof x !== typeof y || Array.isArray(x))
        fail(at, 'Compare scalars of the same type', 'E_TYPE')
      return op === '==' ? x === y : x !== y
    }
    if (op === '+' && typeof x === 'string') return typed(x + typed(y, 'string', at), 'string', at)
    num(x)
    num(y)
    switch (op) {
      case '+':
        return num(x + y)
      case '-':
        return num(x - y)
      case '*':
        return num(x * y)
      case '/':
        return num(x / y)
      case '%':
        return num(x % y)
      case '<':
        return x < y
      case '>':
        return x > y
      case '<=':
        return x <= y
      case '>=':
        return x >= y
    }
  }
  return evaluate
}
