const fs = require("node:fs")
const path = require("node:path")
const { Marked, Renderer } = require("marked")

const highlight = require("./highlight.js")

const cheatsheet = "ai.txt"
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
  const heading = /^(?:---\r?\n(?:[^\r\n]*\r?\n)*?---\r?\n(?:\r?\n)*)?#[ \t]+[^\r\n]+(\r?\n)/
  return text.replace(heading, (prefix, line) => prefix + line + notice + line)
}

function docs(repo, sources, origin, save, preview) {
  const previewNotice = preview
    ? "This preview documents the source used for this build. The published SDK may have different commands."
    : ""
  const url = (file, hash = "") => {
    const folder = fs.statSync(path.join(repo, file)).isDirectory()
    return (folder ? sources.tree : sources.blob) + "/" + file + hash
  }
  // A downloaded guide has no checkout to resolve its relative links.
  const skill = "skills/qq/SKILL.md"
  function saveText(file, text) {
    const raw = text.replace(/(\[[^\]\n]+\]\()([\w./-]+)(#[^)]*)?\)/g,
      (_, prefix, relative, hash) => {
        const target = path.posix.join(path.posix.dirname(file), relative)
        let link
        if (target.endsWith(".txt") || target === skill) link = origin + target
        else if (target === "LICENSE") link = origin + "LICENSE.txt"
        else if (!hash && !target.endsWith("/")) link = sources.raw + "/" + target
        else link = url(target, hash)
        return prefix + link + ")"
      })
    save(file, raw)
  }
  for (const file of [skill, cheatsheet]) {
    saveText(file, addPreviewNotice(fs.readFileSync(path.join(repo, file), "utf8"), previewNotice))
  }
  const anchors = new Set(), fragments = []
  const render = Array.from(pages, ([file, slug]) => {
    let title
    const md = new Marked({
      renderer: {
        code(token) {
          const {text, lang} = token
          if (lang === 'qq') return '<pre><code>' + highlight(text) + '</code></pre>'
          if (slug !== 'reference' || lang !== 'text') return false
          // Prefer a break between alternatives to one in the middle of a name.
          return Renderer.prototype.code.call(this, token).replace(/\b\|\b/g, '|<wbr>')
        },
        heading(token) {
          const { depth, tokens } = token
          const label = this.parser.parseInline(tokens, this.parser.textRenderer)
          const base = label.toLowerCase().replace(/<[^>]+>|[^\p{L}\p{N}_ -]/gu, "").replaceAll(" ", "-")
          let id = base
          for (let i = 1; anchors.has(slug + ".html#" + id); i++) id = base + "-" + i
          anchors.add(slug + ".html#" + id)
          token.id = id
          token.label = label
          if (depth === 1) title = label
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
    let text = fs.readFileSync(path.join(repo, file), "utf8")
    // Older tags list a second, compiler-specific test next to the public test runner.
    if (slug === "stability") text = text.replace(
      /^(\| Implicit cleanup effect checking \| `Evolving` \| )`bench\/test_\w+_drop_effects\.py`, (`bench\/safety_matrix\.py` \|)$/m, "$1$2")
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
      sections.at(-1).tokens.push(token)
    }
    if (slug === "reference") orderReference(sections)
    return () => {
      const body = sections.map(section => {
        section.body = md.parser(section.tokens)
        return section.head + section.body
      }).join("")
      return { file, slug, title, body, sections, notice }
    }
  })
  // Resolve links after collecting every heading, including those on later pages.
  for (const [file, link] of fragments) {
    const topic = topics.get(link.text)
    if (topic && link.href === topic[0] && anchors.has(topic[1])) link.href = topic[1]
    if (!anchors.has(decodeURI(link.href))) throw new Error(`Broken link in ${file}: ${link.href}`)
  }
  const result = render.map(page => page())
  result.push({slug:"guide",notice:previewNotice})
  return result
}

module.exports = { docs }
