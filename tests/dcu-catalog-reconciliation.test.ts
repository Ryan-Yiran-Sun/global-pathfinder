import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseDcuUndergraduateRows } from '../scripts/lib/dcu-catalog-reconciliation'

test('DCU official faculty views expose every undergraduate course card',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/dcu/undergraduate-course-listings.html'),'utf8')
  const rows=parseDcuUndergraduateRows(html,'https://www.dcu.ie/courses')
  assert.equal(rows.length,86)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,85)
  assert.ok(rows.some(row=>row.officialName==='Communication Studies'&&row.school==='School of Communications'))
})
