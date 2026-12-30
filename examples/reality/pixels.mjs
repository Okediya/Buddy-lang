import { inflateSync } from 'node:zlib'

// The built-in tracer emits a single IDAT block and unfiltered 8-bit rows.
// This reader is for Buddy RGB and ID frames only.
export function pixels(png, channels = 3) {
  if (
    png.length < 57 ||
    png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    png.toString('ascii', 12, 16) !== 'IHDR' ||
    png.toString('ascii', 37, 41) !== 'IDAT'
  )
    throw new Error('Expected a Buddy PNG')
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20)
  if (
    !width ||
    !height ||
    width > 4096 ||
    height > 4096 ||
    ![1, 3].includes(channels) ||
    png[24] !== 8 ||
    png[25] !== (channels === 3 ? 2 : 0) ||
    png[28] !== 0
  )
    throw new Error('Expected a Buddy RGB or ID PNG')
  const stride = width * channels
  const bytes = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)), {
    maxOutputLength: height * (stride + 1),
  })
  const data = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1)
    if (bytes[row] !== 0 || bytes.length !== height * (stride + 1))
      throw new Error('Expected complete unfiltered rows')
    data.set(bytes.subarray(row + 1, row + 1 + stride), y * stride)
  }
  return { width, height, data }
}

export function redCenter({ width, height, data }) {
  let sum = 0,
    total = 0
  for (let i = 0; i < width * height; i++) {
    const p = 3 * i
    const weight = Math.max(0, data[p] - Math.max(data[p + 1], data[p + 2]) - 35)
    sum += weight * (Math.floor(i / width) + 0.5)
    total += weight
  }
  return total ? sum / (total * height) : null
}
