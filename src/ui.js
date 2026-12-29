import {
  createElement,
  MousePointer2,
  CodeXml,
  PenTool,
  Play,
  Square,
  Download,
  ChevronDown,
  BookOpen,
  Undo2,
  Redo2,
  Hand,
  Type,
  Box,
  Table2,
  ChartColumn,
  Plus,
  Minus,
  Maximize,
  Minimize,
  Scan,
  Gamepad2,
  BrainCircuit,
  LayoutDashboard,
  Clapperboard,
  SlidersHorizontal,
  Layers,
  Globe,
  Sun,
  Camera,
  RotateCcw,
  X,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  Circle,
  Cylinder,
  Droplets,
  PanelTop,
  RectangleHorizontal,
  CircleDot,
  Image,
  FileCode2,
  FileUp,
  Check,
  Film,
  FolderOpen,
  Trees,
  Cloud,
  Sparkles,
  Flower2,
  Mountain,
  PawPrint,
  Coins,
  Shapes,
  Component,
  Grid2x2,
  Orbit,
  Focus,
  Move3d,
  FilePlus2,
  Pencil,
  Ellipsis,
  CircleHelp,
} from 'lucide'
import { kinds, props, motions, actions, enums, boundsFor, integers } from './language.js'
const icons = {
  select: MousePointer2,
  code: CodeXml,
  design: PenTool,
  play: Play,
  stop: Square,
  export: Download,
  chevron: ChevronDown,
  docs: BookOpen,
  undo: Undo2,
  redo: Redo2,
  hand: Hand,
  text: Type,
  box: Box,
  table: Table2,
  chart: ChartColumn,
  plus: Plus,
  minus: Minus,
  expand: Maximize,
  shrink: Minimize,
  reset: Scan,
  game: Gamepad2,
  lab: BrainCircuit,
  app: LayoutDashboard,
  motion: Clapperboard,
  properties: SlidersHorizontal,
  layers: Layers,
  world: Globe,
  lighting: Sun,
  camera: Camera,
  restore: RotateCcw,
  close: X,
  copy: Copy,
  delete: Trash2,
  eye: Eye,
  hidden: EyeOff,
  sphere: Circle,
  sculpt: Box,
  shell: Orbit,
  liquid: Droplets,
  loft: Orbit,
  tube: Orbit,
  lathe: Orbit,
  joint: Move3d,
  strands: Trees,
  cylinder: Cylinder,
  panel: PanelTop,
  button: RectangleHorizontal,
  ring: CircleDot,
  png: Image,
  source: FileCode2,
  import: FileUp,
  ok: Check,
  webm: Film,
  folder: FolderOpen,
  tree: Trees,
  cloud: Cloud,
  spark: Sparkles,
  flower: Flower2,
  island: Mountain,
  fox: PawPrint,
  coin: Coins,
  shapes: Shapes,
  component: Component,
  ortho: Grid2x2,
  orbit: Orbit,
  focus: Focus,
  transform: Move3d,
  blank: FilePlus2,
  rename: Pencil,
  more: Ellipsis,
  help: CircleHelp,
}
export const $ = (s) => document.querySelector(s)
export const icon = (k) => createElement(icons[k] || Box).outerHTML
export const esc = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export const cap = (s) => s[0].toUpperCase() + s.slice(1)
export const sep = '<div class="sep"></div>'
export function btn(cmd, name, title = '', cls = '', glyph = cmd) {
  return (
    '<button type="button" data-do="' +
    cmd +
    '" class="' +
    cls +
    '" aria-label="' +
    esc(name) +
    '" ' +
    (title ? 'title="' + esc(title) + '"' : '') +
    '>' +
    icon(glyph) +
    (title ? '<span class="clip">' + esc(title) + '</span>' : '') +
    '</button>'
  )
}
const row = (title, body) => '<label class="row"><span>' + title + '</span>' + body + '</label>'
const field = (p, body) => '<label class="column">' + p + '<div class="field">' + body + '</div></label>'
const check = (p, name, n) =>
  row(
    name,
    '<input type="checkbox" class="switch" data-prop="' + p + '" ' + (n[p] ? 'checked' : '') + '>',
  )
const range = (p, name, n, lo, hi, step = 1, suffix = '') =>
  '<label class="row range"><span>' +
  name +
  '</span><output class="num">' +
  n[p] +
  suffix +
  '</output><input type="range" data-prop="' +
  p +
  '" data-suffix="' +
  suffix +
  '" min="' +
  lo +
  '" max="' +
  hi +
  '" step="' +
  step +
  '" value="' +
  n[p] +
  '" style="--pos:' +
  (100 * (n[p] - lo)) / (hi - lo) +
  '%"></label>'
const color = (p, name, n) =>
  row(
    name,
    '<span class="field color"><i class="swatch" style="background:' +
      n[p] +
      '"></i><span>' +
      n[p].toUpperCase() +
      '</span>' +
      icon('chevron') +
      '<input type="color" value="' +
      n[p] +
      '" data-prop="' +
      p +
      '"></span>',
  )
