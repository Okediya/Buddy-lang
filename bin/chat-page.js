import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { compileChat } from '../src/chat.js'
import { escapeHTML } from '../src/web.js'

// A single-file, zero-network chat for any exported model. Use inert JSON
// so even a training example containing a closing script tag stays data.
export async function chatPage(model) {
  compileChat(model)
  const label = escapeHTML(String(model.config.label || 'Buddy chat').slice(0, 80))
  const data = JSON.stringify(model).replaceAll('<', '\\u003c')
  const license = await readFile(new URL('../LICENSE', import.meta.url), 'utf8')
  const bundle = await build({
    stdin: {
      resolveDir: fileURLToPath(new URL('../', import.meta.url)),
      contents: `
     import {compileChat} from './src/chat.js'
     const ask=compileChat(JSON.parse(document.querySelector('#data').textContent))
     const input=document.querySelector('input'), log=document.querySelector('#log')
     function line(kind,text){
       const p=document.createElement('p')
       p.textContent=text
       p.className=kind
       log.append(p)
     }
     document.querySelector('form').onsubmit=event=>{
       event.preventDefault()
       const q=input.value.trim()
       if(!q)return
       line('prompt',q)
       try{
         const {text,coverage,complete,confidence}=ask(q)
         line('reply',text&&complete&&coverage===1&&confidence>=.8?text:'I’m not sure. Try asking another way.')
       }catch{line('reply','Please try a shorter message.')}
       input.value=''
       input.focus()
       log.scrollTop=log.scrollHeight
     }
   `,
    },
    format: 'iife',
    bundle: true,
    write: false,
    minify: true,
  })
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; form-action 'none'; base-uri 'none'">
<title>${label} · Buddy Lang</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:20px;max-width:720px;height:100vh;height:100dvh;display:flex;flex-direction:column;font:16px/1.55 system-ui;color:#232138;background:linear-gradient(white,#eff1ff)}
h1{letter-spacing:-.05em;line-height:1.15;margin:16px 0 6px;overflow-wrap:anywhere}small{color:#56576b}#log{overflow:auto;flex:1;margin:22px 0}
p{width:fit-content;max-width:92%;overflow-wrap:anywhere;padding:12px 18px;border-radius:22px;background:white;box-shadow:0 2px 12px #25225409}
.prompt{margin-left:auto;background:#e1e5ff}form{display:flex;background:white;border-radius:24px;box-shadow:0 5px 25px #25225410;padding:7px}
input,button{padding:12px 16px;border:0;border-radius:20px;font:inherit}input{min-width:0;flex:1}button{background:#242237;color:white;cursor:pointer}
</style></head><body><h1>${label}</h1><small>Offline chat · Built with Buddy Lang · Reload to clear</small>
<div id="log" role="log"></div><form><input aria-label="Message" maxlength="320" autocomplete="off" placeholder="Write a message…"><button>Send</button></form>
<script type="application/json" id="data">${data}</script><script>${bundle.outputFiles[0].text}</script>
<template>${escapeHTML(license)}</template></body></html>`
}
