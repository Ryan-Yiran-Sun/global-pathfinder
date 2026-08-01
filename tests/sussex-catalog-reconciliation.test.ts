import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseSussexUndergraduateRows } from '../scripts/lib/sussex-catalog-reconciliation'

test('Sussex official accordion reconciles 375 subject rows to 176 exact courses',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/sussex/undergraduate-courses.html'),'utf8')
  const rows=parseSussexUndergraduateRows(html,'https://www.sussex.ac.uk/study/undergraduate/courses')
  assert.equal(rows.length,375)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,176)
  assert.ok(rows.some(row=>row.officialName==='Media, Arts and Humanities (with a foundation year)'&&row.degreeType==='BA (Hons)'))
  assert.ok(rows.some(row=>row.officialName.includes('Business and Management')&&row.officialName.includes('2027 entry')))
})
