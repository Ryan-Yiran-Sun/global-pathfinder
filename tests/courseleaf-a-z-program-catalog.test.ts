import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseCourseLeafAzUndergraduatePrograms } from '../scripts/lib/courseleaf-a-z-program-catalog'

test('Northeastern complete A-Z index reconciles bachelor awards and every undergraduate-scope non-award page',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/northeastern/catalog-a-z.html'),'utf8')
  const rows=parseCourseLeafAzUndergraduatePrograms(html,'https://catalog.northeastern.edu/azindex/')
  const audit=JSON.parse(await readFile(resolve(process.cwd(),'docs/northeastern-undergraduate-catalog-audit.json'),'utf8')) as {status:string;discoveredCount:number;verifiedCount:number;excludedCount:number;unresolvedCount:number}
  assert.equal(rows.length,audit.discoveredCount)
  assert.equal(audit.discoveredCount,audit.verifiedCount+audit.excludedCount+audit.unresolvedCount)
  assert.ok(audit.verifiedCount>300)
  assert.ok(audit.excludedCount>300)
  assert.equal(audit.unresolvedCount,0)
  assert.equal(audit.status,'complete')
  assert.ok(rows.some(row=>row.name==='Communication and Media Studies, BA (Boston)'&&row.classification==='accepted-bachelor'))
  assert.ok(rows.some(row=>row.name==='Computer Science, BSCS (Oakland)'&&row.classification==='accepted-bachelor'))
  assert.ok(rows.some(row=>row.name==='Accounting'&&row.classification==='excluded-non-bachelor'))
})
