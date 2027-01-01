# [qq-lang.com](https://qq-lang.com)

[qq](https://github.com/qq-core/qq) is a general-purpose language for coding agents. Try the [HTTP log example](https://qq-lang.com/play/?example=requests) in your browser. Change the threshold from 250 to 100 and run it again to see which requests took longer than 100 ms.

[Get started](https://qq-lang.com/learn/) · [Download](https://qq-lang.com/download/) · [Docs](https://qq-lang.com/docs/) · [Playground](https://qq-lang.com/play/) · [Benchmarks](https://qq-lang.com/benchmarks/)

[Dead Shift game source](dead-shift/) · [Brand guide and SVG masters](brand/) · [Compiler and standard library](https://github.com/qq-core/qq)

## Build

Use Git, Node.js 22.13 or later, a qq source checkout and its matching self-hosted compiler. Run these commands from this directory.

```sh
npm ci --ignore-scripts
npm run build -- ../qq ../qq/bin/qq
```

The build checks the SDK version, runs the examples in WebAssembly and checks all three reading styles with the VS Code reader. It verifies the accepted and rejected paths in the [ticket example](https://qq-lang.com/safety/). It checks that the Dead Shift command-line build matches the playground build byte for byte after applying the playground’s 32 MiB memory cap. It then replays the game.

The build uses the first checkout for documentation, source links and both installers. It also uses that checkout for the reader sources and JavaScript adapter unless you pass a separate reader checkout as the third argument. The same compiler builds the playground and reader. The reader must link translated words back to qq source.

Open `out/index.html` for an offline preview. To try clean URLs, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory preview` and open `http://127.0.0.1:8080/`. A preview build leaves `public/` alone.

To build the release site, check out a [published tag](https://github.com/qq-core/qq/releases) in `../qq-release`. Check that release's SDK archive against its `SHA256SUMS.txt` and unpack the SDK in `../qq-sdk`.

A tab you opened before a release may still need to download the compiler. The build compiles a second copy for older tabs that count UTF-8 bytes when selecting an error. Both copies come from the same source.

To check site copy against a local wording rule, set `QQ_SITE_COPY_PATTERN` to the path of a text file outside the checkout. Put one JavaScript regular expression in the file without the surrounding slashes. The build checks it case-insensitively against the source and both output directories.

```sh
npm run build:release -- ../qq-release ../qq-sdk/bin/qq
```

The release command requires a clean checkout of the tag reported by `qq --version`. It builds the reader from that same checkout.

Learn and Install share the installer commands. Learn walks you through your first project. Install covers updates and downloads. The optional editor and profiling guides need the matching Git tag. Builds without the tag print a warning and leave those instructions out. The profiling guide checks `qq profile --help` and the debug adapter guide checks `qq help dap`. Before publishing, check that the release matching `qq --version` has the four SDK archives, the VS Code extension and `SHA256SUMS.txt`.

The build checks both compilers on a line with multibyte characters and checks the finished files before replacing `out/` and `public/`. Publish only the `public/` directory from a successful release build. Relative links work under a domain root or a GitHub Pages project path.

To test the update locally, open `/play/` before replacing the files on your test server. Leave that tab open. After the update, open `/play/` in a new tab. Press Run in each tab and check the output.

The [flame graph](https://qq-lang.com/flame/), [orbit lab](https://qq-lang.com/orbit/), [reflected UI](https://qq-lang.com/ui/) and [audio waveform](https://qq-lang.com/wave/) come from the compiler examples. Each HTML file embeds the demo’s Wasm and runtime.

To check the generated site, supply a local Playwright package and a Chromium executable. The headless checks cover playground line matching, benchmark links, Canvas2D, WebGPU device recovery, narrow viewports and online and offline routes.

```sh
node play/demos.cjs /path/to/playwright /path/to/chromium
```

## Language guide

The [Language guide](https://qq-lang.com/guide/) keeps its listings and exercises in `src/language-guide.cjs` and `src/ownership-guide.cjs`. The site publishes `ai.txt` separately as a plain-text cheatsheet. To check the examples and compiler messages, use the compiler and `std/` from one SDK. On x86-64 Linux with Clang, the check also runs the C example. After building the site, check the rendered listings and links in a browser.

```sh
node play/ownership-guide.cjs ../qq-sdk/bin/qq ../qq-sdk/std
node play/language-guide.cjs /path/to/playwright chromium
```

The guide check moves the local library aside after `qq vendor`. With the 0.8.25 SDK, the app can still run from the pinned copy. The 0.8.24 SDK needs the local folder. If you built a compiler that reports 0.8.24 and supports the pinned copy on its own, append `--standalone-vendor` to the first command.

Use `node --test play/github_links.cjs` to check which links and editor instructions the release tag supports.

## Browser examples

[Galaxy collision](https://qq-lang.com/galaxy/), [Ink tank](https://qq-lang.com/inks/), [High country](https://qq-lang.com/ridge/), [Beat studio](https://qq-lang.com/studio/) and [Ring flight](https://qq-lang.com/rings/) live in [showcase/](showcase/). Each page displays its source and offers a ZIP you can build offline.

To build one example, open its ZIP or change into `showcase/` and run `node build.cjs galaxy`. Open `galaxy.html` in a browser with WebGL 2. Substitute the folder name to build another example. Beat studio uses Web Audio. Set `QQ` and `QQ_STD` to the compiler and matching standard library when building from a checkout. Relative `QQ` and `QQ_STD` paths are resolved from the directory where you run the command. A bare `QQ` name is searched on `PATH`.

## Dead Shift

[Play Dead Shift](https://qq-lang.com/?example=dead-shift) or [build it offline](dead-shift/README.md). The editor and the ZIP use the same [game files](dead-shift/). The download adds the project license and includes your local edits.

The [playground panel](src/dead-shift/) handles editing, rebuilding and downloads. The [compiler and worker](play/) also run the short examples. The [artwork](brand/dead-shift/) includes the three pixel icons and the courtyard preview.

## Refresh measured results

The build runs `qq check` on all four qq programs from the compiler checkout. The source panels, `results.json` and `apps.zip` keep the measured bytes. When a qq file changes, `source_updates` records the current code, path, revision and SHA-256 separately. The panel links to that revision. The timing tables show production tokens after `qq fmt --pretty` for qq, using checked-in formatting for the other languages. The panels show full file counts.

The whole-program results come from one run of all four languages on one CPU. On a quiet Linux machine, run this from the compiler checkout with the matching self-hosted compiler, Clang, Go 1.24+, Rust 2024, Python 3.9+, GNU time, Node.js, `taskset` and `js-tiktoken`. We used CPU 14 on an AMD EPYC 4545P 16-Core Processor with Go 1.27.5. Pick an available CPU on your machine.

```sh
export QQ_BIN="$PWD/bin/qq"
export GOTOOLCHAIN=go1.27.5
taskset -c 14 python3 -B bench/apps/run.py --runs 12 --rss --json > ../results.json
```

Keep `QQ_BIN` and `GOTOOLCHAIN` set. From the compiler checkout, enter the adjacent `qq-lang.com` checkout and run the collector with the full compiler revision used for the measurement. If you updated the checkout after measurement, pass the revision from the run. Keep the measured programs, runner and shared code unchanged.

```sh
cd ../qq-lang.com
python3 -B collect.py ../qq ../results.json "$(git -C ../qq rev-parse HEAD)"
```

The collector checks the compiler digest and matches the programs, standard library, fixture generator, runner and the Python helpers used by the ZIP against that revision. It recounts source tokens, repeats the application safety checks, rebuilds every compiled program, compares executable digests and checks all four qq build receipts. It regenerates all four inputs and reference answers. Install `js-tiktoken` in the compiler checkout or point `QQ_TIKTOKEN_PATH` at its package directory. The ZIP includes the original programs, runner and fixture generator. It copies the shared Python definitions the runner needs. Review the workload descriptions and replay the ZIP before publishing.

The page compares HTTP logs, stack profiles and terrain routing. The raw files also include the HTML extraction task. Its parsers do different work, so it stays out of the comparison.

`data/trials.json` contains 15 agent builds. The language tables use the qq runs that started with `ai.txt`. The page and plain-text report show the three runs that started with `SKILL.md` in a separate section. Source tokens count the submitted files. The agent service reports uncached input as `inputTokens`. Add `cacheReadTokens` and `outputTokens` to get `totalTokens`.

The site and compiler use the Apache License 2.0. IBM Plex [Sans](brand/ibmplexsans-OFL.txt) and [Mono](brand/ibmplexmono-OFL.txt) use the SIL Open Font License.
