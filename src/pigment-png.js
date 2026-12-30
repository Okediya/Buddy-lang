import { crc32 } from './picture.js'

// A small synchronous PNG writer for GLB's embedded color maps. Use one
// stored DEFLATE block per scanline, so the same code works in Node and
// browsers without a canvas, codecs or an asynchronous compression API.
export function pigmentPNG({ width, height, pixels }) {
  const stride = 3 * width
  const payload = 2 + height * (stride + 6) + 4
  const out = new Uint8Array(57 + payload)
  const data = new DataView(out.buffer)
  out.set([137, 80, 78, 71, 13, 10, 26, 10])
  function chunk(start, type, length) {
    data.setUint32(start, length)
    data.setUint32(start + 4, type)
    data.setUint32(start + 8 + length, crc32(out.subarray(start + 4, start + 8 + length)))
  }
  data.setUint32(16, width)
  data.setUint32(20, height)
  out.set([8, 2], 24)
  chunk(8, 0x49484452, 13)
  out.set([0x78, 0x01], 41)
  let p = 43,
    a = 1,
    b = 0
  for (let y = 0; y < height; y++) {
    out[p++] = +(y === height - 1)
    data.setUint16(p, stride + 1, true)
    data.setUint16(p + 2, ~(stride + 1), true)
    p += 4
    out[p++] = 0
    out.set(pixels.subarray(y * stride, (y + 1) * stride), p)
    // Adler-32 covers the filter byte as well as the row.
    for (let i = p - 1; i < p + stride; i++) {
      a += out[i]
      b += a
    }
    a %= 65521
    b %= 65521
    p += stride
  }
  data.setUint32(p, (b << 16) | a)
  chunk(33, 0x49444154, payload)
  chunk(45 + payload, 0x49454e44, 0)
  return out
}
