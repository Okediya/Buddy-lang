// A deliberately small local calculator. Never evaluate user-supplied code.
export function calculate(message) {
  const input = message
    .trim()
    .toLowerCase()
    .replace(/[?.=]$/, '')
    .replace(/^(?:please )?(?:what is|what's|whats|solve|calculate|how much is)\s+/, '')
    .replace(/\b(?:multiplied by|times)\b|×/g, '*')
    .replace(/\bdivided by\b|÷/g, '/')
    .replace(/\bplus\b/g, '+')
    .replace(/\bminus\b|−/g, '-')
    .replace(/(\d)\s*x\s*(?=\d)/g, '$1*')
    .replace(/(?:percent|%)\s*of\s*/g, '/100*')
  if (input.length > 128 || !/^[\d\s.+*/()-]+$/.test(input)) return ''
  const tokens = input.match(/\d+(?:\.\d+)?|[^\s]/g) ?? []
  if (tokens.length < 3 || tokens.length > 48 || tokens.some((t) => Number(t) > Number.MAX_SAFE_INTEGER))
    return ''
  let pos = 0,
    divZero = false
  function factor() {
    if (tokens[pos] === '-') {
      pos++
      return -factor()
    }
    if (tokens[pos] === '(') {
      pos++
      const value = add()
      return tokens[pos++] === ')' ? value : NaN
    }
    return Number(tokens[pos++])
  }
  function multiply() {
    let n = factor()
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++],
        b = factor()
      if (op === '/' && b === 0) divZero = true
      n = op === '*' ? n * b : n / b
    }
    return n
  }
  function add() {
    let n = multiply()
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++],
        b = multiply()
      n = op === '+' ? n + b : n - b
    }
    return n
  }
  const answer = add()
  if (pos !== tokens.length) return ''
  if (divZero) return 'Division by zero is undefined.'
  if (!Number.isFinite(answer) || Math.abs(answer) > Number.MAX_SAFE_INTEGER) return ''
  return String(Number.isSafeInteger(answer) ? answer : Number(answer.toPrecision(14)))
}
