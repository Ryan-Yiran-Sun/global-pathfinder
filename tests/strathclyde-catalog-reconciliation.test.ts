import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseStrathclydeUndergraduateCards } from '../scripts/lib/strathclyde-catalog-reconciliation'

test('Strathclyde official course page reconciles all 260 undergraduate-path cards',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/strathclyde/undergraduate-courses.html'),'utf8')
  const rows=parseStrathclydeUndergraduateCards(html,'https://www.strath.ac.uk/courses/undergraduate/')
  assert.equal(rows.length,260)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,260)
  assert.equal(rows.filter(row=>row.isUndergraduate).length,258)
  assert.ok(rows.some(row=>row.officialName==='Aero-Mechanical Engineering (BEng Hons)'&&row.ucasCode==='H420'))
})
