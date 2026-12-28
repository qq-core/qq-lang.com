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

To build the release site, check out `v0.8.21` in `../qq-v0.8.21` and unpack the matching SDK in `../qq-sdk`. Check the SDK archive against the published `SHA256SUMS.txt`.

```sh
npm run build:release -- ../qq-v0.8.21 ../qq-sdk/bin/qq
```

The release command requires a clean checkout of the tag reported by `qq --version`. It builds the reader from that same checkout.

Learn and Install share the installer commands. Learn walks you through your first project. Install covers updates and downloads. The optional editor and profiling guides need the matching Git tag. Builds without the tag print a warning and leave those instructions out. The profiling guide checks `qq profile --help` and the debug adapter guide checks `qq help dap`. Before publishing, check that the release matching `qq --version` has the four SDK archives, the VS Code extension and `SHA256SUMS.txt`.

Each successful build replaces `out/` and `public/`. Open `out/index.html` directly for an offline preview. To check clean URLs over HTTP, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory public` and open `http://127.0.0.1:8080/`. Serve only `public/` on a static host. Relative links work under a domain root or a GitHub Pages project path.

If a build publishes `compiler-characters.wasm`, keep the previous `compiler.wasm` at the same URL on the host. A tab opened before the update can still ask for it the first time you press Run.

