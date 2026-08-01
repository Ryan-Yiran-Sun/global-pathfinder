import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { classifySyracuseUndergraduate } from '../scripts/adapters/syracuse-undergraduate-catalog'

test('Syracuse official API reconciles every undergraduate row',async()=>{
  const payload=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/next-batch/syracuse-program-api.json'),'utf8'))
  const result=classifySyracuseUndergraduate(payload)
  assert.equal(payload.meta.total_count,496)
  assert.equal(result.undergraduate.length,268)
  assert.equal(result.verified.length,127)
  assert.equal(result.excluded.length,141)
  assert.ok(result.verified.some(row=>row.academic_field==='Television, Radio and Film'&&row.name==='B.S.'))
  assert.ok(result.excluded.some(row=>row.name==='Minor'))
})
