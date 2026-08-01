import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseMountAllisonDegreeOptions, parseMountAllisonDirectory } from '../scripts/lib/mount-allison-catalog-reconciliation'

test('Mount Allison official directory publishes 54 unique exact program cards',async()=>{
  const rows=parseMountAllisonDirectory(await readFile(resolve(process.cwd(),'docs/catalog-evidence/mount-allison/programs-and-degrees.html'),'utf8'),'https://mta.ca/academics/programs-and-degrees')
  assert.equal(rows.length,54);assert.equal(new Set(rows.map(row=>row.programUrl)).size,54)
  assert.ok(rows.some(row=>row.officialName==='Screen Studies and Popular Culture'))
})
test('Mount Allison exact page parser retains Degree Options',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/mount-allison/program-pages/001-american-studies.html'),'utf8')
  assert.deepEqual(parseMountAllisonDegreeOptions(html),{title:'American Studies',options:['Bachelor of Arts (BA), major or honours','Minor']})
})
