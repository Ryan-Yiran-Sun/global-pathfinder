import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { classifyHanFinder, type HanFinderPayload } from '../scripts/adapters/han-undergraduate-catalog'

test('HAN official Finder closes every structured course level',async()=>{
  const payload=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/han-coursefinder-data.json'),'utf8')) as HanFinderPayload
  const {verified,excluded}=classifyHanFinder(payload)
  assert.equal(payload.results.length,487)
  assert.equal(new Set(payload.results.map(row=>row.url)).size,487)
  assert.equal(verified.length,110)
  assert.equal(excluded.length,377)
  assert.ok(verified.every(row=>row.meta.some(item=>item.icon==='diploma'&&item.label==='Hbo')))
  assert.ok(excluded.every(row=>!row.meta.some(item=>item.icon==='diploma'&&item.label==='Hbo')))
  assert.ok(verified.some(row=>row.name==='Communication (studietaal Engels)'&&row.url.includes('/communication/voltijd/')))
})
