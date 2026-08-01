import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { buildConcordiaCatalog, parseConcordiaDetail, parseConcordiaDirectory } from '../scripts/adapters/concordia-official-undergraduate-catalog'

test('Concordia official directory publishes exactly 164 unique cards',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/canada/concordia/undergraduate-directory.official.html'),'utf8')
  const rows=parseConcordiaDirectory(html)
  assert.equal(rows.length,164)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,164)
  assert.ok(rows.some(row=>row.directoryName==='Accountancy (BComm)'))
  assert.ok(rows.some(row=>row.directoryName==='Game Design'))
})

test('Concordia exact pages close the complete directory with zero unresolved',async()=>{
  const root=resolve(process.cwd(),'docs/catalog-evidence/canada/concordia')
  const rows=parseConcordiaDirectory(await readFile(resolve(root,'undergraduate-directory.official.html'),'utf8'))
  const files=new Set(await readdir(resolve(root,'programs'))),details=new Map()
  for(const row of rows){assert.ok(files.has(`${row.slug}.official.html`));details.set(row.programUrl,parseConcordiaDetail(await readFile(resolve(root,'programs',`${row.slug}.official.html`),'utf8')))}
  const result=buildConcordiaCatalog(rows,details,'2026-07-30')
  assert.equal(result.discoveredCount,164)
  assert.equal(result.discoveredCount,result.records.length+result.exclusions.length+result.unresolved.length)
  assert.equal(result.unresolved.length,0)
  assert.ok(result.records.some(record=>record.officialName==='Accountancy (BComm)'&&record.degreeType.includes('Bachelor of Commerce')))
  assert.ok(result.exclusions.some(item=>item.officialName==='Game Design'&&item.reason.includes('minor')))
})
