import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { parseEmlyonBachelorDirectory, parseEssecBachelorDirectory, parseHecBachelorDirectory, parseSkemaUndergraduateDirectory } from '../scripts/lib/france-business-catalog-reconciliation'

test('HEC official bachelor hub reconciles one exact current undergraduate award',async()=>{
  const html=await readFile('docs/requirement-evidence/france-business/hec.html','utf8')
  assert.deepEqual(parseHecBachelorDirectory(html),[{officialName:'Bachelor of Arts and Sciences in Data, Society & Organisations',degreeType:'Bachelor of Arts and Sciences (BaSc)',programUrl:'https://www.hec.edu/en/basc-data-society-organisations'}])
})

test('emlyon official Bachelor directory reconciles its two distinct awards',async()=>{
  const html=await readFile('docs/requirement-evidence/france-business/emlyon-directory.html','utf8')
  const programs=parseEmlyonBachelorDirectory(html)
  assert.equal(programs.length,2)
  assert.deepEqual(programs.map(item=>item.officialName),['Global Bachelor in Business Administration','Bachelor of Science in Data Science for Responsible Business'])
  assert.equal(new Set(programs.map(item=>item.programUrl)).size,2)
})

test('ESSEC official All our bachelors payload consolidates routes into five awards',async()=>{
  const html=await readFile('docs/requirement-evidence/france-business/essec-directory.html','utf8')
  const programs=parseEssecBachelorDirectory(html)
  assert.equal(programs.length,5)
  assert.deepEqual(programs.map(item=>item.officialName),['ESSEC Global BBA','Bachelor ACT','Bachelor HEPTA','BSc in Artificial Intelligence, Data & Management Sciences','International Program in Business Administration (IPBA)'])
  assert.equal(new Set(programs.map(item=>item.programUrl)).size,5)
})

test('SKEMA official comparator reconciles all six undergraduate cards',async()=>{
  const markdown=await readFile('docs/catalog-evidence/skema/programmes.official-render.md','utf8')
  const programs=parseSkemaUndergraduateDirectory(markdown)
  assert.equal(programs.length,6)
  assert.equal(new Set(programs.map(item=>item.programUrl)).size,6)
  assert.ok(programs.some(item=>item.officialName==='Bachelor in Management and Engineering Sciences'))
})

test('staged HEC and emlyon field packages close every fee and requirement slot',async()=>{
  for(const [schoolId,count] of [['catalog-france-1',1],['catalog-france-7',2],['catalog-france-10',6]] as const){
    const catalog=JSON.parse(await readFile(`docs/staging/france-catalog-batch/${schoolId}.catalog-reconciliation.json`,'utf8'))
    const costs=JSON.parse(await readFile(`docs/staging/france-catalog-batch/${schoolId}.cost-reconciliation.json`,'utf8'))
    const requirements=JSON.parse(await readFile(`docs/staging/france-catalog-batch/${schoolId}.requirement-reconciliation.json`,'utf8'))
    assert.equal(catalog.discoveredCount,count)
    assert.equal(catalog.records.length+catalog.exclusions.length+catalog.unresolved.length,count)
    assert.equal(costs.records.length,count)
    assert.equal(costs.unresolved.length,0)
    assert.equal(requirements.records.length,count*5)
    assert.equal(requirements.unresolved.length,0)
    for(const identity of catalog.records){
      assert.equal(costs.records.filter((record:{canonicalProgramKey:string})=>record.canonicalProgramKey===identity.canonicalProgramKey).length,1)
      assert.deepEqual(requirements.records.filter((record:{canonicalProgramKey:string})=>record.canonicalProgramKey===identity.canonicalProgramKey).map((record:{field:string})=>record.field).sort(),['academic','application-rounds','language','portfolio-interview','subject-prerequisites'])
    }
  }
})
