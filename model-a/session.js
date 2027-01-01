import { relationContext, relationReader, isFact } from './relations.js'
import { definition, recallDefinition, teachHint, wordReader, question } from './context.js'
import { corroborate } from './meaning.js'
import { calculate } from './arithmetic.js'
import { questionIndex } from './questions.js'
import { casual, dialogueReader } from './dialogue.js'
import { referenceReader, confirmation } from './knowledge.js'
import { answerReader } from './answers.js'
import { atlasReader } from './atlas.js'
import { createApp } from 'buddy-lang/app'
import { parse } from 'buddy-lang/language'
import { compileChat, words, indexText } from 'buddy-lang/chat'

function followUpExcerpt(prompt, evidence) {
  const patterns = [
    [
      /^(?:who founded it|who (?:created|started) it|who is the founder)$/,
      /\bfounded by\b|\bfounded\b.*\bby\b|\bfounders?\b/i,
    ],
    [/^(?:when|what year) was it (?:founded|established)$/, /\b(?:founded|established)\b.*\b\d{4}\b/i],
    [
      /^what (?:is|was|are|were) (?:she|he|it|they) (?:famous|known) for$/,
      /\b(?:known|famous|notable|recognized) for\b/i,
    ],
    [/^where (?:is|was) it (?:based|located|headquartered)$/, /\b(?:based|located|headquartered) in\b/i],
    [/^(?:who (?:wrote|authored) (?:it|that)|who was the author)$/, /written by|authored by/i],
    [
      /^(?:when|what year) was (?:it|that) (?:released|published|written)$/,
      /published in \d{4}|\(\d{4}\) was written/i,
    ],
    [/^where was (?:she|he) born$/, /\bborn in \p{Lu}/u],
  ]
  const cue = patterns.find(([question]) => question.test(prompt))?.[1]
  return cue && evidence.split(/(?<=[.?!])\s+(?=\p{Lu})/u).find((line) => cue.test(line))
}

