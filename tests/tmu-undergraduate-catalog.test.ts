import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { classifyTmuDirectory } from '../scripts/adapters/tmu-undergraduate-catalog'

test('TMU official AEM JSON closes every undergraduate directory row',async()=>{
  const payload=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/tmu-undergraduate-directory.json'),'utf8'))
  const result=classifyTmuDirectory(payload)
  assert.equal(payload.totalMatches,70)
  assert.equal(result.verified.length+result.excluded.length,70)
  assert.ok(result.verified.some(row=>row.title.includes('Journalism')))
  assert.ok(result.verified.some(row=>row.tags.some(tag=>tag.tagTitle==='Co-op Available')))
})
