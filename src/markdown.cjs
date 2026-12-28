const fs = require("node:fs")
const path = require("node:path")
const { Marked, Renderer } = require("marked")

const highlight = require("./highlight.js")
const { captionListings, listing } = require("./book.cjs")

const cheatsheet = "ai.txt"
const pages = new Map([
  ["SPEC.md", "reference"],
  ["STABILITY.md", "stability"],
  ["CONTRIBUTING.md", "contributing"],
  ["examples/README.md", "examples"],
  ["llms.txt", "agents"],
  ["editors/vscode/README.md", "editor"],
])

const bookShellIds = new Set(["main","menu","navbar","theme","message","clipboard"])

const short={
 'stability-tiers':'Stability tiers','standard-library-module-status':'Library modules',
 'exit-code-contract-stable-v07':'Exit codes','cli-json-envelopes':'JSON responses',
 'persistent-qq-serve-protocol-stable-v07':'Query protocol','editor-refactoring-evolving':'Editor refactoring',
 'diagnostic-code-permanence-stable-v07':'Diagnostic codes','cli-preset-permanence-stable-v07':'CLI presets',
 'reserved-vs-contextual-keywords-stable-v07':'Keywords','reproducible-build-contract-stable-v07':'Reproducible builds',
 'language--standard-library-evolution-policy':'Version policy','compilers--targets':'Compilers and targets',
 'core-design-principles':'Design principles','statements--expressions':'Control flow','builtins--runtime':'Built-ins and runtime',
 'ecosystem--package-manager':'Packages','trusted-base--threat-model':'Trust boundaries',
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

function docs(repo, sources, origin, save, preview, book) {
  const allPages = new Map(pages)
  for (const [file, chapter] of book?.byFile || []) allPages.set(file, chapter.slug)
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
  const result = Array.from(allPages, ([file, slug]) => {
    const chapter = book?.byFile.get(file)
    if (chapter) chapter.snippets = 0
    let title, titleCount = 0
    const md = new Marked({
      renderer: {
        code(token) {
          if (chapter) return listing(token,chapter,book.examples,this.parser)
          const {text, lang} = token
          if (lang !== 'qq') return false
          return '<pre><code>' + highlight(text) + '</code></pre>'
        },
        html(token) {
          if (!chapter) return false
          if (/^<!--[\s\S]*-->$/.test(token.text.trim())) return ""
          throw new Error("Use Markdown or a diagram fence in "+file)
        },
        heading(token) {
          const { depth, tokens } = token
          const label = this.parser.parseInline(tokens, this.parser.textRenderer)
          const base = label.toLowerCase().replace(/<[^>]+>|[^\p{L}\p{N}_ -]/gu, "").replaceAll(" ", "-") || (chapter ? "section" : "")
          let id = base
          for (let i = 1; anchors.has(slug + ".html#" + id) || (chapter && bookShellIds.has(id)); i++) id = base + "-" + i
          anchors.add(slug + ".html#" + id)
          token.id = id
          token.label = label
          if (depth === 1) title = label
          const name = !chapter && short[id]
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
        if (chapter && token.type === "heading" && token.depth === 1) titleCount++
        if (token.type !== "link") return
        if (chapter && /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(token.href) && !/^(?:https?:\/\/|mailto:)/i.test(token.href)) {
          throw new Error("Use a relative link or a full web address in "+file+": "+token.href)
        }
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
        } else if (allPages.has(target)) {
          token.href = allPages.get(target) + ".html" + hash
          if (hash) fragments.push([file, token.href])
        } else {
          if (chapter && (target.startsWith("../") || (target.startsWith("docs/book/") && target.endsWith(".md")))) {
            throw new Error("Unknown book link in "+file+": "+token.href)
          }
          token.href = url(target,hash)
          // Keep the label and inline code when the source revision is unknown.
          if (chapter && !book.tracked) token.type = "text"
        }
      },
    })
    const text = chapter ? chapter.source : fs.readFileSync(path.join(repo, file), "utf8")
    const plain = file.endsWith(".txt")
    const notice = plain ? previewNotice : ""
    const extra = slug === "agents" ? `\n[Whole programs and agent effort in plain text](benchmarks.txt) · [Coding agent trials](${origin}benchmarks/#agents)\n` : ""
    if (plain) saveText(file, addPreviewNotice(text, notice) + extra)
    // Keep source sections and code samples available for the interactive guides.
    const tokens = md.lexer(text + extra)
    if (chapter) {
      const headings = tokens.filter(token => token.type === "heading" && token.depth === 1)
      if (headings.length !== 1 || !headings[0].text.trim()) throw new Error("Use one chapter title in "+file)
    }
    md.walkTokens(tokens, md.defaults.walkTokens)
    if (chapter && titleCount !== 1) throw new Error("Use one chapter title in "+file)
    const sections = []
    for (const token of chapter ? captionListings(tokens) : tokens) {
      // The JavaScript example shares a heading with the flame graph in examples/README.md.
      if (slug === 'examples' && token.type === 'paragraph' && token.tokens.some(t=>t.href===sources.blob+'/examples/web_counter.qq')) {
        sections.push({id:'counter', title:'Call qq from JavaScript', head:'', tokens:[]})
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
    const toc = sections.filter(({depth}) => depth === 2).map(({id, title}) => ({id, title}))
    const body = sections.map(section => {
      section.body = md.parser(section.tokens)
      return section.head + section.body
    }).join("")
    if (chapter) Object.assign(chapter,{title,toc})
    return { file, slug, title, body, toc, sections, notice, chapter }
  })
  for (const [file, href] of fragments) {
    if (!anchors.has(decodeURI(href))) throw new Error(`Broken link in ${file}: ${href}`)
  }
  result.push({slug:"guide",notice:previewNotice})
  return result
}

module.exports = { docs }
