import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseLethbridgeUndergraduateDirectory } from '../scripts/lib/lethbridge-catalog-reconciliation'

test('Lethbridge complete official directory closes all 90 cards',async()=>{
  const url='https://www.ulethbridge.ca/future-student/programs'
  const rows=parseLethbridgeUndergraduateDirectory(await readFile(resolve(process.cwd(),'docs/catalog-evidence/lethbridge/undergraduate-programs.html'),'utf8'),url)
  const accepted=rows.filter(row=>row.levels.includes("Bachelor's degree")||row.levels.includes('Combined degrees'))
  const excluded=rows.filter(row=>!accepted.includes(row))
  assert.equal(rows.length,90);assert.equal(accepted.length,87);assert.equal(excluded.length,3)
  assert.deepEqual(excluded.map(row=>row.officialName).sort(),['Accounting (CPA Bridging)','Certificate in Arts and Science','Engineering (Pre-professional transfer program)'].sort())
  assert.ok(rows.some(row=>row.officialName==='Cinema and Media Studies (BA)'&&row.options.includes('Bachelor of Arts (Cinema and Media Studies)')))
  assert.ok(rows.some(row=>row.officialName==='New Media/Management'&&row.programUrl.endsWith('/future-student/new-mediamanagement')))
})
