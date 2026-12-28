import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { parse, format, props, kinds } from '../src/language.js'

for (const name of readdirSync('examples').filter((s) => s.endsWith('.strata'))) {
  test(name + ' survives a visual edit roundtrip', () => {
    const source = readFileSync('examples/' + name, 'utf8')
    const ast = parse(source)
    assert.deepEqual(parse(format(ast)), ast)
    assert.equal(ast[0].kind, 'world')
  })
}
test('all objects have parseable material and transform defaults', () => {
  for (const kind of kinds) {
    const n = props({ kind, label: 'Hello' })
    assert.deepEqual(parse('world "x"\n' + format([n]))[1].at, [0, 0, 0])
  }
})
test('comments and quoted slashes, quotes and spaces', () => {
  const ast = parse('// test\nworld "A // B"\ntext "say \\"Hello\\"" at -1.25 0 5 // note')
  assert.equal(ast[0].label, 'A // B')
  assert.equal(ast[1].label, 'say "Hello"')
  assert.deepEqual(ast[1].at, [-1.25, 0, 5])
  assert.deepEqual(parse(format(ast)), ast)
})
test('rejects invalid shapes, numbers, fields and commands', () => {
  for (const bad of [
    'world "two"',
    'exec "javascript"',
    'text foo',
    'text ""',
    'box at 0 0',
    'box at 0 Infinity 0',
    'box size -1',
    'box size 2 size 3',
    'box depth NaN',
    'box color red',
    'box __proto__ "test"',
    'fox hidden false',
    'fox action fly',
    'chart values "-1,3"',
    'table rows "A,B|1"',
    'tree angle 180',
    'fox action player\nbox action player',
  ]) {
    assert.throws(() => parse('world "Test"\n' + bad), /Line [23]/, bad)
  }
  assert.throws(() => parse('box'), /world/)
  assert.throws(() => parse('world "Test"\n' + 'sphere\n'.repeat(181)), /180/)
})
