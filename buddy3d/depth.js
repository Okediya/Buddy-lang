// Lazy, single-threaded WASM inference keeps the page responsive and does
// not require cross-origin isolation. No user data goes into a request.
let session
async function load() {
  self.postMessage({ status: 'Loading the depth model…' })
  importScripts('./ort.wasm.min.js')
  ort.env.wasm.wasmPaths = new URL('./', self.location.href).href
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  const pieces = await Promise.all(
    ['a', 'b'].map(async (part) => {
      const response = await fetch('./depth-v1-' + part + '.bin')
      if (!response.ok) throw Error('Model unavailable')
      return new Uint8Array(await response.arrayBuffer())
    }),
  )
  const bytes = new Uint8Array(pieces[0].length + pieces[1].length)
  bytes.set(pieces[0])
  bytes.set(pieces[1], pieces[0].length)
  if (bytes.length !== 27258801) throw Error('Incomplete model')
  return ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], enableCpuMemArena: false })
}
self.onmessage = async ({ data: { pixels, width, height } }) => {
  try {
    session ??= await load()
    self.postMessage({ status: 'Estimating depth on this device…' })
    const n = width * height,
      values = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) {
      values[i] = (pixels[i * 4] / 255 - 0.485) / 0.229
      values[i + n] = (pixels[i * 4 + 1] / 255 - 0.456) / 0.224
      values[i + 2 * n] = (pixels[i * 4 + 2] / 255 - 0.406) / 0.225
    }
    const input = new ort.Tensor('float32', values, [1, 3, height, width])
    const out = await session.run({ [session.inputNames[0]]: input })
    const result = out[session.outputNames[0]]
    const [h, w] = result.dims.slice(-2)
    const samples = result.data
    if (w * h !== samples.length || !samples.every(Number.isFinite)) throw Error('Invalid depth map')
    const sorted = samples.slice().sort()
    const low = sorted[Math.floor(sorted.length * 0.005)],
      high = sorted[Math.floor(sorted.length * 0.995)]
    const map = new Uint8Array(samples.length)
    for (let i = 0; i < map.length; i++) {
      map[i] = Math.round(
        255 * Math.min(1, Math.max(0, (samples[i] - low) / Math.max(1e-6, high - low))),
      )
    }
    input.dispose()
    result.dispose()
    self.postMessage({ width: w, height: h, map }, [map.buffer])
  } catch (error) {
    console.error(error)
    self.postMessage({
      error: session
        ? 'Could not estimate depth. Try a smaller photo.'
        : 'Could not load the depth model. Check your connection and try again in a recent browser.',
    })
  }
}
