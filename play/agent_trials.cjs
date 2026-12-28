const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const count = n=>n.toLocaleString('en-GB')
const measures = [
  ['Source tokens',a=>count(a.sourceTokens)],['Elapsed time (s)',a=>count(a.wallSeconds)],
  ['Failed / total commands',a=>a.failedCommands+' / '+a.commands],['Turns',a=>count(a.turns)],
  ['Turns before coding',a=>count(a.discoveryTurns)],['Input tokens',a=>count(a.inputTokens)],
  ['Output tokens',a=>count(a.outputTokens)]
]
const sum = arms=>Object.fromEntries(Object.keys(arms[0]).filter(k=>Number.isSafeInteger(arms[0][k]))
  .map(k=>[k,arms.reduce((n,a)=>n+a[k],0)]))
function runtime(a) {
  const [min,median,max] = a.runtimeMs.toSorted((a,b)=>a-b)
  return [median,min,max].map(t=>t.toFixed(1))
}

async function effort(section, names, arms) {
  const table = section.getByRole('table',{name:'Agent effort',exact:true})
  assert.deepEqual(await table.locator('thead th').allTextContents(),['Measure',...names])
  assert.deepEqual(await table.locator('tbody th').allTextContents(),measures.map(([name])=>name))
  assert.deepEqual(await table.locator('tbody td').allTextContents(),measures.flatMap(([,value])=>arms.map(value)))
}

async function checkRuntime(section, names, arms) {
  const table = section.getByRole('table',{name:'Program runtime',exact:true})
  assert.deepEqual(await table.locator('tbody th').allTextContents(),names)
  assert.deepEqual(await table.locator('tbody td').allTextContents(),arms.flatMap(runtime))
}

module.exports = async function agentTrials(page, output) {
  await page.locator('#agent-method').waitFor()
  assert.match(await page.locator('#agent-method').textContent(),/effort settings.*three interleaved runs.*warmup policy.*Only the CSV rules checker report records CPU pinning/s)
  const {trials} = JSON.parse(fs.readFileSync(path.join(output,'trials.json'),'utf8'))
  assert.match(await page.getByText('builds passed the reported acceptance tests',{exact:false}).textContent(),
    new RegExp(`All ${trials.flatMap(t=>t.arms).length} builds passed`))

  const languages = ['qq','Rust','Go','Blood']
  const primary = trials.map(t=>t.arms.filter(a=>a.id!=='qq_skill'))
  const totals = page.locator('#totals')
  await totals.locator('summary').click()
  await effort(totals,languages,languages.map((_,i)=>sum(primary.map(arms=>arms[i]))))
  for (const [i,trial] of trials.entries()) {
    const section = page.locator('#trial-'+trial.id)
    await section.locator('summary').click()
    await effort(section,languages,primary[i])
    await checkRuntime(section,languages,primary[i])
  }
  const skill = page.locator('#skill-runs')
  const skillRuns = trials.map(t=>t.arms.find(a=>a.id==='qq_skill'))
  const names = trials.map(t=>t.name)
  await skill.locator('summary').click()
  await effort(skill,[...names,'Total'],[...skillRuns,sum(skillRuns)])
  await checkRuntime(skill,names,skillRuns)

  const report = fs.readFileSync(path.join(output,'benchmarks.txt'),'utf8')
  const [,extra] = report.split('### Second qq setup with SKILL.md\n')
  assert(extra)
  for (const [i,arm] of skillRuns.entries()) {
    assert(extra.includes([names[i],arm.sourceTokens,arm.wallSeconds].join('\t')+'\t'))
    assert(extra.includes([names[i],...runtime(arm)].join('\t')))
  }
}
