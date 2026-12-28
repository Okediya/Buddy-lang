import { Stage, ready } from './runtime.js'
ready.then(() => {
  const stage = new Stage(document.querySelector('canvas'))
  stage.load(JSON.parse(document.querySelector('#scene').textContent))
  document.title = stage.world.label
  stage.onEvent = ({ message, score, total, player }) => {
    document.querySelector('output').textContent =
      message ||
      (total
        ? score +
          ' / ' +
          total +
          (score === total
            ? ' · All collected!'
            : player
              ? ' · Tap or use arrow keys'
              : ' · Click to collect')
        : '')
  }
  stage.play()
})
