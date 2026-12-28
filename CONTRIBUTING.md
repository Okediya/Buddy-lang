# Contributing

Please include a small .strata example with bug reports and note the browser, GPU and viewport. For changes, run npm test and npm run build. Exercise the relevant editor interaction on desktop and a narrow screen. Run npm run test:editor with the local server up and Chromium installed.

## Add an object

1. List it in src/language.js and provide defaults, validation and a round-trip test. Do not evaluate source as JavaScript.
2. Add a factory to src/models.js. Attach geometry to the supplied group in local units. The renderer owns the attached meshes. Keep positions, size and rotation in the runtime.
3. Register an icon, a creation menu entry and any new inspector controls in src/ui.js and src/main.js.
4. Check the object in Design, Code, Preview, GLB and the offline player. Include updated documentation and credit any third-party work.

The Blood generator is optional for editor development. If you edit it, run blood check and blood test inside generator and refresh examples/dashboard.strata using blood run.

The standalone smoke test runs with networking disabled. Build the offline editor with npm run offline, then run npm run test:game. It projects each coin onto the island, taps those positions, checks the score and restarts.
