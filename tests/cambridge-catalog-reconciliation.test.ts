import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseCambridge2027Courses } from '../scripts/lib/cambridge-catalog-reconciliation'

test('Cambridge official 2027 directory retains all 32 degree courses',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/cambridge/courses-2027-entry.html'),'utf8')
  const rows=parseCambridge2027Courses(html,'https://www.undergraduate.study.cam.ac.uk/courses')
  assert.equal(rows.length,32)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,32)
  assert.ok(rows.some(row=>row.officialName==='Computer Science, BA (Hons) and MEng'))
  assert.ok(!rows.some(row=>/Foundation Year/.test(row.officialName)))
})
