# Contributing

Please include a small .buddy example with bug reports and note the browser, GPU and viewport. For changes, run npm test and npm run build. Exercise the relevant editor interaction on desktop and a narrow screen. Run npm run test:editor with the local server up and Chromium installed.

## Add an object

1. List it in src/language.js and provide defaults, validation and a round-trip test. Do not evaluate source as JavaScript.
2. Add a factory to src/models.js. Attach geometry to the supplied group in local units. The renderer owns the attached meshes. Keep positions, size and rotation in the runtime.
3. Register an icon, a creation menu entry and any new inspector controls in src/ui.js and src/main.js.
4. Check the object in Design, Code, Preview, GLB and the offline player. Include updated documentation and credit any third-party work.

The Blood generator is optional for editor development. If you edit it, run blood check and blood test inside generator and refresh examples/dashboard.buddy using blood run.

The standalone smoke test runs with networking disabled. Build the offline editor with npm run offline, then run npm run test:game. It projects each coin onto the island, taps those positions, checks the score and restarts.

## Agents, scripts and ML

Run `npm test` for source round trips, safety budgets, inference, CLI, MCP and app behavior. Use `npm run test:api` to exercise the loopback endpoints and SQLite host. Run `npm run offline` followed by `npm run test:lab` for browser training, exported weights, responsive app builds and embedded worlds. See [AI.md](AI.md) for the optional Python environment and `npm run test:python`. The benchmarks in `npm run bench` measure warm CPU operations. Record the workload, device, runtime and test split when comparing results.

Keep the JavaScript model artifact data-only. Do not add automatic execution of model files, host callbacks from source, unrestricted SQL or implicit network requests. Validate dimensions and work limits before allocation. Document any optional hardware path separately from verified CPU behavior.

The optional interoperability test uses the official MCP client and a Draft 2020-12 schema validator. Install `mcp` and `jsonschema` in a development environment and run `python tests/mcp_client.py`. It validates every bundled example and exercises the five default tools and the three optional playground tools against real stdio servers.
