import { createElement, Play, Pause, Download, AudioLines } from 'lucide'
import { parseVoice } from '../src/voice.js'

function duration(s) {
  return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
}

// Display actual peaks from both channels. The range input above the
// waveform handles keyboard and touch seeking.
function drawWave(canvas, bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const frames = (bytes.length - 44) / 4,
    ctx = canvas.getContext('2d')
  const count = 128
  canvas.width = count * 8
  canvas.height = 180
  const peaks = []
  let max = 1
  for (let i = 0; i < count; i++) {
    let peak = 0
    for (let j = Math.floor((i * frames) / count); j < Math.floor(((i + 1) * frames) / count); j++)
      peak = Math.max(
        peak,
        Math.abs(data.getInt16(44 + j * 4, true)),
        Math.abs(data.getInt16(46 + j * 4, true)),
      )
    peaks.push(peak)
    max = Math.max(max, peak)
  }
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0)
  gradient.addColorStop(0, '#70e6ef')
  gradient.addColorStop(0.54, '#b4a2ff')
  gradient.addColorStop(1, '#ffb1de')
  ctx.strokeStyle = gradient
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  peaks.forEach((peak, i) => {
    const d = Math.max(0.6, 83 * (peak / max) ** 0.67)
    ctx.moveTo(8 * i + 4, 90 - d)
    ctx.lineTo(8 * i + 4, 90 + d)
  })
  ctx.stroke()
}
export function voicePlayer(output, source, name, demo = false) {
  const [header, ...lines] = parseVoice(source)
  const speakers = new Set(
    lines.filter((n) => n.kind === 'say').map((n) => n.speaker ?? header.speaker ?? 'bella'),
  )
  const title = speakers.size ? 'AI speech' : 'Synthesized sound'
  const panel = document.createElement('section')
  panel.className = 'voice-panel'
  panel.innerHTML = `
    <div class="voice-top"><span></span><a href="https://github.com/Okediya/Buddy-lang/blob/main/VOICE.md" target="_blank" rel="noopener">Voice guide ↗</a></div>
    <h3></h3><p class="voice-cast"></p>
    <div class="voice-wave"><canvas aria-hidden="true"></canvas><input aria-label="Seek audio" type="range" min="0" max="1000" value="0" disabled></div>
    <div class="voice-controls"><button class="voice-play" disabled aria-label="Play audio"></button><output>0:00</output><span></span><a hidden class="voice-save">Save WAV</a><button class="voice-stop">Cancel</button></div>
    <p role="status" class="voice-status"></p>`
  const find = (q) => panel.querySelector(q)
  find('.voice-top span').append(createElement(AudioLines), title)
  find('h3').textContent = header.label
  find('.voice-cast').textContent = [...speakers]
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .concat('24 kHz stereo')
    .join('  ·  ')
  const play = find('.voice-play'),
    save = find('.voice-save'),
    stop = find('.voice-stop')
  const status = find('.voice-status'),
    seek = find('input'),
    clock = find('output')
  play.append(createElement(Play))
  save.prepend(createElement(Download))
  output.append(panel)
  const audio = new Audio()
  const controller = new AbortController()
  let worker,
    url,
    timeout,
    finished = false
  function finish() {
    clearTimeout(timeout)
    worker?.terminate()
    controller.abort()
    stop.hidden = true
    finished = true
  }
  function fail(text) {
    if (finished) return
    finish()
    status.textContent = text
  }
  function loaded(bytes) {
    if (finished) return
    if (bytes.length <= 44 || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0) !== 0x52494646)
      return fail('Audio unavailable. Select Run to render again.')
    finish()
    url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
    audio.src = url
    save.href = url
    save.download = name + '.wav'
    save.hidden = false
    const seconds = (bytes.length - 44) / 96000
    drawWave(find('canvas'), bytes)
    play.disabled = seek.disabled = false
    function update() {
      const position = Math.min(seconds, audio.currentTime)
      seek.value = (1000 * position) / seconds
      seek.setAttribute('aria-valuetext', duration(position) + ' of ' + duration(seconds))
      find('.voice-wave').style.setProperty('--time', (position / seconds) * 100 + '%')
      clock.textContent = duration(position) + ' / ' + duration(seconds)
    }
    audio.ontimeupdate = update
    seek.oninput = () => {
      audio.currentTime = (seconds * Number(seek.value)) / 1000
      update()
    }
    audio.onplay = audio.onpause = () => {
      play.replaceChildren(createElement(audio.paused ? Play : Pause))
      play.setAttribute('aria-label', audio.paused ? 'Play audio' : 'Pause audio')
    }
    play.onclick = () =>
      audio.paused
        ? audio.play().catch(() => {
            status.textContent = 'Try Save WAV to listen in your audio player.'
          })
        : audio.pause()
    update()
    status.textContent = demo
      ? 'Sample from storm.buddy. Edit and press Run. First render downloads about 38 MB.'
      : 'Rendered on this device. Press play to listen.'
  }
  stop.onclick = () => fail('Stopped. Press Run to try again.')
  timeout = setTimeout(() => fail('Rendering timed out. Try fewer lines.'), 180000)
  if (demo) {
    status.textContent = 'Opening sample…'
    fetch('./lights-out.wav', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error()
        loaded(new Uint8Array(await response.arrayBuffer()))
      })
      .catch(() => fail('Sample unavailable. Select Run to render on this device.'))
  } else {
    status.textContent = 'Preparing audio…'
    try {
      worker = new Worker('./voice-worker.js?v=1', { type: 'module' })
      worker.onerror = () =>
        fail('This browser could not start the audio worker. Try a recent Chrome or Safari.')
      worker.onmessage = ({ data }) => {
        if (finished) return
        if (data.error) return fail(data.error)
        if (data.bytes) return loaded(data.bytes)
        const p = data.progress
        status.textContent =
          'Rendering ' +
          p.name +
          ' · ' +
          (p.index + 1) +
          ' of ' +
          p.total +
          (speakers.size ? ' · First run downloads about 38 MB.' : '')
      }
      worker.postMessage(source)
    } catch {
      fail('This browser could not start the audio worker.')
    }
  }
  return () => {
    finish()
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    if (url) URL.revokeObjectURL(url)
  }
}
