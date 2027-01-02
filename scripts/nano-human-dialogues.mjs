import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { createGunzip } from 'node:zlib'
import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'
import { cleanTurn, networkDataset } from '../src/nano.js'
import { bytePairCodec } from '../src/chat/bytepair.js'

const [checkpoint, input, output] = process.argv.slice(2)
if (!checkpoint || !input || !output) throw Error('Usage: node scripts/nano-human-dialogues.mjs checkpoint.json ready.messages.jsonl.gz output.json')
const model = JSON.parse(readFileSync(checkpoint, 'utf8'))
const codec = bytePairCodec(model.vocab, true)
const sha = (s) => createHash('sha256').update(s).digest('hex')
const rows = new Map(), children = new Map()
const privacy = /\b[\w.!#$%&'*+/=?^_`{|}~-]+@[\w.-]+\.[a-z]{2,}\b|\b(?:\d[ -]?){9,}\b/i
const exclude = /\b(?:open[ -]?assistant|chatgpt|gpt-?[2345]|large language model trained by|password|credit card|social security number|malware|suicide|self.harm|explosive|bomb|firearm|weapon|illegal drug|medical diagnosis|prescription|pornograph|explicit sex|rape|kill myself)\b/i
const badLabels = ['pii','spam','lang_mismatch','not_appropriate','hate_speech','sexual_content','violence','fails_task']
const badScores = ['toxicity','severe_toxicity','obscene','identity_attack','insult','threat','sexual_explicit']
function good(m) {
  if (m.lang !== 'en' || m.deleted || !m.review_result || m.synthetic || !['assistant','prompter'].includes(m.role) || m.tree_state !== 'ready_for_export') return false
  if (typeof m.text !== 'string' || !m.text.trim() || m.text.length > 4096 || privacy.test(m.text) || exclude.test(m.text)) return false
  if (!m.labels?.pii?.count || badLabels.some(k => (m.labels?.[k]?.value ?? 0) > 0)) return false
  if ((m.labels?.quality?.value ?? 0) < .60 || m.role === 'assistant' && (m.labels?.helpfulness?.value ?? 0) < .60) return false
  if (!m.detoxify || badScores.some(k => (m.detoxify[k] ?? 1) > .25)) return false
  if (m.role === 'assistant' && m.rank != null && m.rank !== 0) return false
  return true
}
for await (const line of createInterface({input:createReadStream(input).pipe(createGunzip()),crlfDelay:Infinity})) {
  const m = JSON.parse(line)
  if (!good(m)) continue
  rows.set(m.message_id,{id:m.message_id,parent:m.parent_id,tree:m.message_tree_id,text:m.text,role:m.role,quality:m.labels.quality.value})
  if (m.parent_id) (children.get(m.parent_id) ?? (children.set(m.parent_id,[]),children.get(m.parent_id))).push(m.message_id)
}
const examples = []
for (const root of rows.values()) {
  if (root.parent != null || root.role !== 'prompter') continue
  let current = root
  let turns = []
  while (current && turns.length < 64) {
    try { cleanTurn(current.text, current.role === 'prompter') } catch { break }
    turns.push(current.text)
    const next = (children.get(current.id) ?? []).map(id=>rows.get(id)).filter(m=>m && m.role !== current.role && m.tree === current.tree)
    next.sort((a,b)=>b.quality-a.quality||a.id.localeCompare(b.id))
    current = next[0]
  }
  if (turns.length % 2) turns.pop()
  let size=0, tokens=0, bounded=[]
  for (let i=0;i<turns.length;i+=2) {
    const pair = turns.slice(i,i+2)
    const clean = pair.map((t,j)=>cleanTurn(t,j===0))
    const n=clean.reduce((s,t)=>s+codec.encode(t).length,3)
    if (tokens+n>1900) break
    size+=clean.reduce((s,t)=>s+t.length,0)
    tokens+=n
    bounded.push(...pair)
  }
  if (!bounded.length) continue
  examples.push({turns:bounded,size,tokens:tokens-1,root:cleanTurn(bounded[0],true),hash:sha(root.tree||root.id)})
}
examples.sort((a,b)=>Math.min(b.turns.length,10)-Math.min(a.turns.length,10)||a.hash.localeCompare(b.hash))
const train=[],valid=[],seen=new Set(),counts={train:{chars:0,tokens:0,multi:0,long:0},valid:{chars:0,tokens:0,multi:0,long:0}}
for (const row of examples) {
  const part=parseInt(row.hash.slice(0,8),16)%10===0?'valid':'train'
  const stats=counts[part], limit=part==='valid'?260000:3300000
  if (seen.has(row.root)||stats.chars+row.size>limit) continue
  seen.add(row.root)
  ;(part==='train'?train:valid).push(row.turns)
  stats.chars+=row.size
  stats.tokens+=row.tokens
  stats.multi+=Number(row.turns.length>=4)
  stats.long+=Number(row.tokens>=1000)
}
const data={train,valid,training:{batch:2048,epochs:2,rate:.0001,seed:731,bits:6}}
const encoded=networkDataset(model.source,data,{fixedVocabulary:model.vocab})
for(const part of ['train','valid']) {
  counts[part].tokens=encoded[part].reduce((sum,row)=>sum+row.length-1,0)
  counts[part].rows=encoded[part].length
  counts[part].longest=Math.max(...encoded[part].map(row=>row.length-1))
}
writeFileSync(output,JSON.stringify(data))
writeFileSync(output+'.manifest.json',JSON.stringify({dataset:'OpenAssistant/oasst1',license:'Apache-2.0',revision:'fdf72ae0827c1cda404aff25b6603abec9e3399b',source:'https://huggingface.co/datasets/OpenAssistant/oasst1',fileSha256:sha(readFileSync(input)),counts},null,2))
console.log(JSON.stringify(counts))
