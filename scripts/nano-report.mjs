// Build a single offline comparison from the frozen JSON transcripts.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (name) =>
  JSON.parse(readFileSync(new URL('../examples/nano/' + name + '.json', import.meta.url), 'utf8'))
const first = read('evaluation'),
  extra = read('first-extra'),
  second = read('everyday-evaluation')
assert.equal(first.digest, extra.digest)
const escape = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const groups = new Set(),
  examples = []
const counts = (tests) => tests.results.filter((r) => r.ok).length + ' / ' + tests.results.length
function comparison(label, a, b, scored = true) {
  assert.equal(a.length, b.length)
  for (const [i, left] of a.entries()) {
    const right = b[i]
    assert.equal(left.group, right.group)
    groups.add(left.group)
    const change = !scored
      ? 'Unscored'
      : left.ok === right.ok
        ? left.ok
          ? 'Both passed'
          : 'Both missed'
        : right.ok
          ? 'New pass'
          : 'New miss'
    let content = ''
    for (let j = 0; j < Math.max(left.history.length, right.history.length); j++) {
      const x = left.history[j],
        y = right.history[j]
      if (x && y) assert.equal(x[0], y[0])
      content +=
        `<h3>` +
        escape((x ?? y)[0]) +
        `</h3>
        <div class="pair"><p><small>Original Nano</small>` +
        escape(x?.[1] || 'No reply') +
        `</p>
        <p><small>Second run</small>` +
        escape(y?.[1] || 'No reply') +
        `</p></div>`
    }
    examples.push(
      `<article data-group="` +
        escape(left.group) +
        `" data-change="` +
        change +
        `">
      <header><span>` +
        label +
        ` · ` +
        escape(left.group) +
        `</span><b>` +
        change +
        `</b></header>` +
        content +
        `</article>`,
    )
  }
}
const unscored = (model) => model.exploratory.map((history) => ({ group: 'stress tests', history }))
comparison('Exploratory', unscored(first), unscored(second), false)
comparison('Extended', extra.results, second.extra.results)
comparison('Original', first.results, second.results)
const summary = (label, a, b) =>
  `<div><span>` + label + `</span><strong>` + counts(a) + ` → <em>` + counts(b) + `</em></strong></div>`
const options = [...groups].map((name) => '<option>' + escape(name) + '</option>').join('')
console.log(
  `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'">
<title>Model A Nano · Conversation tests</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;max-width:980px;padding:42px 24px 72px;background:#f6f6fd;color:#1b1b35;font:16px/1.55 system-ui,sans-serif}
h1,h3{letter-spacing:-.04em;line-height:1.18;margin:.45em 0}h1{font-size:clamp(2.4rem,6vw,4rem)}h3{margin:21px 0 13px;font-size:1.25rem}
p{margin:0;overflow-wrap:anywhere}body>p{max-width:760px;color:#525469}
small,span,b,label,output{font-size:.82rem;font-weight:600;color:#60617c}
small{display:block;margin:0 0 8px}body>small{letter-spacing:.12em;text-transform:uppercase}
section,.pair{display:grid;grid-template-columns:1fr 1fr;gap:14px}
section{margin:28px 0 18px}article,section div{background:white;border:1px solid #e2e0ef;border-radius:20px;padding:22px}
strong{display:block;font-size:clamp(1.35rem,3vw,2.25rem);font-weight:600;letter-spacing:-.04em}
em,body>small,.pair p+p small{color:#5843c4;font-style:normal}
details{margin-bottom:26px;color:#555673;font-size:.92rem}summary{cursor:pointer}details p{padding-top:8px}
header,nav{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap}
nav{position:sticky;top:0;padding:14px 0;background:#f6f6fdf5;justify-content:start}
output{margin-left:auto}select{display:block;margin-top:3px;padding:7px;border:1px solid #d8d7e9;color:#242447;border-radius:9px;background:white;font:inherit}
article{margin-bottom:16px}header{padding-bottom:12px;border-bottom:1px solid #e6e6f1}
[data-change="New pass"] b{color:#067452}[data-change="New miss"] b,[data-change="Both missed"] b{color:#b23d38}
.pair p{padding:14px 16px;background:#f8f9fb;border-radius:12px;white-space:pre-wrap}.pair p+p{background:#f4f1ff}
@media(max-width:620px){body{padding:25px 14px}.pair{grid-template-columns:1fr;gap:8px}section{gap:7px;grid-template-columns:1fr}section div{padding:10px 16px}article{padding:14px}select{max-width:41vw}output{margin:0}h3{font-size:1.12rem}}
</style></head>
<body>
<small>Buddy Lang / Model A Nano</small>
<h1>What did Nano learn?</h1>
<p>Same 10 million parameters. The first run used 3,090 training conversations. The second used 6,248. Compare the replies side by side, including the mistakes.</p>
<section>` +
    summary('Original checks', first, second) +
    summary('Harder checks', extra, second.extra) +
    `</section>
<details><summary>How to read the scores</summary>
<p>Both runs used four-bit weights and the most likely next token. Each conversation started fresh. Every follow-up used the model’s own earlier answers. The first 40 checks score only the last answer. The 50 harder checks require every turn to finish, keep the earlier context and include the expected words. The five exploratory cases have no score.</p>
<p>These are targeted checks on a small English dataset. Both models saw related examples. The new run covers more of these topics, and its tokenizer and training schedule changed too. A keyword match can still be wrong, and a valid answer can miss the expected wording. Read the full replies before drawing conclusions.</p></details>
<nav><label>Topic<select id="group"><option value="">All topics</option>` +
    options +
    `</select></label>
<label>Outcome<select id="change"><option value="">All outcomes</option><option>New pass</option><option>New miss</option><option>Both missed</option><option>Both passed</option><option>Unscored</option></select></label>
<output id="count"></output></nav>
<main>` +
    examples.join('\n') +
    `</main>
<script>
const group = document.getElementById('group'), change = document.getElementById('change')
function filter() {
  let n=0
  for(const row of document.querySelectorAll('article')){
    row.hidden=Boolean((group.value && row.dataset.group!==group.value)||(change.value && row.dataset.change!==change.value))
    if(!row.hidden)n++
  }
  document.getElementById('count').textContent=n+' of '+document.querySelectorAll('article').length
}
group.onchange=change.onchange=()=>{filter();document.querySelector('nav').scrollIntoView()}
filter()
</script></body></html>`,
)
