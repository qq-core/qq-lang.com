const fs = require("node:fs")
const path = require("node:path")
const { Marked } = require("marked")

const highlight = require("./highlight.js")

const pages = new Map([
  ["SPEC.md", "reference"],
  ["STABILITY.md", "stability"],
  ["CONTRIBUTING.md", "contributing"],
  ["examples/README.md", "examples"],
  ["bench/links/README.md", "links"],
  ["ai.txt", "guide"],
  ["llms.txt", "agents"],
  ["editors/vscode/README.md", "editor"],
])

function docs(repo, github, save) {
  const url = (file, hash = "") => {
    const folder = fs.statSync(path.join(repo, file)).isDirectory()
    return github + (folder ? "/tree/" : "/blob/") + "main/" + file + hash
  }
  const anchors = new Set(), fragments = []
  const result = Array.from(pages, ([file, slug]) => {
    const toc = []
    let title
    const md = new Marked({
      renderer: {
        code({text, lang}) {
          if (lang !== 'qq') return false
          return '<pre><code>' + highlight(text) + '</code></pre>'
        },
        heading({ depth, tokens }) {
          const label = this.parser.parseInline(tokens, this.parser.textRenderer)
          const base = label.toLowerCase().replace(/<[^>]+>|[^\p{L}\p{N}_ -]/gu, "").replaceAll(" ", "-")
          let id = base
          for (let i = 1; anchors.has(slug + ".html#" + id); i++) id = base + "-" + i
          anchors.add(slug + ".html#" + id)
          if (depth === 1) title = label
          if (depth === 2) toc.push({ id, title: label })
          return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`
        },
      },
      walkTokens(token) {
        if (token.type !== "link" || /^(?:[a-z]+:|\/\/)/i.test(token.href)) return
        const [relative, hash = ""] = token.href.split(/(#.*)/)
        if (token.href === "benchmarks.txt") return
        const target = relative ? path.posix.join(path.posix.dirname(file), relative) : file
        if (pages.has(target)) {
          token.href = pages.get(target) + ".html" + hash
          if (hash) fragments.push([file, token.href])
        } else token.href = url(target,hash)
      },
    })
    const text = fs.readFileSync(path.join(repo, file), "utf8")
    const extra = slug === "agents" ? "\n[Whole-program benchmarks in qq, Rust, Go and Python](benchmarks.txt)\n" : ""
    const body = md.parse(text + extra)
    if (file.endsWith(".txt")) {
      const raw = text.replace(/(\[[^\]\n]+\]\()([\w./-]+)(#[^)]*)?\)/g,
        (_, prefix, target, hash) => prefix + url(target, hash) + ")")
      save(file, raw + extra)
    }
    return { slug, title, body, toc }
  })
  for (const [file, href] of fragments) {
    if (!anchors.has(decodeURI(href))) throw new Error(`Broken link in ${file}: ${href}`)
  }
  return result
}

module.exports = { docs }
