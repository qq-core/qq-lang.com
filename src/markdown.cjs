const fs = require("node:fs")
const path = require("node:path")
const { Marked, Renderer } = require("marked")

const highlight = require("./highlight.js")

const cheatsheet = "ai.txt"
const skill = "skills/qq/SKILL.md"
const previewMessage = "This preview documents the source used for this build. The published SDK may have different commands."
const flame = "draw-a-flame-graph-in-the-browser"
// Earlier editions linked to a whole chapter before the topic had its own heading.
const topics = new Map([
  ["counter example", ["examples.html#" + flame, "examples.html#counter"]],
  ["progress example", ["reference.html#types", "reference.html#function-pointers-and-closures"]],
  ["dependency permissions", ["reference.html#ecosystem--package-manager", "reference.html#native-inputs-and-dependency-permissions"]],
])
const pages = new Map([
  ["SPEC.md", "reference"],
  ["STABILITY.md", "stability"],
  ["CONTRIBUTING.md", "contributing"],
  ["examples/README.md", "examples"],
  ["llms.txt", "agents"],
  ["editors/vscode/README.md", "editor"],
])

const titleIds = {agents:'using-qq-with-an-agent', reference:'language-reference'}

const short={
 'stability-tiers':'Stability tiers','standard-library-module-status':'Library modules',
 'exit-code-contract-stable-v07':'Exit codes','cli-json-envelopes':'JSON responses',
 'persistent-qq-serve-protocol-stable-v07':'Query protocol','editor-refactoring-evolving':'Editor refactoring',
 'diagnostic-code-permanence-stable-v07':'Diagnostic codes','cli-preset-permanence-stable-v07':'CLI presets',
 'reserved-vs-contextual-keywords-stable-v07':'Keywords','reproducible-build-contract-stable-v07':'Reproducible builds',
 'language--standard-library-evolution-policy':'Version policy','compilers--targets':'Compilers and targets',
 'core-design-principles':'Design principles','statements--expressions':'Statements and expressions','builtins--runtime':'Built-ins and runtime',
 'ecosystem--package-manager':'Projects and packages','trusted-base--threat-model':'Trust boundaries',
 'surface-classification-matrix':'What the tests cover'
}

function orderReference(sections) {
  const targets = sections.findIndex(({id, depth}) => depth === 2 && id === "compilers--targets")
  const principles = sections.findIndex(({id, depth}) => depth === 2 && id === "core-design-principles")
  if (targets < 0 || targets >= principles) return
  const end = sections.findIndex(({depth}, i) => i > targets && depth <= 2)
  sections.push(...sections.splice(targets, end - targets))
}

