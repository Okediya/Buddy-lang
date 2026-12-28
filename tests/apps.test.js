import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createApp } from 'buddy-lang/app'
import { html } from 'buddy-lang/web'
import { check } from 'buddy-lang/agent'
import { frames, sampleTrack } from '../src/timeline.js'
const src = (file) => readFileSync('examples/apps/' + file + '.buddy', 'utf8')
const program = (code) => 'app "Test" description "Test"\n' + code

test('layouts, loops, typed functions, conditional rendering and event state', async () => {
  const app = createApp(src('counter'))
  assert.equal(app.view()[2].children.length, 3)
  await app.dispatch('increment')
  assert.equal(app.view()[2].children[2].children[1].text, 'Score 9')
  assert.equal(app.view()[2].animation.frames.length, 3)
  assert.equal(app.state().count, 1)
  await app.dispatch('reset')
  assert.equal(app.state().count, 0)
})
test('tensor algebra, shape and type errors', () => {
  const app = createApp(
    program(`state a: tensor = matmul([[1, 2],[3, 4]],[[5],[6]])
state b: tensor = transpose(a)
state c: tensor = mul(add([1, 2],[0, 1]),[2, 3])
state d: number = mean(c)
state s: number = sum(softmax([999, -999, 12]))
state ok: bool = d > s and not false`),
  )
  assert.deepEqual(app.state(), { a: [[17], [39]], b: [[17, 39]], c: [2, 9], d: 5.5, s: 1, ok: true })
  for (const code of [
    'let x: number = "no"',
    'text str([[1],[1,2]])',
    'text str(matmul([[2]],[[3],[4]]))',
    'text str(1/0)',
    'for i in range(129)\ntext "x"\nend',
    'text fetch("url")',
    'text process.env',
    'text str(1 + true)',
    'call save() -> a',
    'fn f(x: number): number = f(x)\ntext str(f(1))',
    'component Test()\nuse Test()\nend\nuse Test()',
    'for i in range(128)\nfor j in range(128)\ntext "x"\nend\nend',
    'for i in range(100)\nfor j in range(100)\nfor k in range(100)\nend\nend\nend',
  ])
    assert.equal(check(program(code)).ok, false, code)
})
test('handler failures roll back state and cannot access ungranted capabilities', async () => {
  const app = createApp(src('workflow'), { capabilities: { stock: () => 17 } })
  await assert.rejects(app.dispatch('sync'), /granted/)
  assert.equal(app.state().count, 0)
  const bad = createApp(src('workflow'), { capabilities: { stock: () => 17, save: () => false } })
  await assert.rejects(bad.dispatch('sync'), /number/)
  assert.equal(bad.state().count, 0)
  const good = createApp(src('workflow'), { capabilities: { stock: () => 17, save: (n) => n } })
  const result = good.dispatch('sync')
  await assert.rejects(good.dispatch('sync'), /running/)
  await result
  assert.equal(good.state().count, 17)
})
test('bounded feedback workflow reads the new state each step', async () => {
  let x = 0
  const app = createApp(src('agent'), { capabilities: { observe: () => x, act: (step) => (x += step) } })
  await app.dispatch('seek')
  assert.deepEqual(app.state(), { steps: 3, position: 3 })
})
test('image bindings require host approval and markup is escaped', () => {
  const app = createApp(src('workflow'))
  assert.throws(() => html(app.view(), { logo: 'javascript:bad()' }))
  const view = html(app.view(), { logo: './logo.png' })
  assert.match(view, /alt="Store logo"/)
  const unsafe = createApp(program('heading "<img src=x onerror=alert(1)>"'))
  assert(!html(unsafe.view()).includes('<img'))
})
test('timeline interpolation, wrap, reversal and malformed tracks', () => {
  const t = '0,0,0,0,0,0,0,1|2,4,0,0,0,360,0,2'
  const keys = frames(t)
  assert.equal(sampleTrack(keys, 1)[4], 180)
  assert.equal(sampleTrack(keys, 3, 'linear', 'pingpong')[0], 2)
  assert.equal(sampleTrack(keys, 4, 'linear', 'loop')[0], 0)
  assert.equal(sampleTrack(keys, 1, 'step')[0], 0)
  assert.equal(sampleTrack(keys, 2, 'step')[6], 2)
  assert(!check('world "t"\nfox track "' + t + '" action player').ok)
  assert(!check('world "t"\nfox track "0,0,1|2,2,2"').ok)
})
