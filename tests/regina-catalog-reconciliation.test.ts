import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { isReginaBachelorProgram, parseReginaCollaborativeNursingPage, parseReginaProgramDirectory, parseReginaProgramPage } from '../scripts/lib/regina-catalog-reconciliation'

test('Regina complete official directory closes all 300 typed program cards',async()=>{
  const rows=parseReginaProgramDirectory(await readFile(resolve(process.cwd(),'docs/catalog-evidence/regina/academic-programs.html'),'utf8'),'https://www.uregina.ca/academics/programs/index.html')
  assert.equal(rows.length,300)
  assert.equal(rows.filter(row=>row.classes.includes('type-bachelor-s-degree')).length,91)
  assert.equal(new Set(rows.filter(row=>row.classes.includes('type-bachelor-s-degree')).map(row=>row.programUrl)).size,91)
  assert.ok(rows.some(row=>row.officialName==='Journalism, News Media, and Communication'&&row.programType==="Bachelor's Degree"))
})

test('Regina exact page parser keeps printed bachelor programs and rejects after-degree variants',async()=>{
  const page=parseReginaProgramPage(await readFile(resolve(process.cwd(),'docs/catalog-evidence/regina/program-pages/001-accounting.html'),'utf8'))
  assert.equal(page.title,'Accounting')
  assert.deepEqual(page.printedPrograms,['Bachelor of Business Administration (BBA) with a Major in Accounting'])
  assert.ok(page.printedPrograms.every(isReginaBachelorProgram))
  assert.equal(isReginaBachelorProgram('Bachelor of Education Arts Education Elementary After Degree (BEAD)'),false)
})

test('Regina collaborative nursing parser distinguishes the maintained bilingual page',async()=>{
  const page=parseReginaCollaborativeNursingPage(await readFile(resolve(process.cwd(),'docs/catalog-evidence/regina/program-pages/078-saskatchewan-collaborative-bachelor-of-science-in-nursing-scbscn-bilingual-option-maintained.html'),'utf8'),true)
  assert.equal(page.title,'Saskatchewan Collaborative Bachelor of Science in Nursing (SCBScN) – Bilingual Option')
})
