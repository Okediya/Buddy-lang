import { createReadStream, createWriteStream, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { pipeline } from 'node:stream/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { tokenNetwork } from '../src/nano.js'
import { bytePairCodec } from '../src/chat/bytepair.js'

const [modelPath, input, binary, metaPath, tokenLimit='10000000'] = process.argv.slice(2)
if (!modelPath || !input || !binary || !metaPath) throw Error('Usage: node scripts/nano-stream-prepare.mjs vocabulary-model.json documents.jsonl stream.bin meta.json [training token limit]')
const limit=Number(tokenLimit)
if (!Number.isInteger(limit)||limit<1000||limit>100000000) throw Error('Choose between 1,000 and 100 million token positions')
const base=JSON.parse(readFileSync(modelPath,'utf8'))
const config=tokenNetwork(base.source), {width,heads,layers,vocabulary,context,parameters}=config
if(base.vocab.length+4!==vocabulary)throw Error('Invalid vocabulary')
const codec=bytePairCodec(base.vocab,true)
const scratch=mkdtempSync(join(tmpdir(),'buddy-text-'))
const paths={train:join(scratch,'train.bin'),valid:join(scratch,'valid.bin')}
const stats={train:{rows:0,tokens:0,documents:0},valid:{rows:0,tokens:0,documents:0}}
const streams={train:createWriteStream(paths.train),valid:createWriteStream(paths.valid)}
const seen=new Set(), rowHashes=new Map()
const hash=s=>createHash('sha256').update(s).digest('hex')
try {
  for await(const line of createInterface({input:createReadStream(input),crlfDelay:Infinity})) {
    const doc=JSON.parse(line), split=doc.split
    if(!['train','valid'].includes(split)||typeof doc.text!=='string'||doc.text.length>65535)throw Error('Invalid document')
    const cap=split==='train'?limit:Math.min(200000,Math.max(1000,Math.floor(limit/50)))
    if(stats.train.tokens>=limit-256 && stats.valid.tokens>=Math.min(200000,Math.max(1000,Math.floor(limit/50)))-256)break
    if(stats[split].tokens>=cap-256)continue
    const clean=doc.text.normalize('NFKC').replace(/\s+/gu,' ').trim()
    if(!clean||seen.has(hash(clean)))continue
    seen.add(hash(clean))
    const ids=codec.encode(' '+clean).map(x=>x+4)
    if(ids.length===0)continue
    const before=stats[split].rows
    for(let offset=0;offset<ids.length;offset+=context-1) {
      const slice=ids.slice(offset,offset+context-1)
      if(stats[split].tokens+slice.length+1>cap)break
      const key=hash(slice.join(','))
      if(rowHashes.has(key))continue
      rowHashes.set(key,split)
      const row=new Int32Array(slice.length+3)
      row[0]=slice.length+1
      row[1]=0
      row.set(slice,2)
      row[row.length-1]=3
      if(!streams[split].write(Buffer.from(row.buffer)))await once(streams[split],'drain')
      stats[split].rows++
      stats[split].tokens+=slice.length+1
    }
    if(stats[split].rows>before)stats[split].documents++
  }
  for(const part of ['train','valid']){
    streams[part].end();await once(streams[part],'finish')
    if(!stats[part].rows)throw Error('Need both train and validation documents')
  }
  const header=new Int32Array([width,heads,layers,vocabulary,context,parameters,context,stats.train.rows,stats.valid.rows,1,0,891])
  new Float32Array(header.buffer)[10]=.00035
  const digest=createHash('sha256')
  const stream=createWriteStream(binary)
  const head=Buffer.from(header.buffer)
  digest.update(head);stream.write(head)
  for(const part of ['train','valid']) for await(const chunk of createReadStream(paths[part])) {
    digest.update(chunk)
    if(!stream.write(chunk))await once(stream,'drain')
  }
  stream.end();await once(stream,'finish')
  const meta={format:'buddy.nano.q1',source:base.source,vocab:base.vocab,parameters,batch:context,epochs:1,rate:.00035,seed:891,bits:6,train:stats.train.rows,valid:stats.valid.rows,tokens:stats.train.tokens,hash:digest.digest('hex'),objective:'causal-text',freshInitialization:true,documents:stats}
  writeFileSync(metaPath,JSON.stringify(meta))
  console.log(JSON.stringify(stats))
}finally{
  for(const stream of Object.values(streams))stream.destroy()
  rmSync(scratch,{recursive:true,force:true})
}
