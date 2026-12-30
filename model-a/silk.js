// Thin translucent contour lines in a pair of curved, overlapping ribbons.
export function silk(canvas) {
  const g = canvas.getContext('2d')
  function render() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      ratio = Math.min(devicePixelRatio, 2)
    if (w * ratio === canvas.width && h * ratio === canvas.height) return
    canvas.width = w * ratio
    canvas.height = h * ratio
    g.scale(ratio, ratio)
    const band = (f, colors, opacity, width) => {
      const color = g.createLinearGradient(0, 0, w, 0)
      colors.forEach((c, i) => color.addColorStop(i / (colors.length - 1), c))
      g.strokeStyle = color
      for (let j = 0; j < 220; j++) {
        const p = j / 219
        g.globalAlpha = (0.42 + 0.58 * Math.cos(p * 6) ** 2) * opacity
        g.lineWidth = width
        g.beginPath()
        for (let i = 0; i <= 120; i++) {
          const x = i / 120
          g.lineTo(x * w, f(x, p) * h)
        }
        g.stroke()
      }
    }
    band(
      (x, p) => 0.63 + 0.19 * Math.sin((x - 0.28) * 5.8 + p * 1.1) + 0.4 * p - 0.32 * (2 * x - 1) ** 2,
      ['#7b94fe', '#b0ccff', '#f1d8ff', '#ffb69e', '#ffcca0'],
      0.26,
      1.8,
    )
    band(
      (x, p) => 0.64 + 0.17 * Math.sin(6.8 * x - 1.9 - 1.5 * p) + 0.49 * p - 0.29 * (2 * x - 1) ** 2,
      ['#c4d4ff', '#7398fc', '#b3a5ff', '#dc9cf8', '#ffdcc0'],
      0.29,
      2,
    )
    band(
      (x, p) => 0.69 + 0.19 * Math.cos(x * 6.3 + 1.28 + p * 1.45) + p * 0.57,
      ['#ffffff', '#f4f9ff', '#e4e7ff', '#ffffff', '#ffffff'],
      0.55,
      2.1,
    )
    band(
      (x, p) => 0.72 + 0.14 * Math.sin(x * 6.5 + 1 - p) + 0.45 * p - 0.1 * x,
      ['#8aa4ff', '#dcd6ff', '#bebaff', '#aaacfd', '#b9bfff'],
      0.19,
      1.8,
    )
    band(
      (x, p) => 0.84 + 0.12 * Math.cos(x * 6 - 1 - p * 1.6) + 0.24 * p,
      ['#ffffff', '#ffffff', '#f8fbff', '#ffffff'],
      0.33,
      2,
    )
    g.globalAlpha = 1
    const fade = g.createLinearGradient(0, 0, 0, h)
    fade.addColorStop(0, '#f7f8ff00')
    fade.addColorStop(0.7, '#f7f8ff08')
    fade.addColorStop(1, '#f7f8ffbe')
    g.fillStyle = fade
    g.fillRect(0, 0, w, h)
  }
  new ResizeObserver(render).observe(canvas)
  render()
}
