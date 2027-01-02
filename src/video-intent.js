import { compile } from './ml.js'
import { videoIntentWeights } from './video-intent-weights.js'

export const videoIntentLabels = Object.freeze(['recolor','blur','pixelate','brighten','darken','isolate','outline','depth','move','scale','rotate','undo','reset','unsupported'])

// The vocabulary encodes lexical concepts, not scores. The native Buddy Lang model learns
// their relationships to edit intents from examples, including unsupported requests.
const groups = [
  'color colour recolor recolour hue tint dye paint tone',
  'red blue green yellow orange purple pink teal white black navy gold silver cyan lime magenta crimson turquoise violet grey gray',
  'blur blurry blurred blurring gaussian fuzzy fuzz hazy haze smudge',
  'soft soften softens softening softness defocus defocused sharpness sharp',
  'focus',
  'pixel pixels pixelate pixelated pixelize pixelation pixelating pixelizer mosaic',
  'block blocks blocky blockier chunky grid censor censoring censorship lowres resolution eightbit',
  'bright brighten brightens brighter brightness luminous luminosity radiant',
  'light lighter lighten lighting illuminated illumination exposure highlights',
  'dark darken darker darkens shadow shadowy dim dimmer shade shaded subdued',
  'raise increase boost lift up add more greater expand grow',
  'decrease reduce lower dim down less diminish',
  'isolate isolated isolation solo alone solely',
  'show display see visible visibility view',
  'only just byself own',
  'background surroundings other others else everything nothing',
  'cutout separate extract subject',
  'outline outlines contour trace perimeter rim border borders stroke edge edges boundary',
  'highlight emphasize mark',
  'depth deeper spatial z foreground',
  'closer close nearer near towards toward',
  'far farther further distant distance away backwards backward behind',
  'camera viewer forward front back',
  'move moving movement shift slide reposition translate drag nudge place put push pull bring',
  'left leftward right rightward horizontally horizontal',
  'up upward upwards down downward downwards higher lower vertically vertical top bottom diagonally diagonal',
  'x y position coordinate axis',
  'center centre screen frame across',
  'scale scaled scaling resize size dimensions dimension proportion proportionately width height',
  'bigger big larger large enlarge expand grow zoom',
  'smaller small shrink tiny half double twice',
  'rotate rotated rotation angle angular orientation',
  'spin spins twist pivot tilt tilting twirl clockwise counterclockwise anticlockwise degrees degree quarter upside',
  'undo undoes cancel backtrack rollback',
  'last previous recent latest justdid previoustweak',
  'reverse revert restore return',
  'reset defaults original originally untouched start fresh',
  'clear discard wipe',
  'delete remove erase',
  'all every entirety entire completely everything',
  'edits edit modification modifications adjustment adjustments effect effects history state changes change action',
  'replace replacement transform into redesign generate generated create new',
  'sky beach sunset music speak voice animate animation robot animal person cat texture expression',
  'object item selected subject this it one region thing part shape',
  'make set apply give change turn want prefer switch',
  'not dont never no',
  'and then or plus also',
  'what which why how help weather letter longer slower faster better nice somehow something',
  'transparent transparency disappear invisibility sparkle text label',
  'flip mirror',
  'percentage percent',
  'seconds second from until between now onwards onward moment point later end future remainder remaining time',
  'please could would can you i',
  'out',
  'without hide invisible obscured obscure',
  'take off',
  'after before',
  'back step once',
  'contrast saturation opacity speed voiceover audio video',
  'addnew',
  'turn'
].map(group=>new Set(group.split(' ')))

// Polarity and word-order interactions distinguish lowering brightness from raising it,
// and requests to preserve a subject from requests to erase or generate it.
const interactions = [
  /\b(?:less|reduc\w*|lower|decreas\w*|down|take away)\b.{0,28}\b(?:bright\w*|light\w*|exposure|highlights|illumination|luminosity|lighting)\b/,
  /\b(?:less|reduc\w*|lower|decreas\w*)\b.{0,24}\b(?:dark\w*|shadow\w*|dim\w*)\b/,
  /\b(?:remove|hide|extract|cut out|separate|isolate)\b.{0,42}\b(?:background|surroundings|everything else|other objects)\b/,
  /\b(?:remove|delete|erase|replace)\b.{0,20}\b(?:object|item|person|subject|selected)\b/,
  /\b(?:replace|generate|create|add a new|redesign|transform)\b/,
  /\b(?:move|shift|slide|reposition|translate|drag|nudge|place|put|push|pull|bring)\b.{0,28}\b(?:up|down|left|right|top|bottom|horizontal\w*|vertical\w*|center|centre)\b/,
  /\b(?:move|shift|slide|reposition|push|pull|bring|put)\b.{0,28}\b(?:closer|nearer|further|farther|away|depth|camera|foreground|background|viewer|z axis)\b/,
  /\b(?:restore|revert|remove|delete|clear|wipe|discard|reset)\b.{0,20}\b(?:all|every|original|entire|completely|everything)\b/,
]

