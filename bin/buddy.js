#!/usr/bin/env node
import { createReadStream } from 'node:fs'
import { packPicture, readPicture, pictureLimit, posterLimit } from '../src/picture.js'
import { once } from 'node:events'
import { BuddyError, check, parseProgram, emit, schema } from '../src/agent.js'
import { train, predict } from '../src/ml.js'
import { request } from '../src/protocol.js'
import { isPainting, paintLimit } from '../src/painting.js'
import pkg from '../package.json' with { type: 'json' }

const help = `Buddy Lang ${pkg.version}
  buddy --version                  print the installed version
  buddy voice FILE                 synthesize speech and sound to stereo WAV on stdout
  buddy dataset FILE NEW_DIR [PLAN.json] [VOICE.buddy]  export synthetic examples and labels
  buddy render FILE [width] [samples] [seconds]   render world (C++17) or painting (width only) to PNG
  buddy glb WORLD                  export one sculpt as animated GLB to stdout
  buddy picture WORLD [POSTER.png] write a .buddy3d world to stdout
  buddy extract FILE.buddy3d       write its Buddy source to stdout
  buddy check FILE                 validate source and report diagnostics
  buddy schema world|voice|painting|photo|videoedit|app|model|network|chat|dialogues|pretrain print JSON Schema
  buddy train FILE.buddy CORPUS.txt   pretrain a word model on plain text
  buddy train NETWORK.buddy DATA.buddy  train on dialogues or a JSON dataset
  buddy score MODEL.json HELDOUT.txt  evaluate word predictions against word frequencies
  buddy complete MODEL.json "prefix"  predict the next word or fill one [MASK]
  buddy parse FILE                 emit typed JSON nodes
  buddy emit FILE                  validate JSON nodes and write source
  buddy run FILE                   train and report metrics and predictions
  buddy train FILE [--cpu|--torch] export weights as JSON (chat defaults to bundled C/Wasm)
  buddy compact MODEL [4|6|8]      quantize chat weights for offline inference (default 6 bits)
  buddy ask MODEL "question" [--cpu] generate a chat reply offline from trained JSON
  buddy predict MODEL '[0,1]'      load a saved model and infer
  buddy build FILE [assets.json]   write a standalone app, painting or trained chat as HTML
  buddy serve MODEL [port]         loopback inference and NDJSON streaming
  buddy mcp [--playground]         stdio MCP tools with optional local browser pairing
Use - for stdin. Results and errors are JSON except voice, render, glb, picture, extract, build, emit, version and help.`

