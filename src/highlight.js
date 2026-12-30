const escapeText = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function highlight(s) {
  // HTML discards NUL. Keep its display position for source ranges.
  s = s.replaceAll('\0','\uFFFD')
  let out = '', from = 0
  const tokens = /(\/\/[^\n]*|#[^\n]*)|(\br"[^"]*"?|(?<![\w.])r#+"|f?"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\\n]|\\.)*`?)|\b(as|break|catch|const|continue|defer|elif|else|enum|extern|fail|false|fn|for|if|iface|import|in|match|mut|none|packed|pub|return|struct|test|true|trust|type|uses|while|comptime|move|use|with|pkg|req|ens|inv|alloc|io|mem|mmio|net|panic|state|sync|void|bool|byte|half|word|uint|int|usize|isize|u8|u16|u32|u64|i8|i16|i32|i64|f32|f64|str|bytes|Box|Cell|SyncCell|Arena|Buf|Vec|Fn|OwnedFn|let|var|from|function|func|def|try|except|raise|throw|range|None|nil)\b|\b(0x[\da-fA-F_]+|0b[01_]+|0o[0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?)\b|\b([a-zA-Z_]\w*)(?=\()/g
  let m
  while ((m = tokens.exec(s))) {
    let text = m[0]
    if (m[2] && text.startsWith('r#')) {
      // Only a quote followed by all the opening hashes ends the string.
      const stop = '"' + text.slice(1,-1)
      const close = s.indexOf(stop,tokens.lastIndex)
      tokens.lastIndex = close<0 ? s.length : close+stop.length
      text = s.slice(m.index,tokens.lastIndex)
    }
    const className = m[1]?'com':m[2]?'str':m[3]?'kw':m[4]?'num':'fn'
    const span = '<span class="'+className+'">'
    // Some callers wrap each line separately.
    const value = escapeText(text).replaceAll('\n','</span>\n'+span)
    out += escapeText(s.slice(from,m.index)) + span + value + '</span>'
    from = tokens.lastIndex
  }
  return out + escapeText(s.slice(from))
}
if(typeof module!=='undefined')module.exports=highlight
