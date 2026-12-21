const escapeText = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const tokens = /(\/\/[^\n]*|#[^\n]*)|([fr]?"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\\n]|\\.)*`?)|\b(while|for|as|else|elif|return|continue|break|if|in|let|var|struct|type|test|uses|alloc|mem|io|const|import|from|function|func|def|try|catch|except|raise|throw|range|None|nil|false|true|int|uint|bool|str|byte)\b|\b(0x[0-9a-f]+|\d+)\b|\b([a-zA-Z_]\w*)(?=\()/g
function highlight(s) {
  let out = '', from = 0
  for (const m of s.matchAll(tokens)) {
    const className = m[1]?'com':m[2]?'str':m[3]?'kw':m[4]?'num':'fn'
    out += escapeText(s.slice(from,m.index)) + '<span class="'+ className +'">' + escapeText(m[0]) + '</span>'
    from = m.index + m[0].length
  }
  return out + escapeText(s.slice(from))
}
if(typeof module!=='undefined')module.exports=highlight
