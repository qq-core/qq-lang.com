let reader
self.onmessage = async ({data:{id,source,style,bytes}}) => {
  try {
    reader ??= module.exports.makeReader(bytes, {linesOnly:true})
    const project = await reader
    const {text, lines, mixed, paused} = project(source,style)
    self.postMessage({id,text:text.trimEnd(),lines,mixed,paused})
  } catch {
    reader = null
    self.postMessage({id,unavailable:true})
  }
}