async function write(value) {
  if (!process.stdout.write(typeof value === 'string' ? value : JSON.stringify(value) + '\n'))
    await once(process.stdout, 'drain')
}
async function readBytes(path, limit) {
  const chunks = []
  let length = 0
  for await (const chunk of path === '-' ? process.stdin : createReadStream(path)) {
    length += chunk.length
    if (length > limit) throw new BuddyError('E_LIMIT', 'Input exceeds ' + limit + ' bytes')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function read(path, limit) {
  const bytes = await readBytes(path, limit)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new BuddyError('E_UTF8', 'Input must be UTF-8')
  }
}
function json(input) {
  try {
    return JSON.parse(input)
  } catch {
    throw new BuddyError('E_JSON', 'Invalid JSON')
  }
}
async function serve(bridge) {
  // Bound input even if the caller never sends a newline. One request at a time.
  process.stdin.setEncoding('utf8')
  let pending = '',
    tooLong = false
  for await (const chunk of process.stdin) {
    let start = 0
    while (start < chunk.length) {
      const end = chunk.indexOf('\n', start)
      const line = chunk.slice(start, end < 0 ? chunk.length : end)
      if (pending.length + line.length > 524288) tooLong = true
      if (!tooLong) pending += line
      if (end < 0) break
      let out
      try {
        if (tooLong) throw new Error()
        if (pending.trim()) out = request(JSON.parse(pending), bridge)
      } catch {
        out = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid or oversized JSON' } }
      }
      if (out) await write(out)
      start = end + 1
      pending = ''
      tooLong = false
    }
  }
}
async function main([command, file, input, ...rest]) {
  if (!command || command === '--help' || command === 'help') return write(help)
  if (command === '--version' || command === '-v') return write(pkg.version + '\n')
  if (command === 'dataset' && file && input && rest.length <= 2) {
    const { writeDataset } = await import('../src/dataset.js')
    const { voiceFile } = await import('./voice.js')
    const source = await read(file, 4 * 1024 * 1024)
    const plan = rest[0] ? json(await read(rest[0], 524288)) : undefined
    const soundtrack = rest[1] ? await read(rest[1], 262144) : undefined
    return write(await writeDataset(source, input, plan, { soundtrack, voice: voiceFile }))
  }
  if (command === 'voice' && file && input === undefined) {
    const { voiceFile } = await import('./voice.js')
    const wav = await voiceFile(await read(file, 262144))
    if (!process.stdout.write(wav)) await once(process.stdout, 'drain')
    return
  }
  if (command === 'glb' && file && !input) {
    const { sourceGLB } = await import('../src/asset-glb.js')
    const bytes = sourceGLB(await read(file, paintLimit * 3))
    if (!process.stdout.write(bytes)) await once(process.stdout, 'drain')
    return
  }
  if (command === 'picture' && file && !rest.length) {
    if (file === '-' && input === '-') throw new BuddyError('E_ARGUMENT', 'Use stdin for one file only')
    const source = await read(file, paintLimit * 3)
    const poster = input ? await readBytes(input, posterLimit) : undefined
    if (!process.stdout.write(packPicture(source, { poster }))) await once(process.stdout, 'drain')
    return
  }
  if (command === 'extract' && file && !input)
    return write(readPicture(await readBytes(file, pictureLimit)).source)
  if (command === 'render' && file && rest.length <= 2) {
    const { render } = await import('../src/trace/index.js')
    const [width, samples, time] = [input, ...rest].map((x) => (x === undefined ? undefined : Number(x)))
    const png = render(await read(file, paintLimit * 3), { width, samples, time })
    if (!process.stdout.write(png)) await once(process.stdout, 'drain')
    return
  }
  if (command === 'compact' && file && !rest.length) {
    const { compactChat } = await import('../src/chat.js')
    return write(compactChat(json(await read(file, 10 * 1024 * 1024)), Number(input ?? 6)))
  }
  if (
    command === 'ask' &&
    file &&
    input &&
    (!rest.length || (rest.length === 1 && rest[0] === '--cpu'))
  ) {
    const artifact = json(await read(file, 26 * 1024 * 1024))
    if (artifact?.format === 'buddy.nano.q1') {
      if (rest.length)
        throw new BuddyError('E_ARGUMENT', 'Omit --cpu for portable token network inference')
      const { compileNano } = await import('../src/nano.js')
      return write(compileNano(artifact)(input))
    }
    if (rest.length) {
      const { askCPU } = await import('./cpu-chat.js')
      return write(askCPU(artifact, input))
    }
    const { compileChat } = await import('../src/chat.js')
    return write(compileChat(artifact)(input))
  }
  if (command === 'mcp' && !input && (!file || file === '--playground')) {
    const bridge = file ? await (await import('./playground.js')).playground() : null
    try {
      return await serve(bridge)
    } finally {
      bridge?.close()
    }
  }
  if (
    !file ||
    rest.length ||
    (!['train', 'score', 'complete'].includes(command) &&
      command !== 'predict' &&
      command !== 'build' &&
      command !== 'serve' &&
      input !== undefined)
  )
    throw new BuddyError('E_ARGUMENT', 'See buddy --help')
  if (command === 'schema') return write(schema(file))
  if (command === 'score' || command === 'complete') {
    if (!file || !input || rest.length || (file === '-' && input === '-'))
      throw new BuddyError('E_ARGUMENT', 'Supply a model and a separate text input')
    const { compileLanguage, corpusLimit } = await import('../src/pretrain.js')
    const language = compileLanguage(json(await read(file, 24 * 1024 * 1024)))
    return write(
      command === 'score' ? language.score(await read(input, corpusLimit)) : language.predict(input),
    )
  }
  if (command === 'emit') return write(emit(json(await read(file, 24 * 1024 * 1024))))
  if (command === 'serve') {
    const { listen } = await import('./inference.js')
    const server = await listen(json(await read(file, 4194304)), Number(input ?? 0))
    return write({ url: 'http://127.0.0.1:' + server.address().port })
  }
  if (command === 'build') {
    const source = await read(file, 26 * 1024 * 1024)
    if (source.trimStart().startsWith('{')) {
      if (input) throw new BuddyError('E_ARGUMENT', 'Chat builds take no assets')
      const model = json(source)
      if (model?.format === 'buddy.nano.q1') {
        const { nanoPage } = await import('./nano-page.js')
        return write(await nanoPage(model))
      }
      if (source.length > 10 * 1024 * 1024) throw new BuddyError('E_LIMIT', 'Chat model exceeds 10 MiB')
      const { chatPage } = await import('./chat-page.js')
      return write(await chatPage(model))
    }
    if (isPainting(source)) {
      if (input) throw new BuddyError('E_ARGUMENT', 'Painting programs take no assets')
      const { paintingPage } = await import('./painting.js')
      return write(await paintingPage(source))
    }
    const { web } = await import('./web.js')
    return write(await web(source, input ? json(await read(input, 1048576)) : {}))
  }
  if (command === 'predict') return write(predict(json(await read(file, 4194304)), json(input)))
  if (!['run', 'check', 'parse', 'train'].includes(command))
    throw new BuddyError('E_COMMAND', 'See buddy --help')
  const text = await read(file, ['check', 'parse'].includes(command) ? paintLimit * 3 : 262144)
  if (command === 'parse') return write(parseProgram(text))
  if (command === 'check') {
    const report = check(text)
    if (!report.ok) process.exitCode = 1
    return write(report)
  }
  if (command === 'train' && /^(?:\s|\/\/[^\n]*\n)*network\s/.test(text)) {
    if (!input || (file === '-' && input === '-'))
      throw new BuddyError('E_ARGUMENT', 'Use buddy train NETWORK.buddy DATA.buddy or DATA.json')
    const { trainNetwork } = await import('./train-network.js')
    const data = await read(input, 16 * 1024 * 1024)
    if (/^(?:\s|\/\/[^\n]*\n)*dialogues\s/.test(data)) {
      const { dialoguePlan } = await import('../src/dialogues.js')
      return write(await trainNetwork(text, dialoguePlan(data)))
    }
    return write(await trainNetwork(text, json(data)))
  }
  if (command === 'train' && /^(?:\s|\/\/[^\n]*\n)*pretrain\s/.test(text)) {
    if (!input || rest.length || (file === '-' && input === '-'))
      throw new BuddyError('E_ARGUMENT', 'Use buddy train FILE.buddy CORPUS.txt')
    const { trainLanguage, corpusLimit } = await import('../src/pretrain.js')
    return write(
      trainLanguage(text, await read(input, corpusLimit), {
        onEpoch: ({ epoch, loss }) =>
          console.error('Epoch ' + epoch + '   word loss ' + loss.toFixed(5)),
      }),
    )
  }
  if (command === 'train' && /^(?:\s|\/\/[^\n]*\n)*chat\s/.test(text)) {
    if (input !== undefined && !['--cpu', '--torch'].includes(input))
      throw new BuddyError('E_ARGUMENT', 'Chat training takes --cpu or --torch')
    if (input === '--torch') {
      const { trainTorch } = await import('./train-chat.js')
      return trainTorch(text)
    }
    if (input === '--cpu') {
      const { trainCPU } = await import('./cpu-chat.js')
      return write(trainCPU(text))
    }
    const { trainChat } = await import('../src/chat.js')
    return write(
      trainChat(text, {
        onEpoch({ epoch, epochs, loss }) {
          if (epoch === 1 || epoch % 10 === 0 || epoch === epochs)
            console.error('Epoch ' + epoch + '/' + epochs + '   training loss ' + loss)
        },
      }),
    )
  }
  if (input !== undefined)
    throw new BuddyError('E_ARGUMENT', 'Use --cpu and --torch only for chat training')
  const { model, metrics, predictions } = train(text)
  return write(command === 'train' ? model : { metrics, predictions })
}
try {
  await main(process.argv.slice(2))
} catch (e) {
  const diagnostic =
    e instanceof BuddyError ? e.diagnostic : { code: 'E_IO', message: e.code ?? 'Unexpected error' }
  process.stderr.write(JSON.stringify({ ok: false, diagnostics: [diagnostic] }) + '\n')
  process.exitCode = 1
}
