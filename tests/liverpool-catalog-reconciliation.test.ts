import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseLiverpoolUndergraduateCards } from '../scripts/lib/liverpool-catalog-reconciliation'

test('Liverpool official Undergraduate A-Z reconciles all 252 cards',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/liverpool/undergraduate-courses.html'),'utf8')
  const rows=parseLiverpoolUndergraduateCards(html,'https://www.liverpool.ac.uk/courses/undergraduate')
  assert.equal(rows.length,252)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,252)
  assert.ok(rows.some(row=>row.officialName==='Accounting and Finance'&&row.degreeType==='BSc (Hons)'&&row.ucasCode==='N400'))
  assert.ok(rows.some(row=>row.officialName==='Master of Architecture'&&row.degreeType==='MArch'))
})
