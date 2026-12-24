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

The build runs `qq check` on all four qq programs from the compiler checkout. The source panels, `results.json` and `apps.zip` keep the measured bytes. When a qq file changes, `source_updates` records the current code, path, revision and SHA-256 separately. The panel links to that revision. The timing tables show production tokens after `qq fmt --pretty` for qq, using checked-in formatting for the other languages. The panels show full file counts.

The whole-program results come from one paired run. On a quiet Linux machine, run this from the compiler checkout with the matching self-hosted compiler, Clang, Go 1.24+, Rust 2024, Python 3.9+, GNU time, Node.js and `js-tiktoken`. Use an available CPU.

```sh
export QQ_BIN="$PWD/bin/qq"
taskset -c 0 python3 -B bench/apps/run.py --target both --runs 10 --rss --json > ../paired.json
```

From this directory on the same machine, run `python3 -B collect.py ../qq ../paired.json "$(git -C ../qq rev-parse HEAD)"` with the same `QQ_BIN`, then rebuild. Use the full measured compiler revision if the paired runner lives in a newer checkout. The collector checks the compiler digest, programs, standard library and fixture generator. It recounts source tokens, repeats the application safety checks, rebuilds every compiled program, compares executable digests and checks all eight qq build receipts. It regenerates all four inputs and reference answers. Install `js-tiktoken` in the compiler checkout or point `QQ_TIKTOKEN_PATH` at its package directory. The ZIP includes the original programs, runner and fixture generator. It copies the shared Python definitions the runner needs. Review the workload descriptions and replay the ZIP before publishing.

Both views in `results.json` share the Rust, Go and Python samples. Keep qq’s direct and C11+Clang times separate. The HTML extractors handle different subsets of HTML, so the page compares only the two builds of the same qq program there. The raw download includes all five programs.

`data/trials.json` contains an independent snapshot of GeminiDX T14 to T16. The build validates 15 records and derives the effort tables and 21 runtime rows from the recorded counts and samples. Review the methods, task definitions and measurement limits when updating the extract. Keep agent-service counters separate from source tokens and omit private transcripts.

The site and compiler use the Apache License 2.0. IBM Plex [Sans](brand/ibmplexsans-OFL.txt) and [Mono](brand/ibmplexmono-OFL.txt) use the SIL Open Font License.
