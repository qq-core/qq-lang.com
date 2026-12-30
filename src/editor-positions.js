// Keyboard focus can leave a control under the sticky header or clip its outline.
function revealPlayControl({target}) {
  if (!target.matches(':is(.samples,.pad) :focus-visible') || target.matches(':active')) return
  const nav = document.querySelector('.nav')
  const top = !expanded() && getComputedStyle(nav).position === 'sticky' ? nav.getBoundingClientRect().height : 0
  target.style.scrollMarginTop = Math.ceil(top)+7+'px'
  target.scrollIntoView({block:'nearest',inline:'nearest'})
}

// Read the painted text positions so tabs and fallback glyphs keep their widths.
function revealSourceRange(start, end) {
  const text = document.createTreeWalker(syntax, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let offset = 0, found = false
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

function diagnosticOutput(value,byteColumns) {
  const text = document.createDocumentFragment()
  let end = 0
  for (const location of value.matchAll(/^(main\.qq:(\d+):(\d+)):/gm)) {
    const [, label, row, col] = location
    const link = document.createElement('button')
    link.textContent = label
    link.title = 'Go to this position in the qq source'
    link.onclick = () => {
      const start = sourceOffset(source.value,row,col,byteColumns)
      const word = source.value.slice(start).match(/^\w+|^./u)?.[0] || ''
      source.focus()
      source.setSelectionRange(start, start + word.length)
      source.scrollTop = (row-2) * parseFloat(getComputedStyle(source).lineHeight)
      revealSourceRange(start,start+word.length)
      scrollSource()
    }
    text.append(value.slice(end,location.index),link)
    end = location.index + label.length
  }
  text.append(value.slice(end))
  return text
}

// Ranges use the text node offsets after the syntax colours have been painted.
function textPositions(node) {
  const walker = document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
  const positions = []
  let length = 0
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.length) continue
    positions.push([length,text])
    length += text.length
  }
  return (start,end) => {
    if (start<0 || end>length || start>=end) return
    const [from,first] = positions[after(positions,start)-1]
    const [to,last] = positions[after(positions,end-1)-1]
    const range = document.createRange()
    range.setStart(first,start-from)
    range.setEnd(last,end-to)
    return range
  }
}
function after(positions,offset) {
  let lo = 0, hi = positions.length
  while (lo<hi) {
    const mid = (lo+hi)>>>1
    if (positions[mid][0]<=offset) lo = mid+1
    else hi = mid
  }
  return lo
}
function readingWords(node) {
  const highlights = globalThis.CSS?.highlights
  if (!highlights || typeof Highlight !== 'function') return
  const name = 'reading-word'
  let words = [], locate, active = 0
  function clear() {
    if (active) highlights.delete(name)
    active = 0
  }
  return {
    replace(next = []) {
      clear()
      words = next
      locate = undefined
    },
    select(offset) {
      const next = after(words,offset)
      if (!next || offset>=words[next-1][1]) return clear()
      if (next===active) return
      locate ??= textPositions(node)
      const ranges = []
      // A renderer can print the same source name in several places.
      const start = words[next-1][0]
      for (let i=next-1; i>=0 && words[i][0]===start; i--) {
        const range = locate(words[i][2],words[i][3])
        if (range) ranges.push(range)
      }
      highlights.set(name,new Highlight(...ranges))
      active = next
    }
  }
}
