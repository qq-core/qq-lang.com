const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')

const base = path.resolve(__dirname,'..')
const splitRow = /\bqq(?:\s*\(\s*|\s+)(?:direct\b|native\b|c11(?:\s*\+\s*clang)?\b)|\bqq['’]s?\s+(?:direct|native|c11)\b|\bqq[-_](?:direct|native|targets)\b|\bdirectMs\b|--target\s+both\b|\b(?:direct|native)\s+(?:and|vs\.?|versus)\s+(?:native|c11|clang)\b|\bboth\s+qq\s+(?:builds?|backends?)\b/i
const ignored = new Set(['.git','.proof','node_modules','out','preview','public','logs','proof','tmp','__pycache__','.DS_Store'])
const rules = [[splitRow,'Unexpected benchmark label']]
const patternFile = process.env.QQ_SITE_COPY_PATTERN
if (patternFile !== undefined) {
  const pattern = fs.readFileSync(patternFile,'utf8').trim()
  assert(pattern,'Empty copy pattern')
  try { rules.push([new RegExp(pattern,'i'),'Unexpected text']) }
  catch { throw Error('Invalid copy pattern') }
}

function checkCopy(file, text) {
  // Short codes can occur by chance in embedded programs and compressed terrain.
  const copy = text.replace(/(?:;base64,|decodeBytes\(['"]|bytes:['"])[A-Za-z0-9+/]{128,}={0,2}/g,' ')
    .replace(/\\u([a-f\d]{4})|(?:\\x|%)([a-f\d]{2})|&#x([a-f\d]+);|&#(\d+);/gi,
      (_,u,h,x,d)=>String.fromCodePoint(d ? Number(d) : parseInt(u || h || x,16)))
    .replace(/&(?:nbsp|tab|newline);/gi,' ').replace(/&num;/gi,'#').replace(/&hyphen;|[‐‑–]/g,'-')
    .replace(/&(?:lowbar|underbar);/gi,'_').replace(/&period;/gi,'.')
    .replace(/[\u200B-\u200D\uFEFF]/g,'').normalize('NFKC')
  const plain = copy.replace(/<\/?(?:em|strong|b|i|code|span)\b[^>]*>/gi,'')
  for (const [pattern,reason] of rules) {
    const match = pattern.exec(copy) || pattern.exec(plain)
    if (match) throw Error(reason+' in '+file+':'+match.input.slice(0,match.index).split('\n').length)
  }
}

// Check source files and both finished trees, including files written outside save().
module.exports = function checkTree(dir, root, qq, output) {
  if (!output) return walk(dir,root,qq)
  const {previewMessage,checkCheatsheet,cheatsheet,skill} = require('./markdown.cjs')
  const pages = ['guide','agents'].map(slug=>output.offline ? slug+'.html' : path.join(slug,'index.html'))
  const guides = new Set([cheatsheet,'llms.txt',path.normalize(skill),...pages])
  walk(dir,root,qq,(file,text)=>{
    const name = path.relative(dir,file)
    const count = text.split('This preview documents ').length-1
    if (!output.preview && count) throw Error('Preview notice in '+name)
    if (guides.delete(name) && output.preview) {
      assert(count===1 && text.includes(previewMessage),'Expected one preview notice in '+name)
    }
    if (name===cheatsheet) checkCheatsheet(text)
  })
  assert(!guides.size,'Missing guides: '+[...guides].join(', '))
}

function walk(dir, root, qq, check) {
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const name = entry.name
    if (!check && (dir === base && ignored.has(name) || name === '.DS_Store' || name.startsWith('.env'))) continue
    const file = path.join(dir,name)
    const relative = path.relative(base,file)
    checkCopy(relative,name)
    if (entry.isDirectory()) walk(file,root,qq,check)
    else {
      assert(entry.isFile(), 'Expected a regular file at '+relative)
      if (/\.(?:jpe?g|png|ico|woff2?|gz)$/i.test(name)) continue
      if (/\.wasm$/i.test(name)) {
        const mod = new WebAssembly.Module(fs.readFileSync(file))
        for (const entry of WebAssembly.Module.imports(mod)) checkCopy(relative,entry.module+'.'+entry.name)
        for (const entry of WebAssembly.Module.exports(mod)) checkCopy(relative,entry.name)
        continue
      }
      // Read names and text without extracting the downloadable source archive.
      const bytes = /\.zip$/i.test(name) ? execFileSync(qq,['run','-t','interp',path.join(__dirname,'archive.qq'),'--',file],{
        env:{...process.env,QQ_STD:path.join(root,'std')},maxBuffer:5*1024*1024
      }) : fs.readFileSync(file)
      const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes)
      checkCopy(relative,text)
      if (check) check(file,text)
    }
  }
}