The [flame graph](https://qq-lang.com/flame/), [orbit lab](https://qq-lang.com/orbit/), [reflected UI](https://qq-lang.com/ui/) and [audio waveform](https://qq-lang.com/wave/) come from the compiler examples. Each HTML file embeds the demo’s Wasm and runtime.

To check the generated site, supply a local Playwright package and a Chromium executable. The headless checks cover playground line matching, benchmark links, Canvas2D, WebGPU device recovery, narrow viewports and online and offline routes.

```sh
node play/demos.cjs /path/to/playwright /path/to/chromium
```

## Language guide

The [Language Guide](https://qq-lang.com/guide/) keeps its listings and exercises in `src/language-guide.cjs` and `src/ownership-guide.cjs`. The site publishes `ai.txt` separately as a plain-text cheatsheet. To check the examples and compiler messages, use the compiler and `std/` from one SDK. After building the site, check the rendered listings and links in a browser.

```sh
node play/ownership-guide.cjs ../qq-sdk/bin/qq ../qq-sdk/std
node play/language-guide.cjs /path/to/playwright chromium
```

## The qq Book

Release builds read the Book from the tag. A tag without `docs/book/SUMMARY.json` has no Book pages. A source preview uses the files in the working tree. The manifest lists `parts` in number order. Each part has a `number`, a `title` and a `chapters` array of lowercase names such as `borrowing`. Put the introduction in `docs/book/README.md` and each chapter in `docs/book/<name>.md`. Use one level-one heading per file. Link to another chapter by its Markdown filename. Link to the specification or stability policy with `../../SPEC.md` or `../../STABILITY.md`.

Mark qq listings with `qq run`, `qq test`, `qq check` or `qq expect-error: E130`. Add `playground` after `qq run` to offer a browser run. The site compiles and runs those listings with its WebAssembly compiler. Follow the code block with an italic caption such as `*Listing 2.2a. Read the number of free seats*`. The caption names the listing and its playground link. Use a `svg diagram` fence for diagrams. Include a `viewBox` and a `title`. The renderer supports simple shapes and labels with the classes `node`, `accent`, `edge`, `label` and `note`.

To check the book reader against the small fixture, use the compiler and source for the same release. From this directory, run

```sh
source=$(mktemp -d)
git -C ../qq archive v0.8.21 | tar -x -C "$source"
cp -R play/fixtures/book "$source/docs/book"
npm run build -- "$source" ../qq-sdk/bin/qq
node play/book.cjs /path/to/playwright chromium /path/to/chromium
```

The test follows links under the domain root and a project path. It also opens the offline files and runs a chapter listing in the playground. Use `firefox` or `webkit` in place of `chromium` to check another browser. Omit the executable path to use the browser installed by Playwright.

After building a full site, pass the same compiler checkout to check the Book edition.

```sh
node play/book.cjs --edition ../qq /path/to/playwright chromium /path/to/chromium
```

For a release build, pass the same tag you used to build the site. The test reads the Book manifest from that tag and checks the edition label and Markdown links. It checks that a tag without a Book, such as v0.8.21, has no Book pages or links.

```sh
node play/book.cjs --edition ../qq-v0.8.21 --release v0.8.21 /path/to/playwright chromium /path/to/chromium
```

The edition check follows the chapter order. It runs every playground listing at the domain root, then runs one under a project path and one from the offline files. Run `node --test play/github_links.cjs` to check how a release build selects files from the tag.

## Browser examples

[Galaxy collision](https://qq-lang.com/galaxy/), [Ink tank](https://qq-lang.com/inks/), [High country](https://qq-lang.com/ridge/), [Beat studio](https://qq-lang.com/studio/) and [Ring flight](https://qq-lang.com/rings/) live in [showcase/](showcase/). Each page displays its source and offers a ZIP you can build offline.

To build one example, open its ZIP or change into `showcase/` and run `node build.cjs galaxy`. Open `galaxy.html` in a browser with WebGL 2. Substitute the folder name to build another example. Beat studio uses Web Audio. Set `QQ` and `QQ_STD` to the compiler and matching standard library when building from a checkout. Relative `QQ` and `QQ_STD` paths are resolved from the directory where you run the command. A bare `QQ` name is searched on `PATH`.

## Dead Shift

[Play Dead Shift](https://qq-lang.com/?example=dead-shift) or [build it offline](dead-shift/README.md). The editor and the ZIP use the same [game files](dead-shift/). The download adds the project license and includes your local edits.

The [playground panel](src/dead-shift/) handles editing, rebuilding and downloads. The [compiler and worker](play/) also run the short examples. The [artwork](brand/dead-shift/) includes the three pixel icons and the courtyard preview.

## Refresh measured results

The build runs `qq check` on all four qq programs from the compiler checkout. The source panels, `results.json` and `apps.zip` keep the measured bytes. When a qq file changes, `source_updates` records the current code, path, revision and SHA-256 separately. The panel links to that revision. The timing tables show production tokens after `qq fmt --pretty` for qq, using checked-in formatting for the other languages. The panels show full file counts.

The whole-program results come from one run of all four languages on one CPU. On a quiet Linux machine, run this from the compiler checkout with the matching self-hosted compiler, Clang, Go 1.24+, Rust 2024, Python 3.9+, GNU time, Node.js, `taskset` and `js-tiktoken`. The published run used CPU 13 and Go 1.27.5. Replace `13` with a CPU available on your machine.

```sh
export QQ_BIN="$PWD/bin/qq"
export GOTOOLCHAIN=go1.27.5
taskset -c 13 python3 -B bench/apps/run.py --runs 12 --rss --json > ../results.json
```

Keep `QQ_BIN` and `GOTOOLCHAIN` set. From the compiler checkout, enter the adjacent `qq-lang.com` checkout and run the collector with the full compiler revision used for the measurement. If you updated the checkout after measurement, pass the revision from the run. Keep the measured programs, runner and shared code unchanged.

```sh
cd ../qq-lang.com
python3 -B collect.py ../qq ../results.json "$(git -C ../qq rev-parse HEAD)"
```

The collector checks the compiler digest and matches the programs, standard library, fixture generator, runner and the Python helpers used by the ZIP against that revision. It recounts source tokens, repeats the application safety checks, rebuilds every compiled program, compares executable digests and checks all four qq build receipts. It regenerates all four inputs and reference answers. Install `js-tiktoken` in the compiler checkout or point `QQ_TIKTOKEN_PATH` at its package directory. The ZIP includes the original programs, runner and fixture generator. It copies the shared Python definitions the runner needs. Review the workload descriptions and replay the ZIP before publishing.

The page compares HTTP logs, stack profiles and terrain routing. The raw files also include the HTML extraction task. Its parsers do different work, so it stays out of the comparison.

`data/trials.json` contains 15 agent builds. The page shows one setup per language on each of three tasks. The download also includes the second qq setup. Keep source tokens separate from tokens the agent used during development.

The site and compiler use the Apache License 2.0. IBM Plex [Sans](brand/ibmplexsans-OFL.txt) and [Mono](brand/ibmplexmono-OFL.txt) use the SIL Open Font License.
