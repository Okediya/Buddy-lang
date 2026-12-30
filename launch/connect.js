const $ = (id) => document.getElementById(id)
const profiles = {
  openai: ['https://api.openai.com/v1/chat/completions', 'gpt-4.1-mini'],
  openrouter: ['https://openrouter.ai/api/v1/chat/completions', 'openai/gpt-4.1-mini'],
  groq: ['https://api.groq.com/openai/v1/chat/completions', 'llama-3.3-70b-versatile'],
  custom: ['', ''],
}
const grammar = {
  voice:
    'Write synthetic English speech. Start with voice "Title" speaker bella room 0.1. Then say "Your words." speaker jasper rate 1 pitch 0 volume 1 pan 0 or pause 0.3 or sound rain duration 5 volume 0.2 at 0. Use one command per line. Options are optional. Speakers are bella, jasper, luna, bruno, rosie, hugo, kiki, leo. Sounds are rain, thunder, ocean, wind, heartbeat, footsteps, bird, cat, engine. Use seconds, pitch -12 to 12, volume and room 0 to 1, rate 0.65 to 1.5, pan -1 to 1. Explicit at schedules an overlay. Maximum 160 characters per say and 60 seconds total.',
  painting:
    'First line painting "Title" size 800 600 ground #231b3f grain 4 seed 27. Then layer "Sky" strength 1 and dab 400 260 radii 700 280 turn 10 tint 100 40 -10, each on its own line. Repeat layers and dabs. Each dab is a soft ellipse centered at X Y pixels from the upper left. Radii are positive, turn is clockwise degrees. Signed additive RGB tint channels range from -255 to 255. Layer strength is 0 to 2. No extra commands.',
  world:
    'First line world "Title" grid off angle 26 pitch 24. Follow with one object per line. Objects: text, box, sphere, ring, cylinder, panel, table, chart, button, island, tree, fox, coin, cloud, spark, rock, flower, mushroom, bush, joint, shell, strands, liquid, lathe, loft, tube. Use liquid "Water" radius 1.4 height 0.9 slosh 0.22 ripple 0.12 damping 0.4 to simulate a round volume of water. Name in double quotes (mandatory for text/button/joint). Use world medium water current 1 0 0 gravity 3 impulse 4 orbit 15. Declare joint "Root" motion float before its children. Example child is shell parent "Root" profile "0,1|0.7,0.8|1,0" finish membrane opacity 0.6 pulse 0.2 rate 0.5. Another child is strands parent "Root" count 12 length 3 thickness 0.02 flutter 1. Optional clauses: at X Y Z, turn X Y Z, size 0.1 to 5, color #rrggbb, motion float|spin|bounce|sway|pulse, action collect|player|count. Y is up. No braces. Example: fox "Pip" at 1 0 0 size 0.8',
  app: 'First line app "Title" description "Short summary". One statement per line. heading "Text", text "Body", button "Label", eventName. state count: number = 0. Use on eventName then set count = count + 1 then end on separate lines. text str(count). Blocks grid 200 and section each close with end. No external assets or calls.',
  model:
    'First line model "Title" inputs 2 classes 2 seed 17 (or outputs 1 for regression). Hidden layer lines dense 8 tanh. Then train epochs 300 rate 0.03. Labeled row syntax sample 0 1 -> 1, held-out test 1 0 -> 1 and predict 1 1. Match dimensions. Include actual samples.',
  network:
    'First line network "Vision" shape 1 8 8. Body one op per line: conv2d 8 3, relu, pool2d 2, flatten, linear 10. Or use network "Bytes" tokens 64 followed by embedding 256 32, transformer 4 2, linear 256. No data or training lines.',
}
function network(data, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker('./link.js', { type: 'module' })
    const stop = () => {
      worker.terminate()
      signal?.removeEventListener('abort', abort)
    }
    const abort = () => {
      stop()
      reject(Error('Request cancelled.'))
    }
    signal?.addEventListener('abort', abort)
    worker.onerror = () => {
      stop()
      reject(Error('Browser blocked the connection worker.'))
    }
    worker.onmessage = ({ data }) => {
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data)
    }
    worker.postMessage(data)
  })
}
export function connect({ check, mode, apply, copy, notify }) {
  const modal = $('assistant'),
    status = $('ai-status')
  let draft = '',
    link = '',
    revision = 0,
    timer,
    controller,
    tab = 'api'
  const config = {
    mcpServers: {
      buddy: {
        command: 'npx',
        args: ['--yes', '--package', PACKAGE_SPEC, 'buddy', 'mcp', '--playground'],
      },
    },
  }
  $('config').textContent = JSON.stringify(config, null, 2)
  $('copy-config').onclick = () => copy($('config').textContent, 'Configuration copied')
  function choose(next) {
    tab = next
    for (const b of modal.querySelectorAll('[data-ai]'))
      b.setAttribute('aria-pressed', String(b.dataset.ai === next))
    $('api').hidden = next !== 'api'
    $('agent').hidden = next !== 'agent'
    status.textContent = next === 'agent' && link ? 'Paired. Waiting for your agent.' : ''
  }
  function open(next) {
    choose(next)
    if (!modal.open) modal.showModal()
  }
  for (const b of modal.querySelectorAll('[data-ai]')) b.onclick = () => choose(b.dataset.ai)
  for (const b of document.querySelectorAll('.connect')) b.onclick = () => open(link ? 'agent' : tab)
  function prepare(text) {
    const result = check(text)
    draft = text
    $('proposal').textContent = text
    $('draft').hidden = false
    $('diagnostic').textContent = result.ok
      ? 'Valid ' +
        result.kind +
        ' program. Applying replaces the current editor text. Review it before running.'
      : result.diagnostics
          .slice(0, 3)
          .map((d) => 'Line ' + d.line + ' · ' + d.message)
          .join(' · ')
    $('apply').textContent = result.ok ? 'Apply to editor' : 'Edit and repair'
    $('draft').scrollIntoView({ block: 'nearest' })
  }
  const discard = () => {
    draft = ''
    $('draft').hidden = true
    $('proposal').textContent = ''
  }
  $('discard').onclick = discard
  $('apply').onclick = () => {
    const text = draft
    discard()
    modal.close()
    apply(text)
  }
  const endpoint = () => $('endpoint').value.trim()
  function destination() {
    let host
    try {
      const url = new URL(endpoint())
      if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash)
        host = url.host
    } catch {}
    $('destination').textContent = host
      ? 'Sends your key, prompt, Buddy syntax guide' +
        ($('include').checked ? ' and current code' : '') +
        ' directly to ' +
        host +
        '. Use a restricted key. Credentials stay in memory until cleared or you leave.'
      : 'Enter the full HTTPS URL of a trusted provider that supports browser requests.'
    $('ask').disabled = !host || !!controller
  }
  function forget() {
    controller?.abort()
    $('key').value = ''
  }
  $('forget').onclick = () => {
    forget()
    status.textContent = 'Key cleared.'
  }
  $('provider').onchange = () => {
    forget()
    const value = $('provider').value
    const [endpoint, model] = profiles[value]
    $('endpoint').value = endpoint
    $('model').value = model
    $('custom').hidden = value !== 'custom'
    $('key').required = value !== 'custom'
    destination()
  }
  $('endpoint').oninput = () => {
    forget()
    destination()
  }
  $('include').onchange = destination
  $('provider').onchange()
  $('api').onsubmit = async (event) => {
    event.preventDefault()
    if (controller) return
    if (draft) {
      status.textContent = 'Apply or discard the current draft first.'
      return
    }
    controller = new AbortController()
    destination()
    discard()
    status.textContent = 'Waiting for your provider…'
    try {
      const { code } = await network(
        {
          kind: 'provider',
          endpoint: endpoint(),
          key: $('key').value.trim(),
          model: $('model').value.trim(),
          messages: [
            {
              role: 'system',
              content:
                'Write a single Buddy Lang program. Only return plain Buddy code. No Markdown or explanations. ' +
                grammar[mode()],
            },
            {
              role: 'user',
              content:
                $('prompt').value +
                ($('include').checked ? '\nCurrent Buddy source:\n' + $('code').value : ''),
            },
          ],
        },
        controller.signal,
      )
      status.textContent = 'Draft received. Nothing has run.'
      prepare(code)
    } catch (e) {
      status.textContent = e.message
    } finally {
      controller = null
      destination()
    }
  }
  modal.addEventListener('close', () => controller?.abort())
  function paired(active) {
    $('pair-field').hidden = $('pair').hidden = active
    $('send-agent').hidden = $('disconnect').hidden = !active
    for (const btn of document.querySelectorAll('.connect span'))
      btn.textContent = active ? 'Agent paired' : btn.closest('header') ? 'Connect AI' : 'Ask AI'
  }
  function end() {
    clearTimeout(timer)
    link = ''
    revision = 0
    paired(false)
    $('pair-link').value = ''
  }
  async function poll(session) {
    try {
      const data = await network({ link: session, method: 'GET' })
      if (session !== link) return
      if (
        !controller &&
        !draft &&
        (!modal.open || tab === 'agent') &&
        data.revision > revision &&
        typeof data.proposal === 'string' &&
        data.proposal.length <= 65536
      ) {
        revision = data.revision
        if (!modal.open) open('agent')
        status.textContent = 'New agent proposal. Nothing has run.'
        prepare(data.proposal)
      }
      timer = setTimeout(() => poll(session), document.hidden ? 8000 : 2300)
    } catch (e) {
      if (session === link) {
        end()
        status.textContent = e.message
        notify('Agent disconnected')
      }
    }
  }
  $('pair').onclick = async () => {
    const raw = $('pair-link').value.trim()
    const token = raw.match(
      /^(?:https:\/\/getbuddyai\.app\/buddy-lang\/#pair=)?([1-9]\d{0,4}\.[0-9a-f]{64})$/,
    )
    if (!token) {
      status.textContent = 'Paste the private link returned by buddy_connect.'
      return
    }
    $('pair').disabled = true
    try {
      await network({ link: token[1], method: 'GET' })
      link = token[1]
      $('pair-link').value = ''
      paired(true)
      status.textContent = 'Agent paired. No source has been shared.'
      poll(link)
    } catch (e) {
      status.textContent = e.message
    } finally {
      $('pair').disabled = false
    }
  }
  $('send-agent').onclick = async () => {
    try {
      await network({ link, method: 'POST', source: $('code').value })
      status.textContent = 'Shared this snapshot. Ask your agent to call buddy_read.'
    } catch (e) {
      status.textContent = e.message
    }
  }
  $('disconnect').onclick = async () => {
    const old = link
    end()
    discard()
    try {
      await network({ link: old, method: 'DELETE' })
      status.textContent = 'Session revoked.'
    } catch {
      status.textContent = 'Disconnected. Stop the local MCP server to revoke the session.'
    }
  }
  window.addEventListener('pagehide', () => {
    forget()
    end()
  })
  if (location.hash.startsWith('#pair=')) {
    const raw = location.href
    history.replaceState(null, '', location.pathname + '#playground')
    $('pair-link').value = raw
    open('agent')
  }
}
