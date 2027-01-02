const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const count = n=>n.toLocaleString('en-GB')
const measures = [
  ['Source tokens',a=>count(a.sourceTokens)],['Elapsed time (s)',a=>count(a.wallSeconds)],
  ['Failed / total commands',a=>a.failedCommands+' / '+a.commands],['Turns',a=>count(a.turns)],
  ['Turns before coding',a=>count(a.discoveryTurns)],['Uncached input tokens',a=>count(a.inputTokens)],
  ['Cache read tokens',a=>count(a.cacheReadTokens)],['Output tokens',a=>count(a.outputTokens)],
  ['Total agent tokens',a=>count(a.inputTokens+a.cacheReadTokens+a.outputTokens)]
]
const sum = arms=>Object.fromEntries(Object.keys(arms[0]).filter(k=>Number.isSafeInteger(arms[0][k]))
  .map(k=>[k,arms.reduce((n,a)=>n+a[k],0)]))
function runtime(a) {
  const sum = Object.values(a.runtimeOpsMedianMs).reduce((n,t)=>n+t,0)
  const rounds = a.runtimeRoundsMs.toSorted((a,b)=>a-b)
  return [sum,rounds[0],rounds.at(-1)].map(t=>t.toFixed(2))
}

async function effort(section, names, arms, report) {
  const table = section.getByRole('table',{name:'Agent effort',exact:true})
  assert.deepEqual(await table.locator('thead th').allTextContents(),['Measure',...names])
  assert.deepEqual(await table.locator('tbody th').allTextContents(),measures.map(([name])=>name))
  assert.deepEqual(await table.locator('tbody td').allTextContents(),measures.flatMap(([,value])=>arms.map(value)))
  const title = await section.locator('summary').textContent()
  const rows = arms.map((arm,i)=>[names[i],...measures.map(([,value])=>value(arm).replaceAll(',',''))])
  const header = [names.includes('Total')?'Task':'Language',...measures.map(([name])=>name)]
  const block = [header,...rows].map(row=>row.join('\t')).join('\n')
  assert(report.includes(title+' · Agent effort\n'+block+'\n\n'),title)
}

async function checkRuntime(section, names, arms) {
  const table = section.getByRole('table',{name:'Program runtime',exact:true})
  assert.deepEqual((await table.locator('thead th').allTextContents()).slice(1),
    ['Sum of medians (ms)','Min round (ms)','Max round (ms)'])
  assert.deepEqual(await table.locator('tbody th').allTextContents(),names)
  assert.deepEqual(await table.locator('tbody td').allTextContents(),arms.flatMap(runtime))
}