const phrases = [
  [/\b(?:from|at) (?:this|that|the current) (?:moment|point|frame|time) (?:forward|onward|onwards|on)\b/g,' time '],
  [/(?:\b)(?:out of focus|out-of-focus)(?:\b)/g,' defocus '],
  [/(?:\b)(?:soft focus|soft-focus)(?:\b)/g,' soft focus '],
  [/(?:\b)(?:by itself|its own|on its own)(?:\b)/g,' byself '],
  [/\b(?:low[ -]res|low[ -]resolution)\b/g,' lowres '],
  [/\b(?:eight[ -]bit|8[ -]bit)\b/g,' eightbit '],
  [/\broll back\b/g,' rollback '],
  [/\b(?:left[ -]hand|right[ -]hand)\b/g,m=>m.startsWith('left')?' left ':' right '],
  [/\b(?:counter[ -]clockwise|anti[ -]clockwise)\b/g,m=>m.startsWith('counter')?' counterclockwise ':' anticlockwise '],
  [/\bjust did\b/g,' justdid '],
  [/\bcut out\b/g,' cutout '],
  [/#[0-9a-f]{6}\b/g,' color blue '],
  [/\badd a new\b/g,' addnew '],
  [/\bmake (?:the )?other\b/g,' makeother '],
  [/\b(?:don't|don’t|do not)\b/g,' dont ']
]

export function videoIntentTokens(prompt) {
  let p=String(prompt).slice(0,1000).toLowerCase().normalize('NFKC')
  for(const [rx,replace] of phrases)p=p.replace(rx,replace)
  return p.match(/[a-z]+/g)??[]
}

export const videoIntentInputCount=groups.length+interactions.length+3

export function videoIntentFeatures(prompt) {
  const tokens=videoIntentTokens(prompt), set=new Set(tokens)
  const weak=new Set([4,10,11,13,14,15,16,18,22,27,40,43,44,45,46,50,51,52,53,54,55,56,57,60])
  const features=groups.map((group,i)=>[...group].some(token=>set.has(token))?(weak.has(i)?.28:1.6):0)
  const phrase=String(prompt).toLowerCase()
  features.push(...interactions.map(rule=>rule.test(phrase)?1.8:0))
  // These express syntax without selecting a particular action.
  features.push(Math.min(.3,tokens.length/60),/\d/.test(prompt)?.28:0, /\d+(?:\.\d+)?\s*%/.test(prompt)?.28:0)
  return features
}

let run
function infer(prompt) {
  run??=compile(videoIntentWeights)
  return run(videoIntentFeatures(prompt)).probabilities
}

const unsupported=(confidence=0, reason='uncertain')=>({intent:'unsupported',confidence,reason})

export function predictVideoIntent(prompt) {
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1000)return unsupported(0,'empty-or-long')
  const tokens=videoIntentTokens(prompt)
  const meaningful=videoIntentFeatures(prompt).slice(0,-3).filter(Boolean).length
  if(!meaningful||!tokens.length)return unsupported(0,'out-of-domain')
  // Explicit negation and alternatives cannot safely be executed as affirmative edits.
  if(/\b(?:don't|don’t|do not|never)\b/i.test(prompt))return unsupported(1,'negated-request')
  if(/\bor\b/i.test(prompt))return unsupported(1,'ambiguous-alternative')
  if(/\b(?:draw|create|generate|invent|add)\b.{0,35}\b(?:new|next to|another|circle|square|box|person|character|hat|text label|shapes?)\b/i.test(prompt)&&!/\b(?:outline|border|stroke|perimeter|line around|circle the edges)\b/i.test(prompt))return unsupported(1,'unsupported-generation')
  if(/\b(?:remove|erase|delete)\b.{0,40}\b(?:color|colour|tint|hue|shade)\b/i.test(prompt))return unsupported(1,'ambiguous-removal')
  if(/\b(?:invisible|transparent|disappear|hide)\b/i.test(prompt)&&!/\b(?:background|surroundings|everything else|other objects|all other)\b/i.test(prompt)&&!/\b(?:pixels?|mosaic|blur)\b/i.test(prompt))return unsupported(1,'unsupported-visibility')
  const p=prompt.toLowerCase()
  const parts=p.split(/\b(?:and then|and|then|or|plus|also)\b/).map(s=>s.trim()).filter(Boolean)
  if(parts.length>1) {
    const candidates=parts.map(part=>{
      const scores=infer(part), index=scores.indexOf(Math.max(...scores))
      return scores[index]>.57&&index!==videoIntentLabels.length-1?videoIntentLabels[index]:null
    }).filter(Boolean)
    if(new Set(candidates).size>1)return unsupported(1,'multiple-edits')
  }
  const probabilities=infer(prompt)
  const ranks=probabilities.map((prob,index)=>({prob,index})).sort((a,b)=>b.prob-a.prob)
  const {index,prob}=ranks[0], margin=prob-ranks[1].prob
  if(index===videoIntentLabels.length-1)return unsupported(prob,'model-unsupported')
  if(prob<.57||margin<.17)return unsupported(prob,'model-uncertain')
  return {intent:videoIntentLabels[index],confidence:prob}
}
