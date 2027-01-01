if(typeof module!=='undefined')module.exports=sourceLines

// Keep newlines for copying. A final newline doesn't start another row.
function sourceLines(markup) {
  const lines = markup.split('\n')
  return lines.map((line,i) => line || i < lines.length - 1 ? '<span>'+line+'</span>' : '').join('\n')
}
