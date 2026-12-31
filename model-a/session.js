import { calculate } from './arithmetic.js'
import { questionIndex } from './questions.js'
import { createApp } from 'buddy-lang/app'
import { parse } from 'buddy-lang/language'
import { compileChat, words } from 'buddy-lang/chat'

// Named, local capabilities only. Text from the network is never executed.
export function conversation(source, artifact, readMessage, questions) {
  const ask = compileChat(artifact)
  const match = questions ? questionIndex(questions) : null
  const app = createApp(source, {
    capabilities: {
      readMessage,
      calculate,
      normalize: (text) => words(text).join(' '),
      recall: (prompt) =>
        /^(?:(?:do you )?remember my name|who am i|what(?: is|'s) my name|tell me my name|what did i say my name was)$/.test(
          prompt,
        ),
      introduction: (text) => {
        const message = text.trim().replace(/^(?:hey|hi|hello)[, ]+/i, '')
        const named = message.match(
          /^(?:my name is|call me|my name's)\s+(\p{L}[\p{L}'’-]{0,28}(?: \p{L}[\p{L}'’-]{0,28})?)[.!]?$/iu,
        )
        if (named) return named[1]
        const possible = message.match(/^(?:I['’]m|I am) (\p{Lu}[\p{L}'’-]{1,28})[.!]?$/u)?.[1]
        return possible && !artifact.inputs.includes(possible.toLowerCase()) ? possible : ''
      },
      recolor(prompt, shape) {
        const match =
          /^(?:make it |change it to |now |what about |turn it |make that )?(red|blue|yellow|orange|purple|pink|white|black|green)(?: instead)?$/.exec(
            prompt,
          )
        return match ? 'draw ' + (match[1] === 'orange' ? 'an ' : 'a ') + match[1] + ' ' + shape : prompt
      },
      nextQuestion(prompt) {
        const follow = {
          'another joke': 'third joke',
          'third joke': 'tell me a joke',
          'another story': 'third story',
          'third story': 'tell me a story',
          'another fact': 'third fact',
          'third fact': 'give me a fun fact',
          'another poem': 'write a poem',
          'explain training': 'what are model weights',
          'gravity example': 'explain gravity',
        }
        if (Object.hasOwn(follow, prompt)) return follow[prompt]
        if (/\b(jokes?|funny|laugh)\b/.test(prompt)) return 'another joke'
        if (/\b(story|stories)\b/.test(prompt)) return 'another story'
        if (/\b(fact|facts)\b/.test(prompt)) return 'another fact'
        if (/\b(poem|poetry)\b/.test(prompt)) return 'another poem'
        if (/\b(riddle|puzzle|game)\b/.test(prompt)) return 'riddle answer'
        if (/\bgravity\b/.test(prompt)) return 'gravity example'
        if (/\b(train|training|weights|ai|neural|transformer)\b/.test(prompt)) return 'explain training'
        if (/\b(buddy|code|lang|programming)\b/.test(prompt)) return 'show me a 3d scene'
        if (/\b(sun|moon|planet|earth)\b/.test(prompt)) return 'tell me about the solar system'
        return ''
      },
      related: (prompt) => match?.related(prompt) ?? '',
      generate(prompt) {
        const cleaned = prompt
          .replace(/\b(please|kindly|could you|would you)\b/g, '')
          .trim()
          .replace(/ +/g, ' ')
        if (!cleaned || words(cleaned).length > 32 || cleaned.length > 1024) return ''
        const request = match ? match(cleaned) : cleaned
        if (!request) return ''
        const { text, coverage, confidence, complete } = ask(request)
        if (!complete || coverage < 1 || confidence < 0.8) return ''
        return text
      },
      sceneShape(line) {
        if (!/^(sphere|box|tree|cylinder) at 0 1 0 color #[a-f0-9]{6}$/.test(line)) return ''
        return parse('world "Studio" grid off focus 1\n' + line)[1].kind
      },
    },
  })
  return Object.assign(app, { engine: ask.engine })
}
