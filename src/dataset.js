// Node-only. Plans describe typed edits to one checked program. Only the host
// chooses the output directory, soundtrack source and speech engine.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdirSync, createReadStream, writeFileSync, appendFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { parseProgram, emit, BuddyError } from './agent.js'
import { props } from './language.js'
import { dropState } from './drop.js'
import { createRenderer } from './trace/index.js'
import { renderVoice, sampleRate } from './voice-audio.js'
import pkg from '../package.json' with { type: 'json' }

function requirePlan(ok, message) {
  if (!ok) throw new BuddyError('E_DATASET', message)
}
function fields(value, allowed) {
  requirePlan(value && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON object')
  for (const key of Object.keys(value))
    requirePlan(allowed.includes(key), 'Unknown field ' + key.slice(0, 40))
}
const within = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const digest = (data) => createHash('sha256').update(data).digest('hex')
const line = (data) => JSON.stringify(data) + '\n'

export function compilePlan(source, plan = {}, soundtrack) {
  fields(plan, ['width', 'samples', 'frames', 'fps', 'video', 'impacts', 'items'])
  const base = parseProgram(source)
  const kind = base[0].kind
  requirePlan(
    ['world', 'painting', 'voice'].includes(kind),
    'Start with a world, painting or voice program',
  )
  const {
    width = 256,
    samples = 4,
    frames = 1,
    fps = 12,
    video = false,
    impacts = false,
    items = [{ id: 'original' }],
  } = plan
  requirePlan(Array.isArray(items) && within(items.length, 1, 128), 'Use 1–128 dataset items')
  requirePlan(within(width, 16, 4096) && within(samples, 1, 512), 'Use width 16–4096 and samples 1–512')
  requirePlan(
    within(frames, 1, 600) && within(fps, 1, 60) && frames <= fps * 30,
    'Use 1–600 frames at 1–60 fps, up to 30 seconds',
  )
  requirePlan(
    typeof video === 'boolean' && typeof impacts === 'boolean',
    'Use true or false for video and impacts',
  )
  if (kind !== 'world') {
    requirePlan(
      soundtrack === undefined &&
        Object.keys(plan).every((k) => k === 'items' || (kind === 'painting' && k === 'width')),
      'Voice accepts items only. Painting accepts items and width.',
    )
  }
  if (soundtrack !== undefined)
    requirePlan(parseProgram(soundtrack)[0].kind === 'voice', 'Use a voice program as the soundtrack')
  const settings =
    kind === 'world'
      ? { width, samples, frames, fps, video, impacts }
      : kind === 'painting'
        ? { width }
        : {}
  const ids = new Set(),
    splits = new Map()
  let work = 0,
    sourceSize = 0
  const records = items.map((item) => {
    fields(item, ['id', 'split', 'prompt', 'changes'])
    const { id, split = 'train', prompt = '', changes = [] } = item
    requirePlan(
      typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id) && !ids.has(id),
      'Use unique IDs starting with a lowercase letter, then lowercase letters, digits or hyphens, up to 48 characters',
    )
    ids.add(id)
    requirePlan(['train', 'validation', 'test'].includes(split), 'Choose train, validation or test')
    requirePlan(
      typeof prompt === 'string' && prompt.length <= 2048,
      'Use up to 2048 characters for a prompt',
    )
    requirePlan(Array.isArray(changes) && changes.length <= 64, 'Use up to 64 edits per item')
    const nodes = base.slice(),
      edited = new Set()
    const edits = changes.map((change) => {
      fields(change, ['node', 'field', 'value'])
      const { node, field, value } = change
      requirePlan(
        within(node, 0, base.length - 1) &&
          typeof field === 'string' &&
          /^[a-z][a-zA-Z0-9]*$/.test(field) &&
          !['kind', 'constructor', 'prototype'].includes(field) &&
          Object.hasOwn(change, 'value'),
        'Give a valid node index, property and value',
      )
      const key = node + '.' + field
      requirePlan(!edited.has(key), 'Duplicate edit to ' + key)
      edited.add(key)
      const before = kind === 'world' ? props(base[node]) : base[node]
      nodes[node] = { ...nodes[node], [field]: value }
      return { node, field, before: Object.hasOwn(before, field) ? before[field] : null, after: value }
    })
    const code = emit(nodes)
    const ast = parseProgram(code)
    const header = ast[0]
    const key = digest(
      JSON.stringify(
        ast.map((n) =>
          Object.entries(kind === 'world' ? props(n) : n).sort(([a], [b]) => a.localeCompare(b)),
        ),
      ),
    )
    requirePlan(
      !splits.has(key) || splits.get(key) === split,
      'Identical programs cannot cross dataset splits',
    )
    splits.set(key, split)
    sourceSize += code.length
    requirePlan(sourceSize <= 16 * 1024 * 1024, 'Reduce total program text to 16 Mi characters')
    const record = { id, split, prompt, edits, code, ast }
    if (kind !== 'voice') {
      const height =
        kind === 'world'
          ? Math.round(width / props(header).aspect)
          : Math.max(1, Math.round((width * header.height) / header.width))
      work += width * height * frames * (kind === 'world' ? samples : 1)
      requirePlan(
        height <= 4096 && width * height * samples <= 536870912 && work <= 1073741824,
        'Reduce dimensions, samples or dataset size',
      )
      Object.assign(record, { width, height })
    }
    if (kind === 'world') {
      record.world = props(header)
      record.contacts = []
      const duration = frames / fps
      let drops = 0
      for (const [index, node] of ast.entries()) {
        if (!node.drop || node.hidden || node.opacity === 0) continue
        drops++
        dropState(props(node), record.world.gravity, duration, (hit) => {
          if (hit.at < duration) record.contacts.push({ id: index, ...hit })
        })
      }
      record.contacts.sort((a, b) => a.at - b.at)
      requirePlan(!impacts || drops, 'Impact audio requires a visible sphere with drop on')
      if (impacts || soundtrack !== undefined) {
        const audio = [soundtrack ?? 'voice "Contact"']
        if (impacts) {
          // A velocity-scaled synthetic thud at each physical contact. A silent
          // floor track keeps quiet intervals, even on clips before impact.
          audio.push('sound wind at 0 volume 0 duration ' + Math.max(0.05, duration))
          for (const { at, speed } of record.contacts)
            audio.push(
              'note kick 84 at ' +
                at.toFixed(6) +
                ' duration 0.16 volume ' +
                Math.min(1, speed / 10).toFixed(5),
            )
        }
        record.audioCode = audio.join('\n') + '\n'
        parseProgram(record.audioCode)
      }
    }
    return record
  })
  return { kind, settings, records }
}

