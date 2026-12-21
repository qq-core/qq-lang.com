# [qq-lang.com](https://qq-lang.com)

The playground compiles [qq](https://github.com/qq-core/qq) in your browser. The three reading styles use the same parser and printer as the VS Code extension. Documentation, examples and standard library signatures come from a local qq checkout.

## Build

Use Git, Node.js 22.13 or later, a qq checkout that includes `selfhost/src/view.qq` and `editors/vscode/reading/reader.js`, and its matching self-hosted compiler. Run these commands from this directory.

```sh
npm ci --ignore-scripts
npm run build -- ../qq ../qq/bin/qq
```

The build checks all six examples against their expected output and verifies all three reading styles. When you build from a Git checkout, the library’s source links point to that exact commit. It works in a temporary source tree and leaves the compiler checkout alone. If you’re building against an older release, a third argument can point at a compatible checkout with the reading tools.

Open `out/index.html` directly for an offline preview. To check clean URLs over HTTP, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory public` and open `http://127.0.0.1:8080/`. Serve only `public/` on a static host. Relative links work under a domain root or a GitHub Pages project path.

## Refresh measured results

The website builds from a fixed snapshot. A change to the compiler checkout does not silently relabel older timings. To replace that snapshot, follow `bench/apps/README.md` in the compiler repository. From that repository on Apple Silicon, record both backends on the same clean revision with Node.js and `js-tiktoken` available. Keep other heavy jobs off the machine during measurement.

```sh
python3 -B bench/apps/run.py --json > ../arm.json
python3 -B bench/apps/run.py --target native --json > ../native.json
```

Then run `python3 -B collect.py ../qq ../arm.json ../native.json "$(git -C ../qq rev-parse HEAD)"` in this directory and rebuild. The collector checks compiler versions, sample counts, program hashes and matching inputs and outputs. It also checks the terrain fixture against the measured digests before encoding one shortest path predecessor per cell. Review the workload descriptions if you change the inputs.

The separate [seven-program comparison](data/kernels.md) records one versioned run of `python3 -B bench/suite.py --qq bin/qq`. Keep the version, source links and counts with its medians when updating that table.

The link preview uses [share.svg](assets/share.svg). Export it at 1200 × 630 as `assets/share.png` when the artwork changes.

The site and compiler use the Apache License 2.0. The bundled IBM Plex Mono font has its own [SIL Open Font License](assets/ibmplexmono-OFL.txt).
