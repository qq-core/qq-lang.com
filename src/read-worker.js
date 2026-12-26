function readSpans(sites = []) {
  const spans = []
  for (const {start,at,value,symbol,sourceValue} of sites) {
    const word = sourceValue ?? (symbol ? value : '')
    if (word && value) spans.push([start,start+word.length,at,at+value.length])
  }
  return spans.sort((a,b)=>a[0]-b[0])
}

if (typeof self === 'undefined') module.exports = readSpans
else {
  let reader
  self.onmessage = async ({data:{id,source,style,words,bytes}}) => {
    try {
      reader ??= module.exports.makeReader(bytes, {linesOnly:!words})
      const project = await reader
      const {text,lines,mixed,paused,sites} = project(source,style)
      self.postMessage({id,text:text.trimEnd(),lines,mixed,paused,words:words ? readSpans(sites) : undefined})
    } catch {
      reader = null
      self.postMessage({id,unavailable:true})
    }
  }
}
