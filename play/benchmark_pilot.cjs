const assert = require('node:assert/strict')

module.exports = async function checkBenchmarkPilot(page) {
  const pilot = page.locator('#qq-data')
  await pilot.locator('summary').press('Enter')
  const download = await pilot.locator('a[download]').evaluate(link=>link.href)
  const response = await page.request.get(download)
  assert(response.ok(),`Pilot receipt returned ${response.status()}`)
  const data = await response.json()
  assert.equal(await pilot.locator('a:not([download])').getAttribute('href'),
    'https://github.com/qq-core/qq/blob/'+data.base_revision+'/bench/apps/data/README.md#run')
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
