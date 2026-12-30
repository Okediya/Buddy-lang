// Buddy3D v1. One Buddy world with an optional poster, or a photo with
// its original image and inverse depth map. All integers and IEEE 754 floats use little endian byte order.
import { sculptLimit } from './sculpt.js'
import { parsePhoto } from './photo.js'
import { parse, props } from './language.js'
import { BuddyError, sourceLimit } from './syntax.js'

const signature = new TextEncoder().encode('BUDDY3D\n')
const header = 32,
  trailer = 4
export const posterLimit = 16 * 1024 * 1024
const payloadLimit = sculptLimit + 3 * sourceLimit
export const pictureLimit = header + payloadLimit + posterLimit + trailer
const fail = (message) => {
  throw new BuddyError('E_PICTURE', message)
}

const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i
})
export function crc32(bytes) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}
const checksum = (bytes) => crc32(bytes.subarray(0, -trailer))
function viewOf(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}
function camera(angle, pitch, zoom) {
  if (
    ![angle, pitch, zoom].every(Number.isFinite) ||
    Math.abs(angle) > 180 ||
    Math.abs(pitch) > 180 ||
    zoom < 0.125 ||
    zoom > 12
  )
    fail('Expected view angles from -180 to 180 and zoom from 0.125 to 12')
  return { angle, pitch, zoom }
}

// Posters are only used as an image fallback, never as active documents.
// Check the envelope and allocation limits before handing off to an image decoder.
function checkPoster(bytes, photo = false) {
  if (!(bytes instanceof Uint8Array) || bytes.length > posterLimit) fail('Use a PNG poster up to 16 MiB')
  if (!bytes.length) return
  const data = viewOf(bytes)
  if (
    bytes.length < 57 ||
    data.getUint32(0) !== 0x89504e47 ||
    data.getUint32(4) !== 0x0d0a1a0a ||
    data.getUint32(8) !== 13 ||
    data.getUint32(12) !== 0x49484452
  )
    fail('Expected a PNG poster')
  const w = data.getUint32(16),
    h = data.getUint32(20)
  if (photo) checkDimensions(w, h)
  else if (!w || !h || w > 8192 || h > 8192 || w * h > 16777216)
    fail('Use a poster up to 16 megapixels and 8192 pixels per edge')
  let pixels = false
  for (let p = 33; p + 12 <= bytes.length;) {
    const length = data.getUint32(p),
      tag = data.getUint32(p + 4)
    p += 12 + length
    if (tag === 0x6163544c || tag === 0x49484452) fail('The poster must be a single still image')
    if (tag === 0x49444154 && length) pixels = true
    if (tag === 0x49454e44) {
      if (length === 0 && pixels && p === bytes.length) return
      break
    }
  }
  fail('Incomplete PNG poster')
}

export function packPicture(source, { poster = new Uint8Array(), ...view } = {}) {
  const world = props(parse(source)[0])
  checkPoster(poster)
  const { angle, pitch, zoom } = camera(
    view.angle ?? world.angle,
    view.pitch ?? world.pitch,
    view.zoom ?? 1,
  )
  return encode(0, new TextEncoder().encode(source), poster, { angle, pitch, zoom })
}

function encode(flag, text, poster, { angle, pitch, zoom }) {
  const bytes = new Uint8Array(header + text.length + poster.length + trailer)
  const data = viewOf(bytes)
  bytes.set(signature)
  data.setUint16(8, 1, true)
  data.setUint16(10, flag, true)
  data.setUint32(12, text.length, true)
  data.setUint32(16, poster.length, true)
  data.setFloat32(20, angle, true)
  data.setFloat32(24, pitch, true)
  data.setFloat32(28, zoom, true)
  bytes.set(text, header)
  bytes.set(poster, header + text.length)
  data.setUint32(bytes.length - trailer, checksum(bytes), true)
  return bytes
}

