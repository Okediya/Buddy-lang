import { createApp } from 'buddy-lang/app'
import { parse } from 'buddy-lang/language'
import { compileChat, words } from 'buddy-lang/chat'

// Named, local capabilities only. Text from the network is never executed.
export function conversation(source, artifact, readMessage) {
  const ask = compileChat(artifact)
  const app = createApp(source, {
    capabilities: {
      readMessage,
      normalize: (text) => words(text).join(' '),
      introduction: (text) =>
        text.trim().match(/^(?:my name is|call me)\s+(\p{L}[\p{L}'’-]{0,28})(?:[.!])?$/iu)?.[1] ?? '',
      recolor(prompt, shape) {
        const match =
          /^(?:make it |change it to |now |what about |turn it |make that )?(red|blue|yellow|orange|purple|pink|white|black|green)(?: instead)?$/.exec(
            prompt,
          )
        return match ? 'draw a ' + match[1] + ' ' + shape : prompt
      },
      nextQuestion(prompt) {
        if (/\bjoke\b/.test(prompt)) return 'another joke'
        if (/\bstory\b/.test(prompt)) return 'another story'
        if (/\bfact\b/.test(prompt)) return 'another fact'
        if (/\bgravity\b/.test(prompt)) return 'gravity example'
        if (/\b(train|training)\b/.test(prompt)) return 'explain training'
        if (/\b(buddy|code|lang)\b/.test(prompt)) return 'show me a 3d scene'
        return ''
      },
      generate(prompt) {
        const cleaned = prompt.replace(/\b(please|kindly|could you|would you)\b/g, '').trim()
        if (words(cleaned).length > 24 || cleaned.length > 1024) return ''
        const { text, coverage, confidence, complete } = ask(cleaned)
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
