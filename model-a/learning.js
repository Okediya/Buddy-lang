import { normalized, sources, valid } from './sources.js'

const key = 'buddy.model-a.references.v1'
const lifetime = 30 * 86400000
const kinds = ['general', 'book', 'paper', 'word']
const index = (kind, title) => kind + ' ' + normalized(title)

// One local, bounded collection, separate from chat history and model weights.
// Keys come from published titles. Never persist questions or user messages.
export function learning(storage, now = Date.now) {
  let enabled = true,
    rows = [],
    votes = new Map(),
    temporary = false
  function prune() {
    const time = now()
    rows = rows.filter((row) => row.at <= time && time - row.at < lifetime).slice(0, 64)
  }
  function save() {
    prune()
    try {
      storage.setItem(key, JSON.stringify({ enabled, rows, votes: [...votes] }))
    } catch {
      temporary = true
    }
  }
  function read() {
    rows = []
    votes.clear()
    try {
      const data = JSON.parse(storage.getItem(key) || '{}')
      enabled = data.enabled !== false
      if (Array.isArray(data.rows)) {
        for (const r of data.rows.slice(0, 64)) {
          if (
            !r ||
            !Number.isSafeInteger(r.at) ||
            !kinds.includes(r.kind) ||
            !sources.includes(r.source) ||
            typeof r.title !== 'string' ||
            !r.title.trim() ||
            r.title.length > 160
          )
            continue
          const { title, source, kind, at, answer, id } = r
          if (r.hidden === true) rows.push({ title, source, kind, at, hidden: true })
          else if (valid(r)) rows.push({ title, source, kind, at, answer, id })
        }
        const length = rows.length
        prune()
        if (Array.isArray(data.votes))
          for (const pair of data.votes) {
            if (!Array.isArray(pair)) continue
            const [name, counts] = pair
            if (!kinds.some((kind) => sources.some((s) => kind + ' ' + s === name))) continue
            if (
              Array.isArray(counts) &&
              counts.length === 2 &&
              counts.every((n) => Number.isInteger(n) && n >= 0 && n <= 10000)
            )
              votes.set(name, counts)
          }
        if (rows.length !== length) save()
      }
    } catch {
      temporary = true
    }
  }
  read()
  function update(query, item, hidden = false) {
    if (
      !enabled ||
      !valid(item) ||
      !kinds.includes(query.kind) ||
      index(query.kind, item.title) !== query.key
    )
      return
    const { source, title, answer, id } = item
    const row = { kind: query.kind, source, title, at: now() }
    rows = rows.filter((r) => index(r.kind, r.title) !== query.key || r.source !== source)
    rows.unshift(hidden ? { ...row, hidden: true } : { ...row, answer, id })
    save()
  }
  return {
    get enabled() {
      return enabled
    },
    get temporary() {
      return temporary
    },
    setEnabled(value) {
      enabled = value
      save()
    },
    reload: read,
    list() {
      prune()
      return rows.slice()
    },
    forget(row) {
      rows = rows.filter((r) => r !== row)
      save()
    },
    clear() {
      rows = []
      votes.clear()
      save()
    },
    find(query) {
      prune()
      return enabled ? rows.find((r) => !r.hidden && index(r.kind, r.title) === query.key) : undefined
    },
    remember(query, item) {
      if (enabled && this.preference(query, item.source) !== -Infinity) update(query, item)
    },
    preference(query, source) {
      if (!enabled) return 0
      prune()
      if (rows.some((r) => r.hidden && r.source === source && index(r.kind, r.title) === query.key))
        return -Infinity
      // Smoothed positive-minus-negative rate for this question type.
      const [yes, no] = votes.get(query.kind + ' ' + source) || [0, 0]
      return (2 * (yes - no)) / (yes + no + 2)
    },
    vote(query, item, helpful) {
      if (!enabled || !valid(item) || !kinds.includes(query.kind)) return
      const name = query.kind + ' ' + item.source
      const counts = votes.get(name) || [0, 0]
      const i = helpful ? 0 : 1
      counts[i] = Math.min(10000, counts[i] + 1)
      votes.set(name, counts)
      if (!helpful) update(query, item, true)
      save()
    },
  }
}
