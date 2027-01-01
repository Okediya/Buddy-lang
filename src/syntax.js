// Locations refer to the submitted source, in 1-based UTF-16 code units.
export const sourceLimit = 65536
export class BuddyError extends Error {
  constructor(code, message, { line = 1, column = 1 } = {}, hint) {
    super(`Line ${line}, column ${column} · ${message}` + (hint ? ' · ' + hint : ''))
    this.name = 'BuddyError'
    this.diagnostic = { code, line, column, message, ...(hint ? { hint } : {}) }
  }
}

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let corner = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const last = row[j]
      row[j] = Math.min(row[j - 1] + 1, last + 1, corner + (a[i - 1] === b[j - 1] ? 0 : 1))
      corner = last
    }
  }
  return row[b.length]
}
export function suggest(word, choices) {
  if (!word || word.length > 32) return
  let best,
    score = 3
  for (const key of choices) {
    const cost = distance(word, key)
    if (cost < score) {
      best = key
      score = cost
    }
  }
  if (best) return 'Did you mean ' + best + '?'
}
export function lines(source, accept, diagnostics, limit = sourceLimit) {
  if (typeof source !== 'string' || source.length > limit)
    throw new BuddyError('E_SOURCE', 'Use a file up to ' + limit + ' characters')
  // Bound token allocation before splitting larger painting programs.
  if (limit > sourceLimit) {
    let line = 1,
      start = 0
    for (let i = 0; i <= source.length; i++) {
      if (i - start > sourceLimit || line > 150000)
        throw new BuddyError('E_LIMIT', 'Use at most 150000 lines and 65536 characters per line', {
          line,
        })
      if (source[i] === '\n') {
        start = i + 1
        line++
      }
    }
  }
  const input = source.split(/\r?\n/)
  for (let i = 0; i < input.length; i++) {
    if (diagnostics?.length >= 12) break
    const text = input[i]
    const tokens = []
    let end = text.length + 1
    for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|\S+/g)) {
      if (match[0].startsWith('//')) {
        end = match.index + 1
        break
      }
      tokens.push({ word: match[0], column: match.index + 1 })
    }
    if (!tokens.length) continue
    let index = 0
    const here = () => ({ line: i + 1, column: tokens[index]?.column ?? end })
    const peek = () => tokens[index]?.word
    const take = () => tokens[index++]?.word
    const fail = (code, message, hint, at = here()) => {
      throw new BuddyError(code, message, at, hint)
    }
    function quoted(limit, { multiline = false } = {}) {
      let value
      try {
        value = JSON.parse(peek())
      } catch {
        fail('E_STRING', 'Expected quoted text', 'Use a JSON string in double quotes.')
      }
      if (
        typeof value !== 'string' ||
        !value.length ||
        value.length > limit ||
        (multiline ? /[\x00-\x09\x0b-\x1f]/ : /[\x00-\x1f]/).test(value)
      )
        fail('E_STRING', 'Use 1–' + limit + ' printable characters')
      take()
      return value
    }
    function number(key, min, max, integer = false) {
      const n = Number(peek())
      if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n)))
        fail(
          'E_NUMBER',
          key + ' expects ' + (integer ? 'an integer' : 'a number') + ' from ' + min + ' to ' + max,
        )
      take()
      return n
    }
    function choice(key, allowed) {
      if (!allowed.includes(peek()))
        fail('E_ENUM', key + ' expects ' + allowed.join(', '), suggest(peek(), allowed))
      return take()
    }
    try {
      accept({ peek, take, fail, here, quoted, number, choice })
    } catch (err) {
      if (!diagnostics || !(err instanceof BuddyError)) throw err
      diagnostics.push(err.diagnostic)
    }
  }
}
