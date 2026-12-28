import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--disable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  const img = (path, mime) =>
    readFile(path).then((b) => 'data:' + mime + ';base64,' + b.toString('base64'))
  await page.setContent(`<style>
 @font-face{font-family:Inter;src:url("${await img('site-dist/inter.woff2', 'font/woff2')}");font-weight:100 900}
 body{font:500 26px Inter;color:#18182b;margin:0;letter-spacing:-1px;background:radial-gradient(ellipse 650px 540px at 84% 52%,#d6c6ff,transparent),#faf9ff}
 main{position:absolute;left:74px;top:81px}
 .brand{display:flex;gap:12px;font-weight:750;align-items:center;font-size:33px;letter-spacing:-1.6px}
 h1{margin:73px 0 64px -4px;letter-spacing:-.065em;font-weight:760;font-size:83px;line-height:1.06}
 b{font-weight:inherit;color:#6843ee}
 .island{position:absolute;right:14px;top:70px;width:570px;filter:drop-shadow(0 22px 18px #5833ad24)}
 small{font-size:23px;font-weight:560;color:#635985}
 </style><img class="island" src="${await img('site-dist/grove.webp', 'image/webp')}"><main>
 <div class="brand"><img width=48 src="${await img('mark.svg', 'image/svg+xml')}">Buddy Lang</div>
 <h1>Build worlds.<br><b>Train models.</b></h1>
 <small>getbuddyai.app/buddy-lang</small></main>`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'launch/assets/social.png' })
} finally {
  await browser.close()
}
