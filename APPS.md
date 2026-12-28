# Typed apps and automation

An app is a script with declarative elements and explicit event handlers. Start from [counter.buddy](examples/apps/counter.buddy) or [a live 3D example](examples/apps/gallery.buddy).

```text
app "Counter" description "Count one click at a time."
state count: number = 0
fn twice(x: number): number = x * 2

component Result(value: number)
  section
    heading "Double"
    text str(twice(value))
  end
end

heading "Click counter"
grid 240
  use Result(count)
end
button "Add one", increment

on increment
  set count = count + 1
end
```

```sh
node bin/buddy.js check examples/apps/counter.buddy
node bin/buddy.js build examples/apps/counter.buddy > counter.html
node bin/buddy.js build examples/apps/gallery.buddy > gallery.html
```

Open the resulting HTML in a browser. The build writes a title, meta description, initial semantic HTML, responsive styles and a bundled client. Controls use native buttons. The first heading becomes an h1. Later headings use h2. Images require alternative text. DOM animations respect reduced-motion preferences. For a production site, review heading order, contrast, focus after state changes and nonvisual equivalents for any interactive canvas.

## Script reference

- Types are `number` (finite), `string`, `bool` and `tensor`. Declare local values with `let x: number = 2`. Declare persistent in-memory values with top-level `state`. Type and shape checks run when evaluating expressions. The CLI checks parsing and the initial view. Exercise event paths and alternate branches in tests.
- Functions are single expressions with typed arguments and returns. A function or component can read state. Pass other values explicitly as arguments. Functions cannot call host services.
- Arithmetic uses `+ - * / %`. Use `+` on two strings to concatenate. Comparison operators are `< <= > >= == !=`. Boolean expressions support `and`, `or` and `not`. Use `true` and `false`. Strings use JSON double quotes. Comments start with `//`.
- Begin a branch with `if condition`, add an optional `else` and finish with `end`. Iterate through a vector or matrix with `for i in range(3)` or `for row in values`. Finish the loop with `end`. The range starts at zero. Use 1–128 iterations.
- Built-ins include `str`, `round`, `sin`, `cos`, `abs`, `sqrt` and zero-based `at(vector,index)`. Tensor literals are nonempty vectors or rectangular matrices of numbers. Use `matmul`, `transpose`, elementwise `add` and `mul`, `sum`, `mean` and vector `softmax`. For example, `matmul([[1,2]],[[3],[4]])` yields `[[11]]`.
- Views support `heading STRING`, `text STRING`, `button STRING, EVENT`, `image ASSET, ALT_TEXT` and `scene STRING`. A scene string contains escaped world source. Wrap child elements in `section` or `grid MIN_PIXELS` blocks. The grid auto-fits columns and shrinks to one column on small displays. Define components with typed parameters and place them with `use Name(args)`.
- Attach a timeline to the previous element with `animate MILLISECONDS, ITERATIONS, FRAMES`. Each row has offset, X and Y translation in pixels, scale, degrees and opacity. Supply 2–64 strictly ordered offsets from 0 to 1. One example is `animate 800, 1, [[0,0,10,1,0,0],[1,0,0,1,0,1]]`. The browser runs the Web Animations API on render. The [3D timeline](LANGUAGE.md#keyframe-tracks) has its own scene clock.
- Event handlers take the form `on NAME` through `end`. Only handlers may use `set` and `call`. Each dispatch stages state updates, validates the next view and commits on success. An external side effect cannot be rolled back by Buddy. Overlapping dispatches fail with `E_BUSY`.

## Assets, APIs, databases and local agents

Image sources come from a host manifest. An asset named `logo` can map to `./logo.png`, an HTTPS URL, or a PNG, JPEG or WebP base64 data URL. For CLI builds the optional third argument is the path to this JSON object. External URLs remain external, so use local or embedded images for offline builds. Never give untrusted programs a manifest of sensitive assets.

The host owns access to files, APIs and databases. A script calls named grants with `call NAME(args) -> STATE`. The host must authorize each operation, validate arguments, cap response size, set timeouts, bind SQL parameters and prevent unintended repeat actions. No arbitrary SQL, endpoint, shell or JavaScript execution is built into the script language.

```js
import { createApp } from 'buddy-lang/app'
import { readFileSync } from 'node:fs'
let position = 0
const program = readFileSync('examples/apps/agent.buddy', 'utf8')
const app = createApp(program, {
  capabilities: { observe: () => position, act: step => position += step }
})
await app.dispatch('seek')
console.log(app.state()) // { position: 3, steps: 3 }
```

Run `node examples/apps/host.mjs` for an actual loopback HTTP request and parameterized SQLite write. The host uses an in-memory database and grants only two functions. [The agent integration test](tests/agent-interop.test.js) grants a trained classifier. For browser integration, call `mountApp(element, source, {capabilities, assets, mountScene})` from `buddy-lang/web`. Pass the browser runtime's `mount` as `mountScene` when embedding 3D. Call the result's `destroy()` when removing it. CLI-built HTML has no host grants.

## Limits

An app is limited to 65,536 UTF-16 units, 512 tokens per line, 4,096 characters per string, 4,096 elements per tensor, 24 nested blocks, 64 expression evaluation levels, 512 elements per view, four 3D canvases and 16 capability calls per event. Handlers and rendering each have a 100,000-step budget. Host functions run with the host's own permissions and are outside those budgets. Keep secrets and long-running work out of the browser.