// Named, local capabilities only. Text from the network is never executed.
export function conversation(source, artifact, readMessage, questions, features, contextModel, turns) {
  const ask = compileChat(artifact)
  const verify = corroborate(features ?? [], ask)
  const match = questions ? questionIndex(questions, features) : null
  let dictionary = null,
    nextFollow = '',
    nextTopic = ''
  let nouns,
    atlas,
    online,
    origin = ''
  const reference = turns?.knowledge ? referenceReader(turns.knowledge) : null
  const compose = turns?.answers ? answerReader(turns.answers) : null
  const dialogue = turns
    ? dialogueReader(
        turns,
        (p) => match?.(p),
        () => dictionary,
      )
    : null
  function dictionaryQuery(message, previous) {
    const cleaned = casual(message)
      .replace(/^what does (?:a|an) /, 'what does ')
      .replace(/ (?:in simple (?:terms|words)|in (?:plain english|everyday language))$/, '')
    const original = question(message)
    const request = original?.explicit ? original : question(cleaned)
    const synonyms = cleaned.match(
      /^(?:what(?:'s| is| are) |(?:can you )?(?:give|show) me )?(?:a |some )?(?:synonyms?|another word|similar words) (?:of|for|to) ([a-z]{3,32})$/,
    )
    if (synonyms) return { word: synonyms[1], synonyms: true }
    if (request?.explicit) {
      if (reference?.(message, '', null)) return
      if (atlas?.(message)) return
      if (/^(?:it|that|this|you|me|your|my|he|she|they|we|who|what)$/i.test(request.name)) return
      const prompt = words(message).join(' ')
      if (!/^define\b/i.test(message) && match?.(prompt)) return
      if (
        cleaned !== prompt &&
        !/^define\b/.test(cleaned) &&
        (match?.(cleaned) || dialogue?.subjectOf(cleaned))
      )
        return
      return { word: request.name.toLowerCase(), text: request.context }
    }
    if (
      previous &&
      words(message).includes(previous) &&
      !message.endsWith('?') &&
      !/^(?:remember|forget|explain|draw|tell|show|write|give|make)\b/i.test(message)
    )
      return { word: previous, text: message }
  }
  let lookup = null,
    passage = '',
    readLinks = null
  function setText(text) {
    lookup = text ? indexText(text) : null
    readLinks = text ? relationReader(text, true) : null
    passage = text.trim()
  }
  function decode(request) {
    if (!request) return ''
    const { text, coverage, confidence, complete } = ask(request)
    return complete && coverage === 1 && confidence >= 0.8 ? text : ''
  }
  const app = createApp(source, {
    capabilities: {
      readMessage,
      lookupText: () => online.answer,
      lookupSource: () => online.source,
      lookupTitle: () => 'web ' + online.title,
      answerFrom: (evidence) => compose?.(online.question, online.title, evidence) || '',
      calculate,
      englishLookup(message, previous, memory, meaning) {
        if (!dictionary || meaning || definition(message) || recallDefinition(message, memory)) return ''
        const query = dictionaryQuery(message, previous)
        if (!query) return ''
        if (query.synonyms) {
          const entries = dictionary.rank(query.word)
          if (!entries.length) return ''
          const terms = [...new Set(entries.flatMap((e) => e.synonyms))].slice(0, 8)
          return (
            query.word +
            '\n\n' +
            (terms.length
              ? 'Related words across possible meanings include ' + terms.join(', ') + '.'
              : 'I don’t have a synonym for this word yet.')
          )
        }
        return dictionary.lookup(query.word, query.text)
      },
      englishSubject(message, previous) {
        return dictionaryQuery(message, previous)?.word ?? ''
      },
      taughtPrompt(message) {
        const item = definition(message)
        return item ? 'What does ' + item.name + ' mean?' : ''
      },
      clarify(message, relatedPrompt) {
        const text = casual(message)
        if (/\b(my bank|my account|my balance|password|my neighbour|my neighbor)\b/.test(text))
          return 'I can’t see private information about you or other people. Please keep account details private.'
        if (
          /\b(today|tomorrow|current|currently|latest|right now|stock price|weather|president of)\b/.test(
            text,
          )
        )
          return 'I can’t verify that from my offline information. Check a current source for the latest details.'
        if (relatedPrompt)
          return 'I can explain the general topic, but I can’t verify that specific detail. Is the related question below useful?'
        if (/^who (?:is|was|are|were)\b/.test(text))
          return 'I couldn’t identify that person offline. What are they known for?'
        if (/^how (?:do|can|should|would) (?:i|we)\b/.test(text))
          return 'What have you tried so far, and which step is giving you trouble?'
        if (/^(?:write|compose|draft|create) /.test(text))
          return 'What should the main point be, and who is it for? You can also add source text for me to work from.'
        return (
          teachHint(message) ||
          'I’m missing some context. What’s the main thing you want to find out? You can also add a text or document for me to search.'
        )
      },
      ...(contextModel ? wordReader(contextModel) : { wordReply: () => '' }),
      relationContext,
      inferRelations(message, memory, previous) {
        if (readLinks) return readLinks(message)
        if (/\b(?:change|switch) (?:the )?(?:subject|topics?)\b/i.test(message)) return ''
        if (/^remember\b/i.test(message)) return ''
        return relationReader(memory)(message, previous)
      },
      memoryEdit(message, memory) {
        if (
          /^(?:(?:honestly|well|actually)[, ]+)?(?:it|today|i|we) (?:has|have|had) (?:been |a |an |such )/i.test(
            message,
          )
        )
          return memory
        if (/^forget (?:my notes|what i (?:said|told you)|everything)[.!]?$/i.test(message)) return ''
        const fact =
          message.match(/^remember(?: that| this)?(?:\s*:\s*|\s+)(.+)$/i)?.[1]?.trim() ??
          (definition(message) || isFact(message) ? message : '')
        if (
          !fact ||
          message.endsWith('?') ||
          /^(?:my name|me|what|when|where|how|who)\b/i.test(fact) ||
          !words(fact).length ||
          fact.includes('\0')
        )
          return memory
        const replacement = definition(fact)?.name.normalize('NFC').toLowerCase()
        const all = [
          fact,
          ...memory
            .split('\n')
            .filter(
              (s) =>
                s &&
                s !== fact &&
                (!replacement || definition(s)?.name.normalize('NFC').toLowerCase() !== replacement),
            ),
        ]
        while (all.join('\n').length > 3000) all.pop()
        return all.join('\n')
      },
      memoryReply(message, memory) {
        if (!memory) return ''
        const taught = recallDefinition(message, memory)
        if (taught) return taught
        if (
          /^(?:what (?:did i (?:tell you|ask you to remember)|do you remember)|show my notes)[?.!]?$/i.test(
            message,
          )
        )
          return memory
        if (!/^(?:what|when|how|who|where|which|why|remind me|tell me about)\b/i.test(message)) return ''
        try {
          const hit = indexText(memory)(message.replace(/^remind me(?: of| about)? /i, ''))
          return hit.replace(/^Line \d+ · /, '')
        } catch {
          return ''
        }
      },
      hasText: () => Boolean(lookup),
      readText(query, previous) {
        // Use an unambiguous single statement for local date questions.
        if (passage.length <= 300 && !/[.!?]\s/.test(passage)) {
          const answer = compose?.(query, '', passage)
          if (answer) return answer
        }
        return lookup?.(query, previous) ?? ''
      },
      clearText: () => {
        setText('')
        return false
      },
      discuss(prompt, subject, lastAnswer, evidence, message, earlier, follow, sourceName, person) {
        nextFollow = ''
        origin = ''
        const local = compose?.(message)
        if (local) {
          origin = 'Model A · From your question'
          nextTopic = ''
          return local
        }
        if (evidence && subject.startsWith('web ')) {
          const title = subject.slice(4)
          const answer = compose?.(message, title, evidence)
          // A second sentence often identifies a founder or achievement.
          // Quote it verbatim if this is asking about the same article.
          const excerpt = followUpExcerpt(prompt, evidence)
          if (answer || excerpt || confirmation(prompt)) {
            origin = sourceName
            nextTopic = subject
            if (answer || excerpt) return answer || excerpt
            const sentences = evidence.split(/(?<=[.?!])\s+(?=\p{Lu})/u)
            const extra = sentences.find((line) => !lastAnswer.includes(line))
            if (/^(more|tell me more|go on|what else)$/.test(prompt))
              return (
                extra ||
                'That’s all I have from ' +
                  sourceName +
                  ' for ' +
                  title +
                  '. What detail are you curious about?'
              )
            return 'My source is ' + sourceName + ' for ' + title + '. It says “' + sentences[0] + '”'
          }
          if (
            /^(?:when|what year|where|how old|who founded|what is) .*\b(?:she|he|it|they|her|him)\b/.test(
              prompt,
            )
          ) {
            origin = sourceName
            nextTopic = subject
            return 'I couldn’t verify that detail from ' + sourceName + ' for ' + title + '.'
          }
        }
        const builtin = dialogue?.subjectOf(
          casual(prompt)
            .replace(/^(?:(?:no )?sorry |but )+/, '')
            .replace(/^(?:and |now |no )?(?:how about|what about|tell me about|i meant) /, 'explain '),
        )
        const corrected = /^(?:no |but )?sorry |^(?:no )?i (?:meant|mean|was asking about) /.test(prompt)
        const ref =
          corrected && builtin
            ? null
            : reference?.(prompt, subject, builtin ? null : nouns, atlas, follow)
        if (ref) {
          nextFollow = ref.follow ?? ''
          nextTopic = !ref.topic || ref.topic.startsWith('atlas ') ? ref.topic : 'ref ' + ref.topic
          origin = ref.by
          return ref.answer
        }
        if (confirmation(prompt) && !['more', 'tell me more', 'go on'].includes(prompt)) {
          nextTopic = subject
          const example = subject && dialogue?.turn('give me an example', subject)?.answer
          return (
            example ||
            (lastAnswer
              ? 'Which part of my last reply would you like me to check?'
              : 'What would you like me to check?')
          )
        }
        const display = subject.startsWith('atlas ')
          ? atlas?.display(subject)
          : /^(?:web|ref) /.test(subject)
            ? subject.replace(/^\w+ /, '')
            : ''
        const result = dialogue?.turn(prompt, subject, { lastAnswer, earlier, follow, person, display })
        nextFollow = result?.follow ?? ''
        nextTopic = result?.topic ?? dialogue?.subjectOf(prompt) ?? ''
        return result?.answer ?? ''
      },
      subjectAfter: () => nextTopic,
      followAfter: () => nextFollow,
      attribution: () => origin,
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
      normalize(text, shape) {
        const prompt = words(text).join(' ')
        if (!shape) return prompt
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
          .replace(/\b(please|kindly|could you|would you mind|would you)\b/g, '')
          .trim()
          .replace(/ +/g, ' ')
        if (!cleaned || words(cleaned).length > 32 || cleaned.length > 1024) return ''
        const pair = match?.comparison(cleaned)
        if (pair) {
          const responses = pair.map(decode)
          return responses.length === 2 && responses.every(Boolean) && responses[0] !== responses[1]
            ? responses.join('\n\n')
            : ''
        }
        const request = match ? match(cleaned) || match(casual(cleaned)) : cleaned
        return request ? decode(request) : verify(cleaned)
      },
      sceneShape(line) {
        if (!/^(sphere|box|tree|cylinder) at 0 1 0 color #[a-f0-9]{6}$/.test(line)) return ''
        return parse('world "Studio" grid off focus 1\n' + line)[1].kind
      },
    },
  })
  return Object.assign(app, {
    engine: ask.engine,
    setText,
    async acceptWebResult(title, answer, question = '', source = 'Wikipedia') {
      if (
        lookup ||
        typeof source !== 'string' ||
        !source ||
        source.length > 64 ||
        typeof title !== 'string' ||
        !title ||
        title.length > 160 ||
        typeof answer !== 'string' ||
        typeof question !== 'string' ||
        question.length > 1024 ||
        !answer ||
        answer.length > 3000
      )
        throw Error('Invalid lookup')
      online = { title, answer, question, source }
      try {
        await app.dispatch('webResult')
      } finally {
        online = null
      }
    },
    setAtlas(records) {
      atlas = atlasReader(records, turns.atlas, turns.atlasTraining)
    },
    setEnglish(reader, graph) {
      dictionary = reader
      nouns = graph
    },
  })
}
