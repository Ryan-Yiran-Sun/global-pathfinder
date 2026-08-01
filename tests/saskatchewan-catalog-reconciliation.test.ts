import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { classifySaskatchewanProgram, parseSaskatchewanProgramPage, parseSaskatchewanUndergraduateDirectory } from '../scripts/lib/saskatchewan-catalog-reconciliation'

const evidence=(name:string)=>readFile(resolve(process.cwd(),'docs/catalog-evidence/saskatchewan/program-pages',name),'utf8')

test('Saskatchewan official 2026-27 Undergraduate directory exposes 190 rows and 189 unique entry URLs',async()=>{
  const rows=parseSaskatchewanUndergraduateDirectory(await readFile(resolve(process.cwd(),'docs/catalog-evidence/saskatchewan/list-of-programs.html'),'utf8'),'https://programs.usask.ca/programs/list-of-programs.php')
  assert.equal(rows.length,190)
  assert.equal(new Set(rows.map(row=>row.programUrl)).size,189)
  assert.equal(rows.filter(row=>row.programUrl.includes('post-degree-certificate-in-english-as-an-additional-language-education')).length,2)
})

test('Saskatchewan aggregate Biology page expands every exact child, including double honours and the minor',async()=>{
  const page=parseSaskatchewanProgramPage(await evidence('biology.html'),'https://programs.usask.ca/arts-and-science/biology/index.php')
  assert.equal(page.childPrograms.length,6)
  assert.ok(page.childPrograms.some(row=>row.officialName==='Bachelor of Science Honours (B.Sc. Honours) - Biology'))
  assert.ok(page.childPrograms.some(row=>row.officialName==='Biology - Minor'))
})

test('Saskatchewan aggregate parser includes official Program Options after the first list',async()=>{
  const page=parseSaskatchewanProgramPage(await readFile(resolve(process.cwd(),'docs/catalog-evidence/saskatchewan/entry-pages/033-chemical-engineering.html'),'utf8'),'https://programs.usask.ca/engineering/chemical-engineering/index.php')
  assert.equal(page.childPrograms.length,4)
  assert.ok(page.childPrograms.some(row=>row.officialName.includes('Bioprocessing Option')))
})

test('Saskatchewan exact pages distinguish a direct bachelor, a leaf bachelor and a professional doctorate',async()=>{
  const accounting=parseSaskatchewanProgramPage(await evidence('accounting.html'),'https://programs.usask.ca/edwards/accounting/index.php')
  assert.equal(classifySaskatchewanProgram('Accounting',accounting).kind,'bachelor')
  const biology=parseSaskatchewanProgramPage(await evidence('biology-bsc-honours.html'),'https://programs.usask.ca/arts-and-science/biology/bsc-honours-biology.php')
  assert.equal(classifySaskatchewanProgram('Bachelor of Science Honours (B.Sc. Honours) - Biology',biology).kind,'bachelor')
  const medicine=parseSaskatchewanProgramPage(await evidence('medicine.html'),'https://programs.usask.ca/medicine/md/index.php')
  assert.equal(classifySaskatchewanProgram('Medicine',medicine).kind,'exclude')
})

test('Saskatchewan does not promote the post-degree nursing option or Forest Resources certificate to bachelor identities',async()=>{
  const nursing=parseSaskatchewanProgramPage(await evidence('nursing-post-degree.html'),'https://programs.usask.ca/nursing/pdbsn/index.php')
  assert.equal(classifySaskatchewanProgram('Nursing, post-degree',nursing).kind,'exclude')
  const forest=parseSaskatchewanProgramPage(await evidence('forest-resources-certificate.html'),'https://admissions.usask.ca/forest-resources.php')
  assert.equal(classifySaskatchewanProgram('Forest Resources Certificate',forest).kind,'exclude')
})
