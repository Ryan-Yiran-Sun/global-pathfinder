import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseSfuUndergraduatePrograms } from '../scripts/lib/sfu-catalog-reconciliation'

test('SFU official undergraduate A-Z exposes 207 unique exact program routes',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-platform-evidence/pages/b73ba28932140f5b662940792a956e81c8c0fab8.html'),'utf8')
  const rows=parseSfuUndergraduatePrograms(html,'https://www.sfu.ca/students/admission/programs/a-z.html')
  assert.equal(rows.length,207)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,207)
  assert.ok(rows.some(row=>row.officialName==='Accounting (Business)'&&row.programUrl.endsWith('/students/admission/programs/a-z/a/accounting.html')))
  assert.ok(rows.some(row=>row.officialName==='Data Science in Physics Certificate'))
  assert.equal(rows.filter(row=>/\bCertificate$/i.test(row.officialName)).length,2)
  assert.equal(rows.filter(row=>row.officialName==='Gender, Sexuality, and Women').length,2)
})
