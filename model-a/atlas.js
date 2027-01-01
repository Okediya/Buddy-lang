import { chatPlan, compileChat, words } from 'buddy-lang/chat'
import { confirmation } from './knowledge.js'

// Stored identifiers only have meaning in the current copy of the data.
// Keep the identity in Buddy app state so a new chat also resets follow-ups.
const types = { p: 'person', c: 'country', t: 'city', e: 'element' }
const credits = { p: 'Pantheon 2025', c: 'GeoNames', t: 'GeoNames', e: 'PubChem' }
const continents = {
  AF: 'Africa',
  AS: 'Asia',
  EU: 'Europe',
  NA: 'North America',
  SA: 'South America',
  OC: 'Oceania',
  AN: 'Antarctica',
}
const normalize = (text) => words(text.normalize('NFKD').replace(/\p{M}/gu, '')).join(' ')
const number = new Intl.NumberFormat('en-US')
const article = (name) =>
  /^(?:United States|United Kingdom|United Arab Emirates|Philippines|Bahamas|Maldives|Marshall Islands|Dominican Republic|Czech Republic|Republic of the Congo|Democratic Republic of the Congo)$/.test(
    name,
  )
    ? 'the ' + name
    : name
const initial = (name) => name.replace(/^the /, 'The ')
const calendar = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})
const year = (n) => (n > 10000 ? Math.floor(n / 10000) : n)
function date(n) {
  if (!n) return ''
  if (n < 0) return 'around ' + -n + ' BCE'
  if (n <= 10000) return (n < 1500 ? 'around ' : 'in ') + n
  return 'on ' + calendar.format(Date.UTC(year(n), Math.floor((n % 10000) / 100) - 1, n % 100))
}
function biography([name, job, birth, death, place], now) {
  const profession = (/^[aeiou]/i.test(job) ? 'an ' : 'a ') + job
  const who = name + (death || year(birth) < 1900 ? ' was ' : ' is ') + profession
  const birthplace = place.replace(
    /(?:^|, )([^,]+)$/,
    (_, country) => (place === country ? '' : ', ') + article(country),
  )
  const details = date(birth) + (place ? ' in ' + birthplace : '') + '.'
  const born = name + ' was born ' + details
  const died = death ? ' ' + name + ' died ' + date(death) + '.' : ''
  let age = ''
  if (birth > 10000 && death > 10000) {
    const n = year(death) - year(birth) - Number(death % 10000 < birth % 10000)
    if (n > 0) age = name + ' was ' + n + ' years old at death. ' + born + died
  } else if (!death && birth > 10000) {
    const n =
      now.getFullYear() -
      year(birth) -
      Number((now.getMonth() + 1) * 100 + now.getDate() < birth % 10000)
    if (n > 0 && n < 110) age = born + ' That would make ' + name + ' ' + n + ' years old today.'
  }
  return {
    name,
    birth: date(birth),
    death: date(death),
    place: birthplace,
    age,
    bio: who + ' born ' + details,
    more: death ? born + died : age || born,
  }
}
const capitalNotes = {
  ZA: 'South Africa has three capitals. Pretoria is the administrative capital, Cape Town is the legislative capital and Bloemfontein is the judicial capital.',
  BO: 'Sucre is the constitutional capital of Bolivia. La Paz is the seat of government.',
  NL: 'Amsterdam is the capital of the Netherlands. The government sits in The Hague.',
  LK: 'Sri Jayawardenepura Kotte is the legislative capital of Sri Lanka. Colombo is its commercial capital.',
  CH: 'Bern is Switzerland’s federal city and serves as its capital.',
  SZ: 'Mbabane is Eswatini’s administrative capital. Lobamba is its royal and legislative capital.',
  IL: 'Israel designates Jerusalem as its capital. The city’s status is disputed.',
  PS: 'Palestine claims East Jerusalem as its capital. Its status is disputed. Ramallah is the administrative center.',
}
const population = (name, n) =>
  n
    ? 'GeoNames lists about ' +
      number.format(n) +
      ' people in ' +
      name +
      '. This is an estimate from the offline data.'
    : ''
const temp = (degrees) =>
  degrees ? degrees + ' K (' + Number((Number(degrees) - 273.15).toFixed(2)) + ' °C)' : ''
