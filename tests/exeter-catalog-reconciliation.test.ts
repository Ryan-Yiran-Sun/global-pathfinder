import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseExeterUndergraduateCourses } from '../scripts/lib/exeter-catalog-reconciliation'

test('Exeter 2027 undergraduate A-Z reconciles 279 subject rows to 225 exact courses',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/exeter/undergraduate-courses.html'),'utf8')
  const {occurrences,rows}=parseExeterUndergraduateCourses(html,'https://www.exeter.ac.uk/undergraduate-degrees/')
  assert.equal(occurrences.length,279)
  assert.equal(rows.length,225)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,225)
  assert.ok(rows.some(row=>row.officialName==='BSc Accounting and Business'&&row.subjectGroups.includes('Accounting and Finance')&&row.subjectGroups.includes('Business and Management')))
  assert.ok(rows.some(row=>row.officialName==='BA History and International Relations (Cornwall)'))
  assert.ok(rows.some(row=>row.officialName==='Undergraduate MArabic (Master of Arabic and Islamic studies)'))
  assert.ok(rows.some(row=>row.officialName==='Exeter International Foundation'))
})
