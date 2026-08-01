import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseCourseLeafMajorMinorDirectory } from '../scripts/lib/courseleaf-major-minor-directory'

test('UConn official Undergraduate Programs page closes its full Majors and Minors denominator',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/uconn/undergraduate-programs.html'),'utf8')
  const rows=parseCourseLeafMajorMinorDirectory(html,'https://catalog.uconn.edu/undergraduate/programs/')
  const audit=JSON.parse(await readFile(resolve(process.cwd(),'docs/uconn-undergraduate-catalog-audit.json'),'utf8')) as {status:string;discoveredCount:number;verifiedCount:number;excludedCount:number;unresolvedCount:number}
  assert.equal(rows.length,audit.discoveredCount)
  assert.equal(audit.discoveredCount,audit.verifiedCount+audit.excludedCount+audit.unresolvedCount)
  assert.ok(rows.some(row=>row.name==='Digital Media Design (BA)'&&row.kind==='major'))
  assert.ok(rows.some(row=>row.name==='Accounting Minor'&&row.kind==='minor'))
  assert.ok(audit.verifiedCount>100)
  assert.ok(audit.excludedCount>100)
  assert.equal(audit.unresolvedCount,0)
  assert.equal(audit.status,'complete')
})
