import test from 'node:test'
import assert from 'node:assert/strict'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

test('Tohoku current catalog removes ended FGL intake and adds Gateway College',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-japan-3')!
  const programs=programIdentitiesForSchool('catalog-japan-3')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,28)
  assert.equal(coverage.verifiedCount,25)
  assert.equal(coverage.excludedCount,3)
  assert.equal(programs.length,25)
  assert.ok(programs.some(program=>program.officialName==='Science — Chemistry'))
  assert.ok(programs.some(program=>program.officialName==='Gateway College'&&program.degreeType.includes('English-taught')))
  assert.ok(!programs.some(program=>program.officialName==='Advanced Molecular Chemistry Course'))
  assert.ok(!programs.some(program=>program.officialName==='International Mechanical and Aerospace Engineering Course — Undergraduate'))
  assert.ok(!programs.some(program=>program.officialName==='Applied Marine Biology Course'))
})

test('Tohoku closes five current-cycle application fields and preserves Gateway exact rules',()=>{
  const programs=programIdentitiesForSchool('catalog-japan-3')
  const coverage=programRequirementCoverageForSchool('catalog-japan-3')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,25)
  assert.equal(coverage.evidenceCount,125)
  assert.equal(coverage.unresolvedCount,0)
  const gateway=programs.find(program=>program.officialName==='Gateway College')!
  const records=requirementEvidenceForProgramIdentity('catalog-japan-3',gateway)
  assert.equal(records.length,5)
  assert.ok(records.every(record=>record.status==='verified-applicable'))
  assert.match(records.find(record=>record.field==='academic')?.rawStatement||'',/IB 36\/42/)
  assert.match(records.find(record=>record.field==='language')?.rawStatement||'',/IELTS Academic 6\.0/)
  assert.match(records.find(record=>record.field==='portfolio-interview')?.detail||'',/written examination and interview/)
  assert.match(records.find(record=>record.field==='application-rounds')?.rawStatement||'',/2026-12-15.*2027-01-14/)
  const ordinary=programs.find(program=>program.officialName==='Science — Chemistry')!
  assert.ok(requirementEvidenceForProgramIdentity('catalog-japan-3',ordinary).every(record=>record.status==='official-not-published'))
})

test('Tohoku official undergraduate fee row maps to every exact identity without an average',()=>{
  const programs=programIdentitiesForSchool('catalog-japan-3')
  const coverage=programCostCoverageForSchool('catalog-japan-3')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,28)
  assert.equal(coverage.evidenceCount,25)
  assert.equal(coverage.excludedCount,3)
  assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){
    const fee=costEvidenceForProgramIdentity('catalog-japan-3',program)
    assert.equal(fee?.status,'verified-fixed')
    assert.equal(fee?.currency,'JPY')
    assert.equal(fee?.max,535800)
    assert.match(fee?.rawStatement||'',/Admission Fee 282,000 yen/)
    assert.equal(fee?.sourceUrl,'https://www.tohoku.ac.jp/en/admissions/tuition_fees.html')
  }
})