const titles = {
  studio: 'Soft studio',
  sunset: 'Golden hour',
  cool: 'Cool daylight',
  ortho: 'Orthographic',
  round: 'Fredoka',
  sans: 'Inter',
}
function dropdown(p, name, n, list, glyph) {
  const v = n[p]
  return (
    '<div class="field select">' +
    (p === 'sun' ? '<i class="orb ' + v + '"></i>' : icon(glyph)) +
    (titles[v] || cap(v)) +
    icon('chevron') +
    '<select data-prop="' +
    p +
    '" aria-label="' +
    name +
    '">' +
    list
      .map(
        (op) =>
          '<option value="' +
          op +
          '" ' +
          (op === v ? 'selected' : '') +
          '>' +
          (titles[op] || cap(op)) +
          '</option>',
      )
      .join('') +
    '</select></div>'
  )
}
const vector = (p, n) =>
  '<div class="vectors">' +
  n[p]
    .map(
      (v, i) =>
        '<label class="field"><b style="color:' +
        ['#db4a66', '#25a46d', '#417aec'][i] +
        '">' +
        'XYZ'[i] +
        '</b><input aria-label="' +
        (p === 'at'
          ? 'Position '
          : p === 'current'
            ? 'Current '
            : p === 'step'
              ? 'Step '
              : 'Rotation ') +
        'XYZ'[i] +
        '" data-prop="' +
        p +
        '" type="number" step="' +
        (p === 'turn' ? 1 : 0.1) +
        '" data-axis="' +
        i +
        '" value="' +
        v +
        '"></label>',
    )
    .join('') +
  '</div>'
const section = (glyph, name, content, extra = '') =>
  '<section><h3>' +
  icon(glyph) +
  '<span class="clip">' +
  esc(name) +
  '</span>' +
  extra +
  '</h3>' +
  content +
  '</section>'
