const assert = require('node:assert/strict')

module.exports = async function checkBenchmarkPilot(page) {
  const pilot = page.locator('details:has(> #qq-data)')
  await pilot.locator('summary').press('Enter')
  const download = await pilot.locator('a[download]').evaluate(link=>link.href)
  const response = await page.request.get(download)
  assert(response.ok(),`Pilot receipt returned ${response.status()}`)
  const data = await response.json()
  const source = 'https://github.com/qq-core/qq/blob/'+data.base_revision+'/bench/apps/data/'
  const methods = source+'README.md'
  assert.equal(data.sources['data.qq'],'a2248e10c0123c36d94c4d824ca650a7bc4f0291f8ca1c219f7498f59df9fac4',
    'Check the reader line numbers against the measured data.qq')
  assert.deepEqual(await pilot.locator('a code').allTextContents(),['next_u64','next_span_with_u64'])
  assert.deepEqual(await pilot.locator('a:not([download])').evaluateAll(links=>links.map(a=>a.href)),
    [source+'data.qq#L75-L91',source+'data.qq#L103-L152',methods+'#comparison',methods+'#run'])
  const copy = await pilot.innerText()
  for (const detail of [data.tools.qq,data.receipt.bounds_retained+' bounds checks',
    data.receipt.reachable_trust_count+' reachable',data.workload.invalid.toLocaleString('en-US')+' malformed']) {
    assert(copy.includes(detail),detail)
  }
  assert.deepEqual(await pilot.locator('tbody th').allTextContents(),Object.values(data.labels))
  assert.deepEqual(await pilot.locator('tbody td').allTextContents(),Object.keys(data.labels).flatMap(program=>{
    const {median_ms,iqr_ms,peak_kib} = data.summary[program]
    return [median_ms.toFixed(2),iqr_ms.toFixed(2),peak_kib.toLocaleString('en-US')]
  }))
  assert.deepEqual(data.programs.qq.argv.slice(1,3),['build','--release'])
  assert.match(await pilot.textContent(),/RUSTFLAGS='-C link-arg=-fuse-ld=lld'/)
  await pilot.locator('summary').press('Enter')
  console.log('SITE_QQ_DATA_OK all six rows match the downloadable pilot samples')
}
