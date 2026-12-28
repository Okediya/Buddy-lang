import bundle from 'virtual:buddy-lang-player'
export const page = (source) => `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Buddy Lang player</title><style>body{margin:0}canvas{display:block;width:100vw;height:100dvh}output{position:absolute;bottom:4%;left:50%;transform:translateX(-50%);border-radius:1em;background:#21212be6;padding:12px 20px;color:white;font:14px system-ui;pointer-events:none}output:empty{display:none}</style>
<canvas></canvas><output></output>
<script id="scene" type="application/json">${JSON.stringify(source).replaceAll('<', '\\u003c')}</script>
<script>${bundle.replace(/<\/script/gi, '<\\/script')}</script>`