module.exports = async function agentTrials(page, output) {
  await page.locator('#agent-method').waitFor()
  const report = fs.readFileSync(path.join(output,'benchmarks.txt'),'utf8')
  const {method:trialMethod,versions,trials} = JSON.parse(fs.readFileSync(path.join(output,'trials.json'),'utf8'))
  for (const {arms} of trials) for (const a of arms) {
    assert.equal(a.uncachedInputTokens,a.inputTokens)
    assert.equal(a.totalTokens,a.inputTokens+a.cacheReadTokens+a.outputTokens)
  }
  assert.match(trialMethod.agentTokens,/uncached input, cache reads and output/)
  assert(report.includes(trialMethod.agentTokens))
  assert.equal(await page.getByText(trialMethod.agentTokens).count(),1)
  const notes = await page.locator('#agent-method p').allTextContents()
  assert.deepEqual(trials.map(t=>t.qqVersion),['0.8.24','0.8.24','0.8.25'])
  assert.equal(notes[0],`The trials used qq v0.8.24 and v0.8.25, Rust ${versions.rust}, Go ${versions.go} and Blood v${versions.blood} (${versions.bloodCommit}).`)
  assert.deepEqual(notes.slice(1),[trialMethod.setup,trialMethod.runtime,trialMethod.build])
  assert.match(trialMethod.runtime,/five times.*median time.*whole rounds/)
  assert(report.includes(trialMethod.sourceTokens))
  assert(report.includes(notes.join('\n\n')))
  assert.match(await page.getByText('builds passed the reported acceptance tests',{exact:false}).textContent(),
    new RegExp(`All ${trials.flatMap(t=>t.arms).length} builds passed`))

  const languages = ['qq','Rust','Go','Blood']
  const primary = trials.map(t=>t.arms.filter(a=>a.id!=='qq_skill'))
  const totals = page.locator('details:has(> #totals)')
  await totals.locator('summary').click()
  assert.equal(await totals.locator('p').textContent(),trialMethod.scope)
  await effort(totals,languages,languages.map((_,i)=>sum(primary.map(arms=>arms[i]))),report)
  for (const [i,trial] of trials.entries()) {
    const section = page.locator('details:has(> #trial-'+trial.id+')')
    await section.locator('summary').click()
    const context = [trial.workload,trial.scopeNote]
    const setup = await section.locator('p').last().textContent()
    assert(setup.startsWith('qq '+trial.qqVersion+' at '+trial.qqCommit+'. '))
    assert(report.includes(trial.task+' '+setup+'\n'))
    assert(report.includes(trial.scopeNote+'\n'))
    for (const name of trial.rustCrates) assert(setup.includes(name))
    assert.deepEqual(await section.locator('p').allTextContents(),[...context,setup])
    await effort(section,languages,primary[i],report)
    await checkRuntime(section,languages,primary[i])
    const rows = primary[i].map((arm,j)=>[languages[j],...runtime(arm)].join('\t'))
    assert(report.includes(trial.name+' · Program runtime\nProgram\tSum of medians (ms)\tMin round (ms)\tMax round (ms)\n'+rows.join('\n')))
  }
  const skill = page.locator('details:has(> #skill-runs)')
  const skillRuns = trials.map(t=>t.arms.find(a=>a.id==='qq_skill'))
  const names = trials.map(t=>t.name)
  await skill.locator('summary').click()
  await effort(skill,[...names,'Total'],[...skillRuns,sum(skillRuns)],report)
  await checkRuntime(skill,names,skillRuns)

  const method = report.split('\njob\t',1)[0]
  assert.match(method,/three tasks.*identical output/)
  const sortsNote = method.match(/For reports, (.*radix hybrid.*comparison sorts[.])/)
  assert(sortsNote)
  const overview = page.locator('#programs > p')
  assert(await overview.isVisible())
  const note = await overview.innerText()
  assert(note.includes(sortsNote[1]))
  assert.match(note,/^HTTP logs[.] .*comparison sorts[.] .*parsing the log and writing the report/)
  const sorts = await page.locator('#reports ~ p code').allTextContents()
  assert.deepEqual(sorts,['sort','Vec<uint>','sort_unstable','slices.Sort','list.sort'])
  for (const sort of sorts.slice(2)) assert(method.includes(sort),'Missing latency sort in benchmarks.txt: '+sort)
  const study = page.getByRole('table',{name:'Results across 15 applications',exact:true})
  assert.deepEqual(await study.locator('tbody th').allTextContents(),languages)
  const records = await study.locator('tr').evaluateAll(rows=>rows.map(row=>
    Array.from(row.cells,c=>c.textContent.replaceAll(',','')).join('\t')))
  const applications = report.split('15-application comparison.')[1].split('## Three coding agent trials')[0]
  const findings = await page.getByText('qq used fewer production source tokens').innerText()
  assert(applications.includes([...records,findings].join('\n')))
  const csv = fs.readFileSync(path.join(__dirname,'../data/paired-application-records.csv'),'utf8')
  const [head,...tasks] = csv.trim().split(/\r?\n/).map(line=>line.split(','))
  const guide = head.indexOf('qq_guide_build_turns')
  const turns = tasks.map(row=>Number(row[guide])).sort((a,b)=>a-b)
  const result = applications.split('\n').find(line=>line.startsWith('A second qq group '))
  assert(result?.includes('median of '+turns[Math.floor(turns.length/2)]+' build turns'))
  assert.equal(await page.getByText(result).count(),1)
  const columns = key=>languages.map(lang=>head.indexOf(lang.toLowerCase()+'_'+key))
  for (const [key,measure] of [['build_turns','Build turns'],['output_tokens','Model output tokens'],['source_tokens','Production source tokens']]) {
    const name = measure+' by application'
    const summary = page.getByText(name,{exact:true})
    assert.equal(await summary.count(),1,name)
    const table = page.getByRole('table',{name,exact:true})
    await summary.press('Enter')
    assert.deepEqual(await table.locator('thead th').allTextContents(),['Application',...languages])
    assert.deepEqual(await table.locator('tbody th').allTextContents(),tasks.map(task=>task[0]))
    const indices = columns(key)
    assert.deepEqual(await table.locator('tbody td').allTextContents(),tasks.flatMap(task=>indices.map(i=>count(Number(task[i])))))
    await summary.press('Space')
    assert.equal(await table.count(),0)
  }
  const outputColumns = columns('output_tokens')
  const sums = outputColumns.map(column=>tasks.reduce((sum,task)=>sum+Number(task[column]),0))
  assert.deepEqual(records.slice(1).map(line=>Number(line.split('\t')[3])),sums.map(n=>Math.round(n/tasks.length)))
  const gap = (100*(sums[0]/sums[1]-1)).toFixed(1)+'% higher'
  const scope = await page.getByText(gap,{exact:false}).innerText()
  const [qq,rust] = outputColumns
  const higher = tasks.filter(task=>Number(task[qq])>Number(task[rust])).length
  assert(scope.includes('On '+higher+' of '+tasks.length+' tasks'))
  assert(scope.includes('input tokens and elapsed time') && applications.includes(scope))
  const [,extra] = report.split('### Second qq setup with SKILL.md\n')
  assert(extra)
  for (const [i,arm] of skillRuns.entries()) {
    assert(extra.includes([names[i],...runtime(arm)].join('\t')))
  }
}
