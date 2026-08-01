import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseEpflBachelorPrograms } from '../scripts/lib/epfl-catalog-reconciliation'

test('EPFL official Bachelor page retains all 13 exact programme identities',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/epfl/bachelors-programs.html'),'utf8')
  const rows=parseEpflBachelorPrograms(html,'https://www.epfl.ch/education/bachelor/programs/')
  assert.equal(rows.length,13)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,13)
  assert.ok(rows.some(row=>row.officialName==='Communication Systems'))
  assert.ok(rows.some(row=>row.officialName==='Computer Science'))
})
