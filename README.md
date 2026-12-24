# [qq-lang.com](https://qq-lang.com)

The playground compiles [qq](https://github.com/qq-core/qq) in your browser. The three reading styles use the same parser and printer as the VS Code extension. Documentation, examples and standard library signatures come from a local qq checkout.

[Dead Shift game source](dead-shift/) · [Brand guide and SVG masters](brand/) · [Compiler and standard library](https://github.com/qq-core/qq)

## Build

Use Git, Node.js 22.13 or later, a qq checkout that includes `selfhost/src/view.qq` and `editors/vscode/reading/reader.js`, and its matching self-hosted compiler. Run these commands from this directory.

```sh
npm ci --ignore-scripts
npm run build -- ../qq ../qq/bin/qq
```

The build checks the compiler version against `ai.txt` and `llms.txt`, runs the short examples and verifies all three reading styles. It also checks that [Dead Shift](https://qq-lang.com/?example=dead-shift) compiles to the same Wasm in the playground and on the command line, then replays the game. It works in a temporary directory and leaves the compiler checkout alone. Documentation and library links use the checkout’s commit. Release and installer links use the version reported by `qq --version`. An optional third argument selects a separate checkout for the reading tools.

The browser demos require `web.surface` in that checkout’s `std/web.qq` and its `particle_field.qq` and `web_ui.qq` examples. Use the matching compiler revision. The live site’s source links identify its checkout.

The homepage and install guide share the command templates. Both installers come from the compiler checkout under `scripts/`. Before publishing, check that the corresponding GitHub release contains the four SDK archives, the VS Code extension and `SHA256SUMS.txt`. The download links use the version reported by `qq --version`.

Open `out/index.html` directly for an offline preview. To check clean URLs over HTTP, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory public` and open `http://127.0.0.1:8080/`. Serve only `public/` on a static host. Relative links work under a domain root or a GitHub Pages project path.

The flame graph, Orbit lab and reflected UI are built from the repository examples. Orbit lab and the UI use `--release`. Each demo embeds its Wasm and runtime in one HTML page, including the offline copies under `out/`.

To check the generated site, supply a local Playwright package and a Chromium executable. The headless checks cover playground line matching, benchmark links, Canvas2D, WebGPU device recovery, narrow viewports and online and offline routes.

```sh
node play/demos.cjs /path/to/playwright /path/to/chromium
```

## Dead Shift

[Play Dead Shift](https://qq-lang.com/?example=dead-shift) or [build it offline](dead-shift/README.md). The editor and the ZIP use the same [game files](dead-shift/). The download adds the project license and includes your local edits.

The [playground panel](src/dead-shift/) handles editing, rebuilding and downloads. The [compiler and worker](play/) also run the short examples. The [artwork](brand/dead-shift/) includes the three pixel icons and the frame on Cocoa’s monitor.

## Refresh measured results

The build runs `qq check` on all four qq programs from the compiler checkout. It publishes those files in the source panels and in `results.json`. The `source_updates` object gives the path, revision and SHA-256 of each qq file that differs from the measured snapshot. The hashes under `programs`, token counts and timings refer to the originals in `apps.zip`.

The measurements come from a fixed snapshot. To replace that snapshot, follow `bench/apps/README.md` in the compiler repository. From that repository on Apple Silicon, record both backends on the same clean revision with Node.js and `js-tiktoken` available. Keep other heavy jobs off the machine during measurement.

```sh
python3 -B bench/apps/run.py --json > ../arm.json
python3 -B bench/apps/run.py --target native --json > ../native.json
```

Then run `python3 -B collect.py ../qq ../arm.json ../native.json "$(git -C ../qq rev-parse HEAD)"` in this directory and rebuild. The collector checks compiler versions, sample counts, program hashes and matching inputs and outputs. It also checks the terrain fixture against the measured digests before encoding one shortest path predecessor per cell. Review the workload descriptions if you change the inputs.

The separate [seven-program comparison](data/kernels.md) records one versioned run of `python3 -B bench/suite.py --qq bin/qq`. Keep the version, source links and counts with its medians when updating that table.

The site and compiler use the Apache License 2.0. IBM Plex [Sans](brand/ibmplexsans-OFL.txt) and [Mono](brand/ibmplexmono-OFL.txt) use the SIL Open Font License.