function element([
  name,
  symbol,
  number,
  weight,
  configuration,
  melting,
  boiling,
  group,
  discovered,
  state,
]) {
  const chemistry =
    name +
    ' (' +
    symbol +
    ') has atomic number ' +
    number +
    '. PubChem classifies it as ' +
    (/^[aeiou]/i.test(group) ? 'an ' : 'a ') +
    group.toLowerCase() +
    '.'
  const mass = 'PubChem lists the atomic weight of ' + name + ' as ' + weight + '.'
  const discovery =
    discovered === 'Ancient'
      ? name + ' has been known since antiquity.'
      : discovered
        ? name + ' was discovered in ' + discovered + '.'
        : ''
  return {
    name,
    symbol,
    number,
    configuration,
    chemistry,
    discovery,
    mass,
    electrons: number === '1' ? 'one electron' : number + ' electrons',
    protons: number === '1' ? 'one proton' : number + ' protons',
    melting: temp(melting),
    boiling: temp(boiling),
    more: [mass, state ? 'Standard state · ' + state + '.' : '', discovery].filter(Boolean).join(' '),
  }
}

// Require evidence in the question for the selected field. A high model
// probability alone cannot justify answering a different question.
const cues = {
  bio: /^(?:person|(?:who is|who was|who's|tell me about|tell me who) person(?: is| was)?|what (?:did|does) person do|what is person (?:known|famous) for|person biography|what is the occupation of person)$/,
  birth: /\b(?:birth|born|birthday)\b/,
  place: /\b(?:where|birthplace|which city|which country|what country)\b/,
  death: /\b(?:death|die|pass away)\b/,
  age: /\b(?:age|how old|how long|how many years)\b/,
  geography:
    /^(?:country|what is country|where (?:is|can) .+|tell me about country|.* (?:continent|part of the world) .+)$/,
  capital: /\bcapital\b/,
  currency: /\b(currency|money)\b/,
  languages: /\b(languages?|speak)\b/,
  population: /\b(population|how many people|inhabitants)\b/,
  area: /\b(area|size|large|big|square)\b/,
  borders: /\b(border|borders|next to|neighbou?rs?|neighbou?ring)\b/,
  calling: /\b(calling|phone|dialling|dialing)\b/,
  location: /^(?:where .+|what is city|tell me about city|.*country.*)$/,
  zone: /\btime ?zone\b/,
  chemistry:
    /^(?:what is element|tell me about element|.*\belement\b.*\belement\b.*|.*periodic table.*)$/,
  symbol: /\bsymbol\b/,
  number: /\b(protons|atomic number)\b/,
  electrons: /\belectrons?\b/,
  mass: /\b(mass|weight|heavy)\b/,
  boiling: /\b(boil|boiling)\b/,
  melting: /\b(melt|melting|melts)\b/,
  configuration: /\b(configuration|arrangement)\b/,
  discovery: /\b(discovered|discover)\b/,
  more: /\bmore\b/,
}

export function atlasReader(data, model, training) {
  const { countries, cities, elements, people } = data
  if (
    data.format !== 'buddy.atlas.v1' ||
    people.length > 150000 ||
    cities.length > 50000 ||
    elements.length !== 118
  )
    throw Error('Invalid atlas')
  const run = compileChat(model)
  const replies = new Set(
    chatPlan(training)
      .nodes.filter((n) => n.kind === 'pair')
      .map((n) => n.reply),
  )
  function template(q) {
    const output = run(q)
    if (
      !output.complete ||
      output.confidence < 0.78 ||
      output.coverage !== 1 ||
      !replies.has(output.text)
    )
      return ''
    return output.text
  }
  const index = new Map(),
    capitals = new Map(),
    symbols = new Map()
  const rows = { p: people, t: cities, c: countries, e: elements }
  const get = (id) => rows[id[0]]?.[id.slice(1)]
  function add(label, id) {
    if (!label) return
    const key = normalize(label)
    if (!key) return
    const prior = index.get(key)
    if (!prior) index.set(key, id)
    else if (typeof prior === 'string') {
      if (prior !== id) index.set(key, [prior, id])
    } else if (!prior.includes(id)) prior.push(id)
  }
  const ids = (key) => [].concat(index.get(key) ?? [])
  people.forEach(([name], i) => add(name, 'p' + i))
  cities.forEach(([name, , , , , ascii], i) => {
    add(name, 't' + i)
    add(ascii, 't' + i)
  })
  for (const [code, [name, capital]] of Object.entries(countries)) {
    add(name, 'c' + code)
    if (capital) capitals.set(normalize(capital), code)
  }
  for (const [code, aliases] of Object.entries({
    US: ['USA', 'United States of America', 'U.S.A.'],
    GB: ['UK', 'United Kingdom of Great Britain and Northern Ireland'],
    AE: ['UAE'],
    NL: ['Netherlands'],
    CI: ['Côte d’Ivoire'],
    CD: ['DR Congo', 'DRC'],
    KR: ['Republic of Korea'],
    TR: ['Türkiye'],
    CZ: ['Czech Republic'],
    VA: ['Vatican City'],
    CV: ['Cape Verde'],
    PS: ['Palestine'],
  }))
    for (const label of aliases) add(label, 'c' + code)
  elements.forEach(([name, symbol], i) => {
    add(name, 'e' + i)
    symbols.set(symbol.toLowerCase(), 'e' + i)
  })
  for (const [alias, symbol] of [
    ['aluminium', 'al'],
    ['sulphur', 's'],
    ['caesium', 'cs'],
  ])
    add(alias, symbols.get(symbol))
  const languages = new Intl.DisplayNames('en', { type: 'language', fallback: 'none' })
  const currency = new Intl.DisplayNames('en', { type: 'currency', fallback: 'none' })
  function fields(id, now) {
    const record = get(id)
    if (id[0] === 'p') return biography(record, now)
    if (id[0] === 'e') return element(record)
    if (id[0] === 't') {
      const [name, iso, region, n, zone] = record
      const country = countries[iso][0]
      const location =
        name +
        ' is in ' +
        [region !== name && region !== country ? region : '', article(country)]
          .filter(Boolean)
          .join(', ') +
        '.'
      return {
        name,
        location,
        zone,
        population: population(name, n),
        more: location + ' ' + (population(name, n) || 'Time zone · ' + zone),
      }
    }
    const [label, capital, continent, unit, langs, n, area, borders, phone] = record
    const name = article(label)
    const code = id.slice(1)
    const seat = capitalNotes[code] || (capital ? capital + ' is the capital of ' + name + '.' : '')
    const money = /^[A-Z]{3}$/.test(unit) ? currency.of(unit) : ''
    const languageNames = langs
      .filter((c) => /^[a-z]{2,3}$/.test(c))
      .map((c) => languages.of(c))
      .filter(Boolean)
    const neighbors = borders
      .split(',')
      .map((iso) => countries[iso]?.[0])
      .filter(Boolean)
    const cash = money ? initial(name) + ' uses the ' + money + ' (' + unit + ').' : ''
    return {
      name: initial(name),
      capital: seat,
      geography: initial(name) + ' is in ' + continents[continent] + '.' + (seat ? ' ' + seat : ''),
      currency: cash,
      languages: languageNames.length
        ? 'Languages spoken in ' + name + ' include ' + languageNames.join(', ') + '.'
        : '',
      population: population(name, n),
      area: area ? number.format(area) : '',
      borders: neighbors.length
        ? 'GeoNames lists these land neighbors of ' + name + ' — ' + neighbors.join(', ') + '.'
        : '',
      calling: phone ? 'The calling code for ' + name + ' is +' + phone + '.' : '',
      more: [seat, cash, population(name, n)].filter(Boolean).join(' '),
    }
  }
  // The model chooses a question type. Ordering and numbers come from the
  // records. Decline ties, incomplete dates and ambiguous identities.
  function compare(question) {
    const parts =
      /^(.+ (?:older|first|earlier|bigger|larger|area|people|population|populous|inhabitants|live|land|protons|atomic number)(?: between)?) (.+) (or|and) (.+)$/.exec(
        question,
      )
    if (!parts) return
    const [, lead, left, join, right] = parts
    const kind = /^who |^which person /.test(lead) ? 'p' : /protons|atomic number/.test(lead) ? 'e' : 'c'
    const match = (name) => ids(name.replace(/^the /, '')).filter((id) => id[0] === kind)
    const a = match(left),
      b = match(right)
    if (a.length !== 1 || b.length !== 1 || a[0] === b[0]) return
    const type = types[kind]
    const text = template([lead, type, join, type].join(' '))
    const records = [get(a[0]), get(b[0])]
    const population = /people|population|populous|inhabitants/.test(lead)
    const field = kind === 'c' ? (population ? 5 : 6) : 2
    const [x, y] = records.map((r) => Number(r[field]))
    if (!x || !y || x === y) return
    let values
    if (kind === 'p') {
      if (year(x) === year(y) && (x <= 10000 || y <= 10000)) return
      const earlier = year(x) === year(y) ? x < y : year(x) < year(y)
      values = {
        firstborn: records[earlier ? 0 : 1][0],
        dates: records.map((r) => r[0] + ' was born ' + date(r[2]) + '.').join(' '),
      }
    } else {
      const winner = records[x > y ? 0 : 1][0]
      const detail =
        records
          .map((r) => r[0] + ' — ' + number.format(Number(r[field])) + (field === 6 ? ' km²' : ''))
          .join(', ') + '.'
      values =
        kind === 'e'
          ? { higher: winner, numbers: detail }
          : population
            ? { populous: winner, estimates: detail }
            : { larger: winner, areas: detail }
    }
    if (!text || !text.match(/@[a-z]+/g)?.every((key) => Object.hasOwn(values, key.slice(1)))) return
    return { answer: text.replace(/@([a-z]+)/g, (_, key) => values[key]), by: credits[kind], topic: '' }
  }
  function phrased(id, prompt, now) {
    if (!get(id)) return
    if (id[0] === 'p' && !get(id)[3] && /\b(?:died|death|die|pass away|live)\b/.test(prompt)) return
    const q = prompt.replace('entity', types[id[0]])
    const text = template(q)
    const keys = text.match(/@[a-z]+/g)?.map((key) => key.slice(1))
    if (!keys?.some((key) => cues[key]?.test(q))) return
    const values = fields(id, now)
    if (keys.some((k) => !Object.hasOwn(values, k) || !values[k])) return
    return {
      answer: text.replace(/@([a-z]+)/g, (_, key) => values[key]),
      follow: prompt,
      topic: 'atlas ' + id,
      by: credits[id[0]],
    }
  }
  function choices(matches, q, now) {
    if (matches.length === 1) return phrased(matches[0], q, now)
    const valid = matches.filter((id) => phrased(id, q, now))
    if (!valid.length) return
    if (valid.length === 1) return phrased(valid[0], q, now)
    const candidates = valid.slice(0, 8)
    const lines = candidates.map((id, i) => {
      const [name, v, n] = get(id)
      const detail =
        id[0] === 'p'
          ? v + ', born ' + year(n)
          : id[0] === 't'
            ? [n, countries[v][0]].filter(Boolean).join(', ')
            : types[id[0]]
      return i + 1 + '. ' + name + ' — ' + detail
    })
    return {
      answer: 'Which one do you mean? Reply with a number.\n\n' + lines.join('\n'),
      topic: 'atlas ?' + candidates.join(',') + '|' + q,
      by: 'Buddy reference',
    }
  }
  function lookup(message, previous = '', now = new Date(), follow = '') {
    let q = normalize(message)
      .replace(/^(?:(?:and|so|please|hey|actually|can you|could you|do you know) )+/, '')
      .replace(/^(?:tell me |show me )(?=who |what |when |where |which |how )/, '')
      .replace(/^what's /, 'what is ')
      .replace(/^(?:whos|who's) /, 'who is ')
      .replace(/ (?:please|exactly|actually|again)$/, '')
      .replace(/\b(?:exactly|actually|really) (?=(?:is|was|did) )/, '')
      .replace(/^what about /, 'tell me about ')
      .replace(/^how about /, 'tell me about ')
      .replace(/\b(\w+)'s\b/g, '$1')
    if (!q || q.length > 160 || /\bentity\b/.test(q)) return
    if (/\b(or|and)\b/.test(q)) {
      const answer = compare(q)
      if (answer) return answer
    }
    if (previous.startsWith('atlas ?')) {
      const [options, prompt] = previous.slice(7).split('|')
      const selection = /^(?:number |option )?([1-8])$/.exec(q)
      if (selection) {
        const id = options.split(',')[Number(selection[1]) - 1]
        if (id) return phrased(id, prompt, now)
      }
    }
    const prev =
      previous.startsWith('atlas ') && !previous.startsWith('atlas ?') ? previous.slice(6) : ''
    if (prev && follow.includes('entity')) {
      const change =
        /^(?:(?:and|now) )?(?:what about |how about |and |for |i meant )(.+?)(?: instead| then)?$/.exec(
          normalize(message).replace(/^and for /, 'for '),
        )
      if (change) {
        const matches = ids(change[1]).filter((id) => id[0] === prev[0])
        if (matches.length) return choices(matches, follow, now)
      }
    }
    if (prev)
      q = q
        .replace(/^(?:what|which) currency do (?:people|they) use there$/, 'what currency does it use')
        .replace(/\bdoes that have$/, 'does it have')
    if (prev && confirmation(message)) return phrased(prev, 'more about entity', now)
    if (
      prev &&
      /^(?:what|how) about (?:the |its |his |her )?(?:currency|capital|population|area|age|birthplace|symbol|atomic number|melting point|boiling point|languages|time zone)$/.test(
        normalize(message),
      )
    )
      q =
        'entity ' +
        q
          .split('about ')
          .at(-1)
          .replace(/^(?:its|the|his|her) /, '')
    if (prev && /^entity /.test(q)) return phrased(prev, q, now)
    if (prev && /\b(he|she|it|his|her|its|they|their|him)\b/.test(q)) {
      const hit = phrased(prev, q.replace(/\b(he|she|it|his|her|its|they|their|him)\b/, 'entity'), now)
      if (hit) return hit
    }
    if (
      prev &&
      /^(?:(?:what|how) about )?(?:the )?(?:currency|capital|population|area|age|birthplace|symbol|atomic number|melting point|boiling point|languages|time zone)$/.test(
        q,
      )
    )
      return phrased(prev, 'entity ' + q.split('about ').at(-1).replace(/^the /, ''), now)
    const reverse =
      /^(?:(.+?) is the capital of (?:what|which) country|(?:what|which) country has (.+?) as its capital|(?:what|which) country is (.+?) the capital of)$/.exec(
        q,
      )
    if (reverse) {
      const iso = capitals.get(reverse.slice(1).find(Boolean))
      if (iso) return phrased('c' + iso, 'capital of entity', now)
    }
    const atomic = /^(?:(?:what|which) element has atomic number |element (?:number )?)(\d{1,3})$/.exec(
      q,
    )
    if (atomic && +atomic[1] >= 1 && +atomic[1] <= 118)
      return phrased('e' + (+atomic[1] - 1), 'what element has atomic number entity', now)
    const symbol =
      /^(?:(?:what|which) element (?:is |has (?:the )?symbol )|what does )([a-z]{1,2})(?: stand for on the periodic table)?$/.exec(
        q,
      )
    if (symbol && symbols.has(symbol[1]))
      return phrased(symbols.get(symbol[1]), 'which element has the symbol entity', now)

    // Only the longest known contiguous name may bind. Unrecognized modifiers
    // remain in the question, so an unknown name cannot silently become a fact.
    const tokens = q.split(' ')
    if (tokens.length > 20) return
    for (let size = Math.min(tokens.length, 12); size > 0; size--) {
      for (let start = 0; start <= tokens.length - size; start++) {
        const key = tokens.slice(start, start + size).join(' ')
        if (key.length < 2) continue
        const matches = ids(key)
        if (!matches.length) continue
        let prompt = [...tokens.slice(0, start), 'entity', ...tokens.slice(start + size)].join(' ')
        if (prompt === 'entity' && size === 1 && !matches.some((id) => id[0] === 'c')) continue
        if (
          prompt === 'entity' &&
          size === 1 &&
          /^(us|uk|in|no|so|it|hi|hey|hello|yes|ok|help)$/.test(key)
        )
          continue
        if (prompt === 'who entity is' || prompt === 'who entity was') prompt = 'who is entity'
        const possible = matches.filter((id) => {
          if (id[0] === 't' && /^(?:tell me about|what is) entity$/.test(prompt))
            return !!capitals.get(key) && !matches.some((x) => x.startsWith('c'))
          if (id[0] === 'p') return !/^(?:where is entity$|what is entity$)/.test(prompt)
          if (id[0] === 't')
            return /^(?:where |what country |which country |in which |how many |.*\b(?:population|time ?zone)\b)/.test(
              prompt,
            )
          if (
            id[0] === 'e' &&
            /^(mercury|lead|tin|iron|carbon)$/.test(key) &&
            /^(what is|tell me about) entity$/.test(prompt)
          )
            return false
          return true
        })
        const result = choices(possible, prompt, now)
        if (result) return result
      }
    }
  }
  lookup.display = (subject) => get(subject.slice(6))?.[0] ?? ''
  return lookup
}
