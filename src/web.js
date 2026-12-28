import { createApp } from './app.js'
import { parse } from './language.js'

export const escapeHTML = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const esc = escapeHTML
export function html(nodes, assets = {}) {
  let h1 = false
  const render = (n, i) => {
    const key = ' data-index="' + i + '"'
    const text = esc(n.text ?? '')
    switch (n.kind) {
      case 'heading': {
        const tag = h1 ? 'h2' : 'h1'
        h1 = true
        return '<' + tag + key + '>' + text + '</' + tag + '>'
      }
      case 'button':
        return '<button type="button" data-event="' + esc(n.id) + '"' + key + '>' + text + '</button>'
      case 'section':
        return '<section' + key + '>' + n.children.map(render).join('') + '</section>'
      case 'grid':
        return (
          '<div class="buddy-grid" style="--minimum:' +
          n.width +
          'px"' +
          key +
          '>' +
          n.children.map(render).join('') +
          '</div>'
        )
      case 'image': {
        const src = Object.hasOwn(assets, n.id) ? assets[n.id] : undefined
        if (
          typeof src !== 'string' ||
          !(
            /^(https:\/\/|\.\/)[^\s\\]+$/.test(src) ||
            /^data:image\/(png|webp|jpeg);base64,[a-z0-9+/=]+$/i.test(src)
          )
        )
          throw Error('Supply a trusted image asset named ' + n.id)
        return '<img alt="' + text + '" src="' + esc(src) + '"' + key + '>'
      }
      case 'scene': {
        const label = esc(parse(n.text)[0].label)
        return '<canvas tabindex="0" aria-label="' + label + '"' + key + '>' + label + '</canvas>'
      }
      default:
        return '<p' + key + '>' + text + '</p>'
    }
  }
  return nodes.map(render).join('')
}

export function mountApp(element, source, { capabilities, assets, mountScene } = {}) {
  const app = createApp(source, { capabilities })
  let disposers = [],
    version = 0,
    dead = false
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  const cleanup = () => {
    for (const stage of disposers) stage.destroy()
    disposers = []
  }
  function draw() {
    const nodes = app.view()
    const next = html(nodes, assets)
    const active = element.contains(document.activeElement) ? document.activeElement.dataset.event : null
    const current = ++version
    cleanup()
    element.innerHTML = next
    element.append(status)
    function connect(parent, children) {
      children.forEach((n, i) => {
        const el = parent.children[i]
        if (n.children) connect(el, n.children)
        if (n.kind === 'scene') {
          if (!mountScene) {
            status.textContent = 'No 3D renderer supplied.'
            return
          }
          Promise.resolve(mountScene(el, n.text))
            .then((stage) => {
              if (current !== version || dead) stage.destroy()
              else disposers.push(stage)
            })
            .catch(() => (status.textContent = 'Unable to display this scene.'))
        }
        if (n.animation && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const { frames, duration, iterations } = n.animation
          const keys = frames.map(([offset, x, y, s, r, opacity]) => ({
            offset,
            opacity,
            transform: `translate(${x}px,${y}px) scale(${s}) rotate(${r}deg)`,
          }))
          el.animate(keys, { duration, iterations, fill: 'both', easing: 'ease-in-out' })
        }
      })
    }
    connect(element, nodes)
    if (active)
      Array.from(element.querySelectorAll('button'))
        .find((b) => b.dataset.event === active)
        ?.focus({ preventScroll: true })
  }
  async function handle(e) {
    const btn = e.target.closest('button[data-event]')
    if (!btn || !element.contains(btn)) return
    try {
      await app.dispatch(btn.dataset.event)
      if (dead) return
      draw()
      status.textContent = 'Updated'
    } catch (error) {
      status.textContent = error.message
    }
  }
  draw()
  element.addEventListener('click', handle)
  return {
    app,
    refresh: draw,
    destroy() {
      dead = true
      cleanup()
      element.removeEventListener('click', handle)
      element.replaceChildren()
    },
  }
}
