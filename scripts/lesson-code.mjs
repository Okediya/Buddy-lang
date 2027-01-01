import { readFileSync } from 'node:fs'
import { check } from 'buddy-lang/agent'
import { chatPlan } from 'buddy-lang/chat'

// Only reviewed, complete public programs are eligible. Never index user files.
export function codeDataset() {
  const examples = [
    ['apps/steps', 'variable', 'programming'],
    ['apps/squares', 'loop', 'function'],
    ['apps/gallery', 'buddy lang', '3d', 'app'],
    ['timeline', 'animation'],
    ['ml/line', 'training', 'inference', 'weights', 'regression'],
    ['chat/tiny', 'dataset', 'ai', 'chatbot', 'chat'],
    ['paintings/light', 'painting'],
    ['voice/hello', 'voice'],
  ]
  const rows = [
    'chat "Model A runnable examples" width 32 heads 4 layers 1 epochs 140 rate 0.004 seed 17',
  ]
  for (const [name, ...topics] of examples) {
    const source = readFileSync('examples/' + name + '.buddy', 'utf8').trim()
    if (!check(source).ok) throw Error('Invalid Buddy example ' + name)
    rows.push('', '// examples/' + name + '.buddy')
    for (const [i, topic] of topics.entries()) {
      const label = JSON.stringify('code ' + topic)
      rows.push(i ? 'also ' + label : 'pair ' + label + ' ' + JSON.stringify(source))
    }
  }
  const data = rows.join('\n') + '\n'
  chatPlan(data)
  return data
}
