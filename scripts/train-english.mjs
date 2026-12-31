import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
import { trainLanguage, compileLanguage } from '../src/pretrain.js'
const [directory, name = 'english'] = process.argv.slice(2)
if (!directory || !['english', 'masked'].includes(name))
  throw Error('Supply the data directory and english or masked')
const { train, dev, test, notice } = JSON.parse(read(0, 'utf8'))
const source = read('examples/pretrain/' + name + '.buddy', 'utf8')
console.time(name)
const model = trainLanguage(source, train, {
  onEpoch: (report) => {
    console.timeLog(name, report)
  },
})
model.notice = notice
write(join(directory, name + '.json'), JSON.stringify(model) + '\n')
const { score, predict } = compileLanguage(model)
const report = {
  config: model.config,
  parameters: model.parameters,
  vocabulary: model.vocabulary.length,
  words: model.words,
  history: model.history,
  dev: score(dev),
  test: score(test),
}
console.log(report, predict(name === 'english' ? 'he went to the' : 'he went [MASK] the house'))
write(join(directory, name + '-report.json'), JSON.stringify(report, null, 2) + '\n')
console.timeEnd(name)
