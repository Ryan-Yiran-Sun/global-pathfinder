import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseGlasgowDegreeAZ } from '../scripts/lib/glasgow-catalog-reconciliation'

test('Glasgow official 2027 Degree programmes A-Z closes all 139 course pages',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/glasgow/2027-degree-programmes-a-z.html'),'utf8')
  const rows=parseGlasgowDegreeAZ(html,'https://www.gla.ac.uk/undergraduate/degrees/')
  assert.equal(rows.length,139)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,139)
  assert.ok(rows.some(row=>row.officialName==='Artificial Intelligence [BSc/MSci]'&&row.degreeType==='BSc/MSci'))
  assert.ok(rows.some(row=>row.officialName==='Veterinary Medicine & Surgery [BVMS]'))
})