export function properties(node) {
  const n = props(node)
  if (n.kind === 'world')
    return (
      section(
        'world',
        'Environment',
        color('background', 'Background', n) +
          check('grid', 'Show grid', n) +
          dropdown('medium', 'Medium', n, enums.medium, 'world') +
          range('particles', 'Particles', n, 0, 1, 0.01) +
          'Current' +
          vector('current', n) +
          range('gravity', 'Gravity', n, -40, 40, 0.01) +
          range('impulse', 'Touch force', n, 0, 15, 0.1),
      ) +
      section(
        'lighting',
        'Lighting',
        dropdown('sun', 'Lighting preset', n, ['studio', 'sunset', 'cool']) +
          range('light', 'Intensity', n, 0, 3, 0.1) +
          check('shadows', 'Shadows', n),
      ) +
      section(
        'camera',
        'Camera',
        dropdown(
          'view',
          'Projection',
          n,
          ['perspective', 'ortho'],
          n.view === 'ortho' ? 'ortho' : 'box',
        ) +
          (n.view === 'ortho'
            ? range('frame', 'Frame height', n, 2, 60, 0.1)
            : range('fov', 'Field of view', n, 10, 90, 1, '°')) +
          range('orbit', 'Orbit °/s', n, -360, 360) +
          btn('reset', 'Reset camera', 'Reset camera', 'outline full', 'restore'),
      )
    )
  const text = (p, name) =>
    field(
      name,
      '<input type="text" data-prop="' +
        p +
        '" maxlength="' +
        (p === 'points' ? 12288 : ['label', 'parent'].includes(p) ? 80 : 320) +
        '" value="' +
        esc(n[p] || '') +
        '">',
    )
  let content = text('label', ['text', 'button'].includes(n.kind) ? 'Text' : 'Name')
  if (n.font) content += dropdown('font', 'Typeface', n, ['round', 'sans'], 'text')
  if (n.rows) content += text('rows', 'Rows (|) and columns (,)')
  if (n.values) content += text('values', 'Values separated by commas')
  if (n.color) content += color('color', 'Color', n)
  content += text('parent', 'Parent joint')
  if (n.points)
    content +=
      text('points', 'Control points') +
      check('smooth', 'Smooth curves', n) +
      check('mirror', 'Mirror across X', n) +
      check('radial', 'Radial copies', n) +
      'Copy offset' +
      vector('step', n)
  if (n.profile) content += text('profile', 'Profile (height,radius | …)')
  if (n.finish) content += dropdown('finish', 'Finish', n, enums.finish, 'lighting')
  if (n.kind === 'liquid' && n.finish === 'glass')
    content += range('ior', 'Refraction index', n, 1, 3, 0.001)
  for (const p of [
    'slosh',
    'ripple',
    'heading',
    'damping',
    'meniscus',
    'steps',
    'sides',
    'copies',
    'opacity',
    'roughness',
    'glow',
    'pulse',
    'rate',
    'phase',
    'lobes',
    'flute',
    'twist',
    'count',
    'radius',
    'length',
    'thickness',
    'drag',
    'variation',
    'frill',
    'flutter',
    'taper',
  ]) {
    if (n[p] != null)
      content += range(
        p,
        cap(p),
        n,
        ...boundsFor(n.kind, p),
        integers.has(p) || p === 'phase' || p === 'twist' || p === 'heading'
          ? 1
          : p === 'thickness' || p === 'radius'
            ? 0.001
            : 0.01,
      )
  }
  for (const k of ['width', 'height', 'depth'])
    if (n[k] != null)
      content += range(
        k,
        cap(k),
        n,
        k === 'depth' ? 0.01 : 0.1,
        k === 'depth' ? 10 : 30,
        k === 'depth' ? 0.01 : 0.1,
      )
  return (
    section(n.kind, cap(n.kind), content, btn('deselect', 'Close properties', '', '', 'close')) +
    section(
      'transform',
      'Transform',
      'Position' +
        vector('at', n) +
        'Rotation' +
        vector('turn', n) +
        range('size', 'Scale', n, 0.05, Math.max(4, n.size), 0.05),
    ) +
    section(
      'play',
      'Playback',
      'Motion' +
        dropdown('motion', 'Motion', n, motions, 'orbit') +
        'Interaction' +
        dropdown('action', 'Interaction', n, actions, 'select') +
        (n.action === 'toggle' ? text('target', 'Toggle group') : '') +
        text('group', 'Group') +
        '<div class="row">' +
        btn('copy', 'Duplicate', 'Duplicate', 'outline') +
        btn('delete', 'Delete', 'Delete', 'outline danger') +
        '</div>',
    )
  )
}
export function layers(nodes, selected) {
  return nodes
    .map(
      (n, i) =>
        '<div class="layer ' +
        (selected === i ? 'active' : '') +
        '">' +
        btn('layer-' + i, n.label || n.kind, n.label || cap(n.kind) + ' ' + i, '', n.kind) +
        (i ? btn('eye-' + i, n.hidden ? 'Show' : 'Hide', '', '', n.hidden ? 'hidden' : 'eye') : '') +
        '</div>',
    )
    .join('')
}
export function axes(q) {
  const colors = ['#ee536a', '#23ae78', '#4590fc']
  const dirs = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
    .map((a, i) => ({ i, v: q(a) }))
    .sort((a, b) => a.v.z - b.v.z)
  let dots = '',
    lines = ''
  for (const { i, v } of dirs) {
    const x = 43 + v.x * 32,
      y = 43 - v.y * 32,
      c = colors[i]
    lines += '<path stroke="' + c + '" stroke-width="2" d="M43 43 L' + x + ' ' + y + '"/>'
    dots +=
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="9.3" fill="' +
      c +
      '"/><text x="' +
      x +
      '" y="' +
      (y + 3.6) +
      '" font-size="10.4" font-weight="650" fill="white" text-anchor="middle">' +
      'XYZ'[i] +
      '</text>'
  }
  return (
    '<svg viewBox="0 0 86 86">' +
    lines +
    '<circle cx="43" cy="43" r="3.6" fill="#999fb5"/>' +
    dots +
    '</svg>'
  )
}
export const docs = () =>
  btn('dismiss', 'Close guide', '', '', 'close') +
  `
<h2>Design with Buddy Lang</h2>
<p>Start with a game, dashboard, motion scene or a blank world. Choose Medusa from the scene menu to edit a pulsing jellyfish with simulated tentacles. Edits save in this browser. Export a .buddy file to keep your own copy. You can also open older .strata files.</p>
<h3>Move around</h3><p>Drag the background to orbit, scroll or pinch to zoom, and use the hand to pan. Click an object to inspect it. Drag to move it, or edit X, Y and Z precisely. The axes reset the camera. Use Layers to find hidden objects.</p>
<h3>Write a scene</h3>
<p>Open Code. Each line describes one object. The first line names the world. Copy this example to try it.</p>
<pre>world "Hello" background #edeaff focus 0
text "Hello!" at 0 1 0 size 1.4 color #8556fa
box at 0 -1 0 motion spin
button "Like" at 0 -2.3 1 action count</pre>
<p>Use <code>at x y z</code> for position, <code>turn x y z</code> for degrees, <code>size</code> for scale and <code>color #rrggbb</code> for material. Y points up. Text uses Latin letters. Give labels double quotes. Use the inspector to discover properties and see their syntax in Code.</p>
<h3>Objects</h3><p>${kinds.join(' · ')}</p>
<pre>chart "Visits" values "10,52,32,40"
table "Scores" rows "Player,Points|Ana,12|Jo,9"</pre>
<h3>Preview and export</h3><p>Preview runs motion and interaction. Set one object's action to player, then use arrows, WASD or tap to move. Reach objects with action collect. Without a player, click to collect. Count and toggle respond to clicks. Set a toggle target to a group name to swap visibility of every member, including initially hidden members. Escape returns to editing.</p>
<p>Source retains editable objects. HTML includes the player. GLB saves static meshes, PNG captures the current view, and WebM records six seconds of motion. Exported files stay on your device.</p>
<h3>Shortcuts</h3><p>V select · H hand · T text · F reset camera · Delete remove · Ctrl/⌘ Z undo · Ctrl/⌘ Shift Z redo · Ctrl/⌘ D duplicate · Ctrl/⌘ S save source</p>
`
