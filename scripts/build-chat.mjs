// Release engineering only. Users get the compiled engine in the package.
// Rebuild with Zig 0.14.1. No dynamic downloads or model-supplied binaries.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const dir = mkdtempSync(join(tmpdir(), 'buddy-wasm-'))
try {
  for (const name of process.argv.includes('--nano-xl')
    ? ['nano-xl']
    : process.argv.includes('--nano-long')
    ? ['nano-long']
    : process.argv.includes('--nano')
      ? ['nano']
      : ['decode', 'fit']) {
    const train = name === 'fit'
    const target = join(dir, name + '.wasm')
    const symbols = name.startsWith('nano')
      ? ['configure', 'weights', 'step']
      : ['configure', 'weights', 'generate', 'tokens', 'score']
    if (train) symbols.push('initialize', 'rows', 'epoch', 'gradients', 'clear_grad', 'learn')
    execFileSync(
      process.env.ZIG || 'zig',
      [
        'cc',
        '-target',
        'wasm32-freestanding',
        '-std=c11',
        '-O3',
        '-msimd128',
        '-mbulk-memory',
        '-nostdlib',
        '-ffp-contract=off',
        '-Wl,--no-entry',
        '-s',
        ...(train ? [] : ['-DINFERENCE_ONLY']),
        ...(name.startsWith('nano') ? ['-DNANO'] : []),
        ...(['nano-long','nano-xl'].includes(name) ? ['-DNANO_LONG'] : []),
        ...(name === 'nano-xl' ? ['-DNANO_XL'] : []),
        ...symbols.map((s) => '-Wl,--export=' + s),
        '-o',
        target,
        'src/chat/core.c',
      ],
      { stdio: 'inherit' },
    )
    const bytes = readFileSync(target)
    new WebAssembly.Instance(new WebAssembly.Module(bytes), { math: Math })
    const source =
      '// Generated from core.c by scripts/build-chat.mjs with Zig 0.14.1.\nexport default ' +
      JSON.stringify(bytes.toString('base64')) +
      '\n'
    writeFileSync('src/chat/' + name + '-wasm.js', source)
    console.log(name, bytes.length, 'bytes')
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
