import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseSaintMarysProgramPage, parseSaintMarysProgramsDirectory } from '../scripts/lib/saint-marys-catalog-reconciliation'

test("Saint Mary's official 2026-2027 Programs A-Z exposes 59 exact entries",async()=>{
  const rows=parseSaintMarysProgramsDirectory(await readFile(resolve(process.cwd(),'docs/catalog-evidence/saint-marys/programs-a-z.html'),'utf8'),'https://smu-ca-public.courseleaf.com/undergraduate/programs/')
  assert.equal(rows.length,59)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,59)
  assert.ok(rows.some(row=>row.officialName==='Sports Business'))
})

test("Saint Mary's exact pages distinguish a BCom major from a minor-only page",async()=>{
  const accounting=parseSaintMarysProgramPage(await readFile(resolve(process.cwd(),'docs/catalog-evidence/saint-marys/program-pages/001-accounting.html'),'utf8'))
  assert.equal(accounting.qualifiesAsBachelorIdentity,true)
  assert.deepEqual(accounting.degreeTypes,['Bachelor of Commerce'])
  const archaeology=parseSaintMarysProgramPage(await readFile(resolve(process.cwd(),'docs/catalog-evidence/saint-marys/program-pages/004-archaeology-and-material-culture.html'),'utf8'))
  assert.equal(archaeology.qualifiesAsBachelorIdentity,false)
  assert.match(archaeology.exclusionReason||'',/minor/i)
})
