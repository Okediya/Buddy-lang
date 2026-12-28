import { lines } from '../src/syntax.js'

// The controls edit ordinary Buddy source so the downloaded file matches the preview.
const finishes = [
  ['Juniper', '#176458'],
  ['Ember', '#dc5828'],
  ['Dune', '#c4ad8b'],
  ['Midnight', '#304366'],
  ['Graphite', '#252729'],
]

// The lexer skips comments and treats quoted labels as one token. Locations
// stay valid across swatch changes because all paint values are seven characters.
function paintLocations(source, nodes) {
  const locations = []
  let index = 0
  lines(source, ({ take, peek, here }) => {
    const node = nodes[index++]
    if (node.group !== 'paint' || !node.color) return
    while (peek() !== undefined) {
      if (take() === 'color') {
        locations.push(here())
        break
      }
    }
  })
  return locations
}

export function mountRove(stage, source, editor, notify, onEdit) {
  const locations = paintLocations(source, stage.nodes)
  if (!locations.length) return
  const panel = document.getElementById('rove-tools').content.firstElementChild.cloneNode(true)
  const colors = panel.querySelector('.rove-colors')
  const views = panel.querySelectorAll('[data-angle]')
  const { camera, controls, canvas } = stage
  canvas.setAttribute('aria-label', 'ROVE 01 off-roader. Drag to rotate or choose a view.')
  controls.maxPolarAngle = 1.55
  function selectView(active) {
    for (const b of views) b.setAttribute('aria-pressed', String(b === active))
  }
  controls.addEventListener('start', () => selectView(null))
  for (const button of views)
    button.onclick = () => {
      const angle = Number(button.dataset.angle)
      const pitch = angle === 90 ? 6 : 13
      camera.position
        .setFromSphericalCoords(stage.distance, ((90 - pitch) * Math.PI) / 180, (angle * Math.PI) / 180)
        .add(controls.target)
      controls.update()
      selectView(button)
    }
  if (stage.world.angle !== 49 || stage.world.pitch !== 13) selectView(null)

  function selectPaint() {
    const panels = stage.nodes.filter((n) => n.group === 'paint' && n.color)
    let label = 'Custom'
    for (const b of colors.querySelectorAll('button')) {
      const active = panels.every((n) => n.color?.toLowerCase() === b.dataset.paint)
      b.setAttribute('aria-pressed', String(active))
      if (active) label = b.title
    }
    colors.querySelector('span').textContent = label
  }
  for (const [title, color] of finishes) {
    const button = document.createElement('button')
    button.title = title
    button.setAttribute('aria-label', title)
    button.dataset.paint = color
    button.style.setProperty('--paint-color', color)
    button.onclick = () => {
      if (editor.value !== source) return notify('Run your edits before changing the paint.')
      // Preserve comments, custom trim, formatting and the current camera.
      const rows = source.split('\n')
      for (const { line, column } of locations) {
        const row = rows[line - 1]
        const start = column - 1
        rows[line - 1] = row.slice(0, start) + color + row.slice(start + color.length)
      }
      const next = rows.join('\n')
      if (next === source) return
      stage.load(next, false)
      const { scrollTop, scrollLeft, selectionStart, selectionEnd } = editor
      source = editor.value = next
      editor.setSelectionRange(selectionStart, selectionEnd)
      editor.scrollTop = scrollTop
      editor.scrollLeft = scrollLeft
      onEdit()
      selectPaint()
    }
    colors.append(button)
  }
  selectPaint()
  canvas.after(panel)
}