function addPreviewNotice(text, notice) {
  if (!notice) return text
  const line = text.match(/\r?\n/)?.[0] || "\n"
  const metadata = text.match(/^---\r?\n(?:[^\r\n]*\r?\n)*?---\r?\n(?:\r?\n)*/)?.[0] || ""
  const body = text.slice(metadata.length)
  const title = body.match(/^#[ \t]+[^\r\n]+\r?\n(?:\r?\n)*/)?.[0] || ""
  return metadata + title + notice + line + line + body.slice(title.length)
}

// Some releases gave package helpers the tier of the module that uses them.
// Use the same signatures as the library page, including re-exports.
function moduleTiers(table, moduleSizes, origin) {
  const unlisted = new Set(moduleSizes.keys())
  const helpers = []
  const [header, rule, ...rows] = table.split(/\r?\n/)
  const result = [header, rule]
  const classified = rows.some(row => row.startsWith('| `Internal` |'))
  for (const row of rows) {
    const cells = row.split('|')
    const internal = cells[1].trim() === '`Internal`'
    const names = []
    for (const label of cells[2].trim().split(', ')) {
      const name = /^`(\w+)`$/.exec(label)?.[1]
      if (!unlisted.delete(name)) throw new Error('Unknown or repeated module in STABILITY.md: ' + label)
      if (moduleSizes.get(name)) {
        if (internal) throw new Error('Public module marked internal in STABILITY.md: ' + name)
        names.push('[' + label + '](' + origin + 'library/#' + name + ')')
      } else if (internal) names.push(label)
      else if (classified) throw new Error('Internal helper in a public tier in STABILITY.md: ' + name)
      else helpers.push(name)
    }
    if (!names.length) continue
    cells[2] = ' ' + names.join(', ') + ' '
    result.push(cells.join('|'))
  }
  if (unlisted.size) throw new Error('Missing modules in STABILITY.md: ' + [...unlisted].join(', '))
  if (helpers.length) {
    const labels = helpers.sort().map(name => '`' + name + '`')
    result.push('| `Internal` | ' + labels.join(', ') +
      ' | Package helpers with no public declarations. Check a file with `qq sigs --pub --no-deps std/' + helpers[0] + '.qq`. |')
  }
  return result.join('\n')
}

// The 0.8.24 index omits several commands listed by qq help.
function sdkCommands(text) {
  return text.replace("It delegates package operations, single-letter aliases,",
    "It delegates package commands such as `pkg-audit`, single-letter aliases, `dap`, `profile`,")
    .replace("- `qq -V|--version|version`", "$&\n- `qq help [COMMAND]`")
    .replace(/^- `qq doc \[--html\] [^`]+ \| qq doc std\/<mod>\.<symbol>`$/m, [
      "- `qq doc [--html] [--deps|--no-deps] [--no-std] [-o FILE] [files...]`",
      "- `qq doc --compact [--all] <mod...>`",
      "- `qq doc [--compact] std/<mod>.<symbol> [std/<mod>.<symbol>...]`"
    ].join("\n"))
    .replace(/^- `qq std \[mod\.\.\.\]`$/m, "- `qq std [mod...] [--all] [--lines] [--json]`")
    .replace(/^- `qq lsp`$/m, [
      "$&",
      "- `qq dap [--adapter auto|lldb|gdb] [--formatters DIR]`",
      "- `qq update [--check | --version X.Y.Z] [--json]`",
      "",
      "#### Manage dependencies",
      "",
      "- `qq add|get SPEC... [--dev] [--dry-run] [--allow-effects LIST] [--json]`",
      "- `qq add|get SPEC --as NAME [--dev] [--dry-run] [--allow-effects LIST] [--json]`",
      "- `qq rm NAME [--dev] [--json]`",
      "- `qq sync [--locked] [--allow-effects LIST] [--json]`",
      "- `qq vendor [--json]`",
      "- `qq tidy [--allow-effects LIST] [--json]`",
      "- `qq list [--json]`",
      "- `qq info NAME [--json]`",
      "- `qq why NAME [--json]`",
      "- `qq pkg-verify [--json]`",
      "- `qq pkg-audit [--json]`",
      "- `qq cache [dir|path|ls|clean] [--json]`"
    ].join("\n"))
    .replace(/^- `qq cost [^`]+`$/m, [
      "$&",
      "- `qq profile [--json] [--save PATH] [--allocations|--folded PATH] FILE.qq [-- args...]`",
      "- `qq profile --report PATH [--top N] [--focus TEXT] [--folded PATH] [--json]`",
      "- `qq profile --compare BEFORE AFTER [--top N] [--focus TEXT] [--json]`"
    ].join("\n"))
}

// Both SDKs accept module names with or without the std prefix.
function sdkLookup(text, origin) {
  return text.replace(/^- `qq guide std \[mod\.\.\.\]`$/m, "- `qq guide [std] [mod...]`")
    .replace(/^### Library lookups and code inspection$/m,
      "$&\n\n- `qq guide bufio` lists common operations. Run `qq std bufio --lines` to find [`Reader.read_line_into`](" + origin + "library/#bufio.Reader.read_line_into) in the source.")
}

// The 0.8.25 manual predates some options in that release's help.
function sdkOptions(text) {
  return text.replace("[--dead [--export Name]...]", "[--dead|--dead-deps [--export Name]...]")
    .replace("- `qq info NAME [--json]`", "- `qq info NAME [--module MODULE] [--json]`")
    .replace("- `qq doc --compact [--all] <mod...> | qq doc --all <mod...>`",
      "$&\n- `qq doc (-b N|--bytes N) [--after K] <mod...>`")
    .replace("#### Build, run and test",
      "`qq doc -b 512 std/fs` lists complete signatures in at most 512 bytes. If the last line says `--after 14`, run `qq doc -b 512 --after 14 std/fs` for the next page.\n\n$&")
    .replace(/^- `qq (build|run) .+`$/gm, (row, command) => {
      const flags = "[-g|--debug] [--profile] [--strip-traps] [-O0..-O3] [--no-installed-sdk]"
      return row.replace("[-g|--debug]", command === "run" ? flags + " [--timings]" : flags)
        .replace("[--receipt PATH]", "[--receipt PATH|-] [--emit-header[=out.h]] [--emit-def[=out.def]]")
    })
    .replace("- `qq test|t|d [-t TARGET]", "$& [--release] [--verify-output] [--wasm-simd] [--unchecked] [--freestanding] [--warn-leaks] [-L DIR] [-l LIB]")
    .replace(/^- `qq test .*--coverage .+`$/m, "$&\n- `qq test --doc [-t interp] [-k|--filter substr] [--json] [paths...]`")
    .replace("With `qq run`, put source files",
      "For a library, add `--emit-header` to write a C header. With `-t dll`, you can also use `--emit-def` to list the exports.\n\n$&")
    .replace("Root tests run by default.",
      "A `///` comment can contain a code block marked `qq test`. Use `qq test --doc` to run those examples with the interpreter. Run `qq test` separately for ordinary tests.\n\n$&")
}

// Correct the frozen 0.8.24 manuals against that SDK's compiler and test runner.
function sdkManual(slug, text) {
  const raw = "For raw images, use `aarch64-raw` or `riscv32-raw`."
  const wasm = "With Node.js, you can also use `-t wasm32` or `-t web`."
  if (slug === "reference") {
    return sdkCommands(text).replace("8,192 specializations in total", "16,384 specializations in total")
      .replace("Local `path` dependencies still use the live checkout.",
        "Keep `../units` beside the app. Without that folder, `qq sync --locked` reports `missing` even if `vendor/units` matches the lockfile.")
      .replace(/^\| Code \| Cause \|$/m,
        "The table covers common diagnostics. See [all diagnostic codes](STABILITY.md#diagnostic-code-permanence-stable-v07) for the full list.\n\n$&")
      .replace(/ In `std\/map\.qq`, `std\/collections\.qq` .*?( See \[target limitations\].*)$/m, [
        "$1",
        "- By default, `Map`, `U64Map`, `StrMap`, `OwnedStrMap` and `StrSet` get their hash seeds from `sys_hash_seed()`. For a fresh seed from the OS, use `map.new_random`, `map.u64_new_random`, `map.str_new_random` or `owned_map.new_random`. These calls can fail with `rand`.",
        "- For trusted keys, `std/map` offers deterministic hashing with `new_fast`, `u64_new_fast` and `str_new_fast`. To choose the seeds yourself for an `OwnedStrMap` or a `StrSet`, use `owned_map.new_keyed` or `collections.str_set_keyed`."
      ].join("\n"))
      .replace(/^\| `E107`, `E108`, `E109` \| .* \|$/m, [
        "| `E107` | Unknown enum variant or invalid pattern. |",
        "| `E108` | Unknown name, duplicate field in a struct literal or invalid default. Put required parameters first and use constants for defaults. |",
        "| `E109` | Unknown field or method. Check the receiver type. |"
      ].join("\n"))
      .replace("The interpreter and WebAssembly trap with `0x1f` on execution.",
        "On `wasm32`, `web` and `wasm-web`, executing `asm_u32` traps with `0x1f`. A `wasm32-wasi` build rejects reachable calls to `asm_u32`.")
      .replace(/^- \*\*Interpreter stubs\.\*\* .*$/m, [
        "- **Interpreter.** If execution reaches an `extern` call or `asm_u32`, `qq run -t interp` reports an unsupported operation and exits with status 2. `qq test -t interp` skips that test. A test that takes another branch can still pass.",
        "- **Bootstrap interpreter.** For an `extern` call, `qqc run -t interp` asks for `-t native` and exits with status 2. `qqc test -t interp` can skip a test even if it never takes the branch with the call. Executing `asm_u32` traps with `0x1f` and fails the test.",
        "- **Interpreter support.** On supported hosts, `sys_reactor` can create a wake handle and shut down the write side of a socket. Other operations return `-3`. Signal installation and retrieval are stubs. The compiler resolves `comptime_error` at compile time."
      ].join("\n"))
      .replace("checks supported machine-code output or the structure of a WebAssembly module.",
        "checks machine code on supported targets. " + raw + " For WebAssembly, qq checks the module structure.")
      .replace("For `web`, the digest", "For `web` and `wasm-web`, the digest")
      .replace("choose a supported direct native target explicitly.", "choose a direct native target you can run. " + wasm)
  }
  if (slug === "stability") {
    return text.replace("`64` depth / `8,192` total", "`64` depth / `16,384` total")
      .replace("For `-t web` these fields", "For `web` and `wasm-web`, these fields")
      .replace("Windows, raw code for `riscv32-raw` and WebAssembly for", "Windows. " + raw + " You can also check WebAssembly for")
      .replace("name a direct target for your operating system and processor.", "choose a direct native target you can run. " + wasm)
  }
  return text
}

// Keep the compiler's signature block intact so sync_guide.py can still compare it byte for byte.
function explainGuide(text, constants) {
  return text.replace(/^<!-- qq guide std -->(\r?\n)```text\1([\s\S]*?)\1```$/m, (block, eol, body) => {
    const notes = new Set()
    for (const row of body.split(eol)) {
      const [path, ...signatures] = row.split("  ")
      for (const sig of signatures) {
        const name = sig.split(/[<(]/, 1)[0]
        const values = constants.get(path + "." + name)
        if (!values) continue
        for (const key of sig.match(/[\w.]+/g) || []) {
          if (values.has(key)) notes.add("`" + key + "` is `" + values.get(key) + "`.")
        }
      }
    }
    return notes.size ? block + eol + eol + [...notes].join(" ") : block
  })
}

// The 0.8.25 compiler added paged completions after the protocol guide was written.
function serveManual(file, text) {
  const request = "complete FILE:LINE:COL [-b N] [--after K]"
  if (text.includes(request)) return text
  if (file === cheatsheet) {
    return text.replace("Paste names without shell quotes. Close stdin to finish.",
      "$&\n- In `qq serve sample.qq`, send `complete sample.qq:11:11`. The cursor is just after `s.` in the first test. Look for `key` and `ms` in `out`. `" + request + "` counts lines and UTF-8 byte columns from 1. `-b N` limits the whole reply including LF (`N >= 40`). Pass `next` as `--after K`. On `{\"ok\":false,\"min\":M}`, keep the offset and raise the limit to `M`.")
  }
  if (file === "SPEC.md") {
    return text.replace("The [session cache]", "The [session]")
      .replace("A changed program is checked again on the next semantic query.", "The next semantic query rechecks the changed program.")
      .replace("Invalid requests and compiler errors return `ok: false` with `errors` or `err`.",
        "Most failures return `ok: false` with `errors` or `err`.\n  - Send `" + request + "` for completions. Count lines and UTF-8 byte columns from 1. Read rows from `out` and pass `next` as `--after K` for the next page. If the next row or error cannot fit, `{\"ok\":false,\"min\":M}` tells you to allow at least `M` bytes.")
  }
  if (file !== "STABILITY.md") return text
  return text.replace("  - `refs NAME [--count]` returns",
    "  - `" + request + "` returns `{\"ok\":true,\"out\":[...]}` with completion rows (since 0.8.25). Count lines and UTF-8 byte columns from 1. Place the cursor just after `.` to list members. Each row has a `label` and a numeric `kind`.\n$&")
    .replace("- **Error replies** for oversized lines",
      '- **Completion pages** use `-b N` or `--bytes N` (`N >= 40`) to limit the entire reply to `N` bytes, including the final `\\n`. Rows stay whole. If more rows remain, `next` tells you how many you have read in total. For `"next":3`, add `--after 3` to the original request. The last page has no `next`. Start over after a source edit.\n' +
      '- If the next row or an error reply cannot fit on its own, `complete` returns `{"ok":false,"min":M}` without `err` or `errors`. Keep the same position and offset and raise the limit to at least `M` bytes. If `K` equals the row count, `out` is empty. A larger `K` gives `{"ok":false,"err":"bad offset"}`.\n$&')
    .replace("request exceeds 4096 bytes", "over 4096 bytes")
    .replace("Malformed commands return", "An unknown command such as `?` returns")
    .replace("x Name [-b N] | refs Name", "x Name [-b N] | " + request + " | refs Name")
    .replace("a required source file, the reply is", "a required source file, most queries return")
    .replace("Once the files parse, `s`", "The `complete` request can still suggest members after a trailing `.` in unfinished code. $&")
    .replace("Remove the wrappers above and compare", "For `complete`, send the same request to a new `qq serve` process. For other queries, remove the wrappers above and compare")
}

function docs(repo, sources, origin, save, preview, {moduleSizes, signatureConstants} = {}) {
  const sdk24 = !preview && sources.version === "v0.8.24"
  const sdk25 = !preview && sources.version === "v0.8.25"
  function read(file) {
    const text = fs.readFileSync(path.join(repo, file), "utf8")
    return sdk25 ? serveManual(file, text) : text
  }
  const previewNotice = preview ? previewMessage : ""
  const url = (file, hash = "", download = false) => {
    if (file === "." || file === "./") return sources.tree + hash
    const folder = fs.statSync(path.join(repo, file)).isDirectory()
    const base = folder ? sources.tree : download && !hash ? sources.raw : sources.blob
    return base + "/" + file + hash
  }
  // A downloaded guide has no checkout to resolve its relative links.
  function saveText(file, text) {
    const raw = text.replace(/(\[[^\]\n]+\]\()([\w./-]+)(#[^)]*)?\)/g,
      (_, prefix, relative, hash) => {
        const target = path.posix.join(path.posix.dirname(file), relative)
        let link
        if (target.endsWith(".txt") || target === skill) link = origin + target
        else if (target === "LICENSE") link = origin + "LICENSE.txt"
        else link = url(target, hash, true)
        return prefix + link + ")"
      })
    save(file, raw)
  }
  for (const file of [skill, cheatsheet]) {
    let text = read(file)
    // The tagged cheatsheet still uses the old spelling for match arms.
    if (file === cheatsheet && sources.version === "v0.8.24") text = text.replace('`match s { "ok" => 1, _ => 0 }`', '`match s {"ok": 1 _: 0}`')
    if (sdk24 && file === skill && signatureConstants) text = explainGuide(text, signatureConstants)
    saveText(file, addPreviewNotice(text, previewNotice))
  }
  const anchors = new Set(), titles = new Map(), fragments = []
  const diagnostics = new Map()
  const render = Array.from(pages, ([file, slug]) => {
    let title
    const md = new Marked({
      renderer: {
        code(token) {
          const {text, lang} = token
          // On narrow screens, wrap between arguments or alternatives before splitting a name.
          if (lang === 'qq') {
            const code = highlight(text)
            return '<pre><code>' + (slug === 'reference' ? code.replaceAll(',', ',<wbr>') : code) + '</code></pre>'
          }
          if (slug !== 'reference' || lang !== 'text') return false
          return Renderer.prototype.code.call(this, token).replace(/\b\|\b/g, '|<wbr>')
        },
        heading(token) {
          const { depth, tokens } = token
          const label = this.parser.parseInline(tokens, this.parser.textRenderer)
          const base = label.toLowerCase().replace(/<[^>]+>|[^\p{L}\p{N}_ -]/gu, "").replaceAll(" ", "-")
          let id = base
          for (let i = 1; anchors.has(slug + ".html#" + id); i++) id = base + "-" + i
          anchors.add(slug + ".html#" + id)
          if (depth === 1) {
            title = label
            // A Markdown link can name the source title, which includes the release.
            const stable = titleIds[slug]
            if (stable) {
              titles.set(slug + ".html#" + id, slug + ".html#" + stable)
              id = stable
              anchors.add(slug + ".html#" + id)
            }
          }
          token.id = id
          token.label = label
          const name = short[id]
          const inline = this.parser.parseInline(tokens)
          const status = inline.match(/ \(<code>[^<]+<\/code>\)$/)?.[0] || ""
          return `<h${depth} id="${id}">${name ? name + status : inline}</h${depth}>\n`
        },
        table(token) {
          if (slug !== 'stability') return false
          const names = {'Change Policy':'Change policy', 'Verification Harness':'Verification tests', 'Permanent Expansion':'Full command'}
          const labels = token.header.map(cell => names[cell.text] || this.parser.parseInline(cell.tokens))
          let column = 0
          return Renderer.prototype.table.call(this, token)
            .replace(/<th>(.*?)<\/th>/g, (_,label) => '<th>'+(names[label] || label)+'</th>')
            .replaceAll('<td>', () => `<td data-label="${labels[column++ % labels.length].replaceAll('"','&quot;')}">`)
        },
      },
      walkTokens(token) {
        if (token.type !== "link") return
        const page = token.href.startsWith(origin) && /^(install|library|benchmarks|play)\/([?#].*)?$/.exec(token.href.slice(origin.length))
        if (page) {
          token.href = page[1] + ".html" + (page[2] || "")
          return
        }
        if (/^(?:[a-z]+:|\/\/)/i.test(token.href)) return
        const [relative, hash = ""] = token.href.split(/(#.*)/)
        if (token.href === "benchmarks.txt") return
        const target = relative ? path.posix.join(path.posix.dirname(file), relative) : file
        if (target === cheatsheet) {
          token.href = cheatsheet + hash
        } else if (pages.has(target)) {
          token.href = pages.get(target) + ".html" + hash
          if (hash) fragments.push([file, token])
        } else {
          token.href = url(target,hash)
        }
      },
    })
    let text = read(file)
    if (sdk24) text = sdkManual(slug, text)
    if (slug === "examples") {
      // The released examples still describe the old encoder for large strings.
      text = text.replace("Larger inputs use fixed Huffman or stored blocks.", "Larger inputs use dynamic Huffman or stored blocks.")
    }
    if (slug === "reference") {
      if (sdk24 || sdk25) text = sdkLookup(text, origin)
      if (sdk25) text = sdkOptions(text)
      // Older tags put the return type first and use the keyword fn as a function name.
      text = text.replace("`void T.close()`", "`T.close() void`")
        .replace("Prefix `!fn()`", "Prefix `!read_count()`")
        .replace("`fn<T>(...)`", "`id<T>(...)`")
        .replace("Without an enclosing loop they raise E119.", "Without an enclosing loop they raise `E119`.")
      // Give a next step for short entries in earlier diagnostic tables.
      text = text.replace("| `E104` | Undeclared error. |",
        "| `E104` | A function can return an error missing from its [error set](#typed-errors-and-effects). |")
        .replace("| `E105` | Undeclared effect. |",
          "| `E105` | Undeclared effect, denied dependency capability or protected field write. |")
        .replace("| `E112` | Error from a fallible call went unhandled. |",
          "| `E112` | A call can fail. [Handle the error](#typed-errors-and-effects) here or use `?` to pass it to the caller. |")
        .replace("| `E113` | Access to a private declaration or field. |",
          "| `E113` | A leading `_` keeps a name in its file. `pkg` limits access to [one package](#modules-and-visibility). |")
        .replace("| `E116` | A type, sign, range, return, cleanup or inference rule was not met. |",
          "| `E116` | Check types, signs, ranges, return values, cleanup and inference. An enum `match` may be missing a variant or a required `_` arm. |")
    }
    if (slug === "stability") {
      // Older tags list a second, compiler-specific test next to the public test runner.
      text = text.replace(
        /^(\| Implicit cleanup effect checking \| `Evolving` \| )`bench\/test_\w+_drop_effects\.py`, (`bench\/safety_matrix\.py` \|)$/m, "$1$2")
      // The released lexer already accepts packed as a name.
      text = text.replace(
        /^- \*\*Reserved keywords \(31 total, .+\):\*\* (.+), `packed`, (.+), `while`\. Reserved keywords cannot be used as identifiers\.\r?\n- \*\*Contextual keywords \(usable as normal identifiers outside their syntactic positions\):\*\*$/m,
        '- **Reserved keywords** cannot be used as names. The 30 reserved words are $1, $2 and `while`.\n' +
        '- **Contextual keywords** can be used as names outside the constructs below.\n' +
        '  - `packed` is a keyword just before `struct` on the same line. You can write `packed struct Header: tag byte, size u32` and still name a variable `packed`.')
      if (moduleSizes) {
        text = text.replace('These tiers describe API stability, not implementation-audit completion. Passing an implementation audit does not freeze an API. Files whose names start with `_` are internal.',
          'The tier is independent of audit coverage. Files whose names start with `_` and files with no public declarations are internal.')
        const table = /^\| Tier \| Modules \| Verification baseline \|(?:\r?\n\|.*\|)+/m
        if (!table.test(text)) throw new Error('Missing module table in STABILITY.md')
        text = text.replace(table, rows => moduleTiers(rows, moduleSizes, origin))
      }
    }
    // The released guide lists features that were already in the preceding tag.
    if (slug === "agents") text = text.replace(/^Version 0\.8\.23 added (?=`qq dap` Linux debugging )/m, "Version 0.8.23 includes ")
    const plain = file.endsWith(".txt")
    const notice = plain ? previewNotice : ""
    const extra = slug === "agents" ? `\n[Whole programs and agent effort in plain text](benchmarks.txt) · [Coding agent trials](${origin}benchmarks/#agents)\n` : ""
    if (plain) saveText(file, addPreviewNotice(text, notice) + extra)
    // Keep source sections and code samples available for the interactive guides.
    const tokens = md.lexer(text + extra)
    md.walkTokens(tokens, md.defaults.walkTokens)
    const sections = []
    for (const token of tokens) {
      // A source archive has no bin/qq. Run the Linux checks with the installed compiler.
      if (slug === "examples" && !preview && token.type === "code" && token.lang === "sh") {
        token.text = token.text.replace(/^python3 -B bench\/apps\/(?:data|rg)\/run\.py check$/gm, '$& --qq "$(command -v qq)"')
      }
      // The counter used to share a heading with the flame graph.
      if (slug === "examples" && sections.at(-1)?.id === flame && token.type === "paragraph" &&
          token.tokens.some(t => t.href === sources.blob + "/examples/web_counter.qq")) {
        anchors.add("examples.html#counter")
        sections.push({id:"counter", title:"Counter", head:"", tokens:[]})
      }
      if (token.type === "heading") {
        const head = md.parser([token])
        sections.push({ id:token.id, title:token.label, depth:token.depth, head, tokens:[] })
        continue
      }
      if (!sections.length) sections.push({head:"",tokens:[]})
      const section = sections.at(-1).id
      const glossary = slug === "stability" && section === "diagnostic-code-permanence-stable-v07"
      if (glossary || (slug === "reference" && section === "diagnostics")) {
        // Only the first column defines codes. Older editions group them in a list.
        let entries = []
        if (token.type === "table") entries = token.rows.map(([cell]) => cell)
        if (glossary && token.type === "list") entries = token.items.flatMap(item => item.tokens)
        for (const entry of entries) for (const part of entry.tokens || []) {
          if (part.type !== "codespan" || !/^E\d{3}$/.test(part.text)) continue
          const id = part.text
          const anchor = slug + ".html#" + id
          if (anchors.has(anchor)) throw new Error("Repeated diagnostic code " + id)
          anchors.add(anchor)
          if (!glossary || !diagnostics.has(id)) diagnostics.set(id, slug)
          part.type = "html"
          part.text = `<code id="${id}" tabindex="-1">${id}</code>`
        }
      }
      sections.at(-1).tokens.push(token)
    }
    if (slug === "reference") orderReference(sections)
    return () => {
      const body = sections.map(section => {
        section.body = md.parser(section.tokens)
        return section.head + section.body
      }).join("")
      return { file, slug, title, body, sections, notice, preview }
    }
  })
  // Resolve links after collecting every heading, including those on later pages.
  for (const [file, link] of fragments) {
    const topic = topics.get(link.text)
    if (topic && link.href === topic[0] && anchors.has(topic[1])) link.href = topic[1]
    const target = decodeURI(link.href)
    if (!anchors.has(target)) throw new Error(`Broken link in ${file}: ${link.href}`)
    if (titles.has(target)) link.href = titles.get(target)
  }
  const result = render.map(page => page())
  result.push({slug:"guide",notice:previewNotice})
  for (const page of result) {
    if (["guide","reference","stability"].includes(page.slug)) page.diagnostics = diagnostics
  }
  return result
}

// Check the examples readers get, including multiline arms in fenced code.
function checkCheatsheet(text) {
  const md = new Marked()
  md.walkTokens(md.lexer(text), token => {
    if (token.type !== "codespan" && token.type !== "code") return
    const code = token.text.replace(/"(?:[^"\\]|\\.)*"|\/\/[^\n]*/g, "")
    if (/\bmatch\b[^]*=>/.test(code)) throw Error("Use a colon for match arms in " + cheatsheet)
  })
}

module.exports = { docs, checkCheatsheet, previewMessage, cheatsheet, skill }
