// Convert the compiler's byte or character column to a UTF-16 textarea offset.
function sourceOffset(text,row,col,byteColumns = true) {
  const lines = text.split('\n')
  let offset = lines.slice(0,row-1).reduce((n,line) => n + line.length + 1, 0)
  let remaining = col-1
  for (const ch of lines[row-1] || '') {
    const cp = ch.codePointAt(0)
    const width = !byteColumns || cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4
    if (remaining < width) break
    remaining -= width
    offset += ch.length
  }
  return offset
}

// Read the painted text positions so tabs and fallback glyphs keep their widths.
function selectDiagnostic(source,syntax,row,col,byteColumns,line) {
  const start = sourceOffset(source.value,row,col,byteColumns)
  const word = source.value.slice(start).match(/^\w+|^./u)?.[0] || ''
  const end = start + word.length
  source.setSelectionRange(start,end)
  // Project files paint a span per line without the newlines between them.
  const text = document.createTreeWalker(line || syntax, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = line ? source.value.lastIndexOf('\n',start-1)+1 : 0
  let found = false
  for (let node = text.nextNode(); node; node = text.nextNode()) {
    const next = offset + node.length
    if (!found && start < next) {
      range.setStart(node,start-offset)
      found = true
    }
    if (found && end <= next) {
      range.setEnd(node,end-offset)
      const {left,right} = range.getBoundingClientRect()
      const origin = syntax.getBoundingClientRect().left
      const x = left - origin, width = source.clientWidth
      if (x < source.scrollLeft || right-origin > source.scrollLeft+width) {
        source.scrollLeft = x - Math.max(0,(width-(right-left))/2)
      }
      return
    }
    offset = next
  }
}

// Only locations in editable files can open an editor.
function diagnosticLinks(value,files,visit,preview) {
  const text = document.createDocumentFragment()
  // An older tab can load this script without the list of reference entries.
  const {href,codes,stabilityHref,stabilityCodes} = document.getElementById('out').dataset
  const reference = new Set(codes?.split(' '))
  const stability = new Set(stabilityCodes?.split(' '))
  let end = 0
  const locations = /^((\w+\.qq):(\d+):(\d+))(?:(: error\[)(E\d{3})(?=\]:)|:)/gm
  for (const location of value.matchAll(locations)) {
    const [, label, name, row, col, prefix, code] = location
    if (!files.includes(name)) continue
    if (!end) preview?.(name,row)
    const link = document.createElement('button')
    link.textContent = label
    link.title = 'Go to this position in the qq source'
    link.onclick = () => visit(name,row,col)
    text.append(value.slice(end,location.index),link)
    end = location.index + label.length
    const page = reference.has(code) ? href : stability.has(code) ? stabilityHref : null
    if (!page) continue
    const help = document.createElement('a')
    help.textContent = code
    help.href = page+'#'+code
    help.target = '_blank'
    help.rel = 'noopener'
    help.setAttribute('aria-label',help.title='Explain '+code+' in a new tab')
    text.append(prefix,help)
    end += prefix.length + code.length
  }
  text.append(value.slice(end))
  return text
}