function encodeVideo(dir, { fps, frames }, audio) {
  const run = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-framerate',
      String(fps),
      '-i',
      'rgb-%04d.png',
      ...(audio ? ['-i', 'audio.wav', '-c:a', 'aac'] : []),
      '-t',
      String(frames / fps),
      '-vf',
      'pad=ceil(iw/2)*2:ceil(ih/2)*2',
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '16',
      '-movflags',
      '+faststart',
      'clip.mp4',
    ],
    { cwd: dir, timeout: 300000 },
  )
  if (run.status !== 0)
    throw new BuddyError(
      'E_VIDEO',
      'Video requires ffmpeg with libx264',
      undefined,
      run.stderr?.toString().slice(0, 400),
    )
}

export async function writeDataset(source, directory, plan, { soundtrack, voice = renderVoice } = {}) {
  const { kind, settings, records } = compilePlan(source, plan, soundtrack)
  const renderer = createRenderer()
  const manifest = {
    format: 'buddy-dataset/1',
    buddyVersion: pkg.version,
    synthetic: true,
    kind,
    settings,
    count: records.length,
    frameCount: 0,
    sha256: {},
  }
  const save = (path, data) => {
    writeFileSync(join(directory, path), data, { flag: 'wx' })
    manifest.sha256[path] = digest(data)
    return path
  }
  const hashFile = async (path) => {
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(join(directory, path))) hash.update(chunk)
    manifest.sha256[path] = hash.digest('hex')
  }
  // Exclusive creation is outside the cleanup block. Existing directories and
  // symlinks are never adopted or overwritten.
  mkdirSync(directory)
  try {
    save('original.buddy', source)
    if (soundtrack !== undefined) save('soundtrack.buddy', soundtrack)
    save('plan.json', line(plan ?? {}))
    const framePath = join(directory, 'frames.jsonl')
    writeFileSync(framePath, '', { flag: 'wx' })
    const rows = []
    for (const { code, ast, audioCode, ...record } of records) {
      const { id, split } = record
      const path = (name) => id + '/' + name
      const file = (name, data) => save(path(name), data)
      mkdirSync(join(directory, id))
      record.program = file('program.buddy', code)
      record.nodes = file('nodes.json', line(ast))
      if (kind === 'voice' || audioCode !== undefined) {
        record.soundtrack = kind === 'voice' ? record.program : file('sound.buddy', audioCode)
        const audio = audioCode ?? code
        record.speech = parseProgram(audio)
          .filter((n) => n.kind === 'say')
          .map((n) => n.label)
        const wav = await voice(audio)
        record.wav = file('audio.wav', wav)
        record.audioSeconds = (wav.byteLength - 44) / (4 * sampleRate)
      }
      if (kind === 'painting') record.png = file('painting.png', renderer.render(code, settings))
      if (kind === 'world') {
        const { frames, fps, width, samples } = settings
        for (let frame = 0; frame < frames; frame++) {
          const time = frame / fps
          const { rgb, ids, depth, ...metadata } = renderer.capture(code, { time, width, samples })
          const suffix = '-' + String(frame).padStart(4, '0') + '.png'
          const row = {
            id,
            split,
            frame,
            time,
            ...metadata,
            rgb: file('rgb' + suffix, rgb),
            ids: file('ids' + suffix, ids),
            depth: file('depth' + suffix, depth),
          }
          appendFileSync(framePath, line(row))
          manifest.frameCount++
        }
        if (settings.video) {
          encodeVideo(join(directory, id), settings, record.wav)
          record.video = path('clip.mp4')
          await hashFile(record.video)
        }
      }
      rows.push(line(record))
    }
    await hashFile('frames.jsonl')
    save('records.jsonl', rows.join(''))
    writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', {
      flag: 'wx',
    })
    return { ok: true, directory, kind, records: records.length, frames: manifest.frameCount }
  } catch (error) {
    rmSync(directory, { recursive: true, force: true })
    throw error
  } finally {
    renderer.close()
  }
}
