import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseLoughboroughUndergraduateCourses } from '../scripts/lib/loughborough-catalog-reconciliation'

test('Loughborough 2027 undergraduate A-Z has 124 unique course-and-award cards',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/loughborough/undergraduate-courses.html'),'utf8')
  const rows=parseLoughboroughUndergraduateCourses(html,'https://www.lboro.ac.uk/study/undergraduate/courses/')
  assert.equal(rows.length,124)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,124)
  assert.ok(rows.some(row=>row.officialName==='Accounting and Finance'&&row.degreeType==='BSc (Hons)'))
  assert.ok(rows.some(row=>row.officialName==='Aeronautical Engineering'&&row.degreeType==='MEng (Hons)'))
  assert.deepEqual([...new Set(rows.map(row=>row.degreeType))].sort(),['BA (Hons)','BEng (Hons)','BSc (Hons)','LLB (Hons)','MArch (Hons)','MChem (Hons)','MEng (Hons)','MMath (Hons)','MPhys (Hons)','MPlan (Hons)','MSci (Hons)'].sort())
})