export function readPicture(bytes) {
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.length < header + trailer ||
    bytes.length > pictureLimit ||
    !signature.every((v, i) => bytes[i] === v)
  )
    fail('Choose a Buddy3D (.buddy3d) picture')
  const data = viewOf(bytes)
  if (data.getUint16(8, true) !== 1 || data.getUint16(10, true) > 1)
    fail('Unsupported Buddy3D version or flags')
  const count = data.getUint32(12, true),
    size = data.getUint32(16, true)
  if (count > payloadLimit || size > posterLimit || header + count + size + trailer !== bytes.length)
    fail('Invalid Buddy3D section lengths')
  if (checksum(bytes) !== data.getUint32(bytes.length - trailer, true))
    fail('Damaged Buddy3D picture. Download another copy.')
  const view = camera(data.getFloat32(20, true), data.getFloat32(24, true), data.getFloat32(28, true))
  const poster = bytes.subarray(header + count, bytes.length - trailer)
  let start = header,
    grid
  if (data.getUint16(10, true) === 1) {
    if (count < 4) fail('Missing depth data')
    const width = data.getUint16(header, true),
      height = data.getUint16(header + 2, true)
    start += 4 + width * height
    if (start >= header + count) fail('Incomplete depth data')
    grid = { width, height, map: bytes.subarray(header + 4, start) }
    checkGrid(grid)
    if (view.angle !== 0 || view.pitch !== 0 || view.zoom !== 1) fail('Photos open in the original view')
  }
  if (grid && header + count - start > sourceLimit * 4) fail('Buddy source is too large')
  let source
  try {
    source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes.subarray(start, header + count),
    )
  } catch {
    fail('The scene must be UTF-8')
  }
  if (grid)
    return {
      kind: 'photo',
      source,
      photo: parsePhoto(source),
      ...grid,
      image: poster,
      type: imageType(poster),
    }
  const world = props(parse(source)[0])
  checkPoster(poster)
  return { kind: 'world', source, poster, world, view }
}

function checkDimensions(w, h) {
  if (!w || !h || w > 12288 || h > 12288 || w * h > 50000000)
    fail('Choose a photo up to 50 megapixels and 12,288 pixels per side.')
}

// Bound decoded size before creating any browser images. Full pixel decoding
// and validation belongs to the browser. Never trust a file extension or MIME.
export function imageType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > posterLimit) fail('Choose a photo up to 16 MiB.')
  if (bytes.length < 24) fail('Incomplete picture.')
  const d = viewOf(bytes)
  if (d.getUint32(0) === 0x89504e47) {
    checkPoster(bytes, true)
    return 'image/png'
  }
  if (d.getUint16(0) === 0xffd8) {
    for (let p = 2; p + 4 <= bytes.length && bytes[p] === 255;) {
      if (bytes[p + 1] === 255) {
        p++
        continue
      }
      const marker = bytes[p + 1],
        length = d.getUint16(p + 2)
      if (length < 2 || p + 2 + length > bytes.length || marker === 0xda) break
      if ([0xc0, 0xc1, 0xc2].includes(marker) && length >= 8) {
        checkDimensions(d.getUint16(p + 7), d.getUint16(p + 5))
        return 'image/jpeg'
      }
      p += 2 + length
    }
    fail('Incomplete or unsupported JPEG.')
  }
  if (d.getUint32(0) === 0x52494646 && d.getUint32(8) === 0x57454250) {
    let found = false
    for (let p = 12; p + 8 <= bytes.length;) {
      const tag = d.getUint32(p),
        n = d.getUint32(p + 4, true),
        offset = p + 8
      if (offset + n > bytes.length) fail('Incomplete WebP.')
      if (tag === 0x56503858 && n >= 10) {
        if (bytes[offset] & 2) fail('Choose a still WebP picture.')
        const u24 = (i) => d.getUint16(i, true) + (bytes[i + 2] << 16)
        checkDimensions(1 + u24(offset + 4), 1 + u24(offset + 7))
      } else if (tag === 0x56503820 && n >= 10) {
        checkDimensions(d.getUint16(offset + 6, true) & 16383, d.getUint16(offset + 8, true) & 16383)
        found = true
      } else if (tag === 0x5650384c && n >= 5) {
        const size = d.getUint32(offset + 1, true)
        checkDimensions(1 + (size & 16383), 1 + ((size >>> 14) & 16383))
        found = true
      } else if (tag === 0x414e494d || tag === 0x414e4d46) fail('Choose a still WebP picture.')
      p = offset + n + (n % 2)
    }
    if (found) return 'image/webp'
  }
  fail('Choose a JPG, PNG, WebP or .buddy3d file.')
}

function checkGrid({ width, height, map }) {
  if (
    ![width, height].every((v) => Number.isInteger(v) && v >= 2 && v <= 512) ||
    !(map instanceof Uint8Array) ||
    map.length !== width * height
  )
    fail('Expected a depth map with 2 to 512 samples per side.')
}

export function packPhoto(source, image, grid) {
  parsePhoto(source)
  imageType(image)
  checkGrid(grid)
  const { width, height, map } = grid
  const text = new TextEncoder().encode(source)
  const payload = new Uint8Array(4 + map.length + text.length)
  const d = viewOf(payload)
  d.setUint16(0, width, true)
  d.setUint16(2, height, true)
  payload.set(map, 4)
  payload.set(text, 4 + map.length)
  return encode(1, payload, image, { angle: 0, pitch: 0, zoom: 1 })
}
