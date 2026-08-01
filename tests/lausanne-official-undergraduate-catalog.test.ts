import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { buildLausanneCatalog, parseLausanneBachelorDirectory, parseLausanneProgramDetail } from '../scripts/adapters/lausanne-official-undergraduate-catalog'

test('UNIL publisher denominator closes exactly 15 official Bachelor links',async()=>{
  const html=await readFile(resolve(process.cwd(),'docs/catalog-evidence/switzerland/lausanne/bachelors-directory.official.html'),'utf8')
  const rows=parseLausanneBachelorDirectory(html)
  assert.equal(rows.length,15)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,15)
  assert.ok(rows.some(row=>row.directoryName==='Biology'))
  assert.ok(rows.some(row=>row.directoryName==='Pharmaceutical Sciences'))
})

test('every UNIL directory identity is closed by an exact Bachelor page',async()=>{
  const root=resolve(process.cwd(),'docs/catalog-evidence/switzerland/lausanne')
  const directory=await readFile(resolve(root,'bachelors-directory.official.html'),'utf8')
  const rows=parseLausanneBachelorDirectory(directory),details=new Map()
  for(const row of rows){const html=await readFile(resolve(root,'programs',`${row.slug}.official.html`),'utf8');details.set(row.programUrl,parseLausanneProgramDetail(html))}
  const catalog=buildLausanneCatalog(rows,details,'2026-07-30')
  assert.equal(catalog.discoveredCount,15)
  assert.equal(catalog.records.length,15)
  assert.equal(catalog.exclusions.length,0)
  assert.equal(catalog.unresolved.length,0)
  assert.equal(catalog.discoveredCount,catalog.records.length+catalog.exclusions.length+catalog.unresolved.length)
  assert.ok(catalog.records.every(record=>record.officialName.startsWith('Bachelor')))
  assert.ok(catalog.records.every(record=>record.note.includes('ECTS')))
})
