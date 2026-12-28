// A short, seekable, silent WebM. Each lossy WebP contributes a VP8 keyframe.
// A fixed animation clock keeps the frame rate independent of GPU speed.
const bytes = (value, width = 1) => {
  const a = new Uint8Array(width)
  for (let i = width - 1; i >= 0; i--) {
    a[i] = value % 256
    value = Math.floor(value / 256)
  }
  return a
}
const text = (s) => new TextEncoder().encode(s)
function length(n) {
  for (let i = 1; i <= 5; i++) if (n < 2 ** (7 * i) - 1) return bytes(n + 2 ** (7 * i), i)
  throw Error('Video too large')
}
function element(id, ...parts) {
  const body = new Blob(parts)
  return new Blob([bytes(id, Math.ceil(Math.log2(id + 1) / 8)), length(body.size), body])
}
const uint = (id, n, width = 1) => element(id, bytes(n, width))
const string = (id, s) => element(id, text(s))
function pack(frames, width, height, fps) {
  const header = element(
    0x1a45dfa3,
    uint(0x4286, 1),
    uint(0x42f7, 1),
    uint(0x42f2, 4),
    uint(0x42f3, 8),
    string(0x4282, 'webm'),
    uint(0x4287, 2),
    uint(0x4285, 2),
  )
  const duration = new ArrayBuffer(8)
  new DataView(duration).setFloat64(0, (frames.length * 1000) / fps)
  const info = element(
    0x1549a966,
    uint(0x2ad7b1, 1000000, 3),
    element(0x4489, duration),
    string(0x4d80, 'Buddy Lang'),
    string(0x5741, 'Buddy Lang'),
  )
  const track = element(
    0xae,
    uint(0xd7, 1),
    uint(0x73c5, 1),
    uint(0x83, 1),
    string(0x86, 'V_VP8'),
    uint(0x23e383, Math.round(1e9 / fps), 4),
    element(0xe0, uint(0xb0, width, 2), uint(0xba, height, 2)),
  )
  const tracks = element(0x1654ae6b, track)
  const clusters = [],
    times = []
  for (let i = 0; i < frames.length; i += fps) {
    const time = (i / fps) * 1000
    times.push(time)
    const blocks = frames
      .slice(i, i + fps)
      .map((frame, j) =>
        element(0xa3, bytes(0x81), bytes(Math.round((j * 1000) / fps), 2), bytes(0x80), frame),
      )
    clusters.push(element(0x1f43b675, uint(0xe7, time, 2), ...blocks))
  }
  // Fixed-width cue offsets keep the index size stable on the second pass.
  function cues(start) {
    return element(
      0x1c53bb6b,
      ...times.map((t, i) => {
        const cue = element(0xbb, uint(0xb3, t, 2), element(0xb7, uint(0xf7, 1), uint(0xf1, start, 5)))
        start += clusters[i].size
        return cue
      }),
    )
  }
  const index = cues(info.size + tracks.size + cues(0).size)
  return new Blob([header, element(0x18538067, info, tracks, index, ...clusters)], {
    type: 'video/webm',
  })
}
async function frame(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.93))
  if (!blob || blob.type !== 'image/webp')
    throw Error('Video export requires a browser with WebP encoding')
  const data = new DataView(await blob.arrayBuffer())
  for (let pos = 12; pos + 8 <= data.byteLength;) {
    const size = data.getUint32(pos + 4, true)
    if (data.getUint32(pos) === 0x56503820) return blob.slice(pos + 8, pos + 8 + size)
    pos += 8 + size + (size % 2)
  }
  throw Error('Could not encode a VP8 frame')
}
export async function renderClip(stage, signal, onFrame) {
  const fps = 24,
    frames = []
  const { canvas } = stage
  const { width, height } = canvas
  for (let i = 0; i < fps * 6 && !signal.aborted; i++) {
    if (canvas.width !== width || canvas.height !== height)
      throw Error('View resized. Restart export with a fixed window size.')
    stage.tick(i / fps, 1 / fps)
    stage.render()
    frames.push(await frame(canvas))
    onFrame(frames.length, fps * 6)
  }
  return frames.length ? pack(frames, width, height, fps) : null
}
