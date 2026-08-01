import test from 'node:test'
import assert from 'node:assert/strict'
import { costEvidenceForProgramUrl, programCostCoverageForSchool } from '../src/data/programCosts'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-japan-2'

test('Osaka 2027 official admissions denominator closes 50 selectable entry directions',()=>{
  const coverage=programCatalogCoverageForSchool(schoolId)!
  const programs=programIdentitiesForSchool(schoolId)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,54)
  assert.equal(coverage.verifiedCount,50)
  assert.equal(coverage.excludedCount,4)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(programs.length,50)
  assert.equal(programs.filter(program=>program.officialName.startsWith('Foreign Studies — ')).length,25)
  assert.ok(programs.some(program=>program.officialName==='Biological Sciences — Life Science Course'))
  assert.ok(programs.some(program=>program.officialName==='Information and Computer Sciences'))
  assert.ok(programs.every(program=>!program.officialName.includes('later-year')))
})

test('Osaka maps the official undergraduate fee row to every exact direction',()=>{
  const coverage=programCostCoverageForSchool(schoolId)!
  const programs=programIdentitiesForSchool(schoolId)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,50)
  assert.equal(coverage.evidenceCount,50)
  assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){
    const fee=costEvidenceForProgramUrl(schoolId,program.programUrl)!
    assert.equal(fee.currency,'JPY')
    assert.equal(fee.max,535800)
    assert.match(fee.feeBasis,/282,000/)
    assert.match(fee.feeBasis,/17,000/)
  }
})

test('Osaka 2027 fields preserve private-international scope, examinations and exact dates',()=>{
  const programs=programIdentitiesForSchool(schoolId)
  const coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,50)
  assert.equal(coverage.evidenceCount,250)
  assert.equal(coverage.unresolvedCount,0)
  for(const program of programs)assert.equal(requirementEvidenceForProgramIdentity(schoolId,program).length,5)
  const math=programs.find(program=>program.officialName==='Mathematics')!
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,math).some(record=>record.field==='academic'&&/not listed for the 2027 privately financed/.test(record.detail)))
  const engineering=programs.find(program=>program.officialName==='Electronic and Information Engineering')!
  const engineeringEvidence=requirementEvidenceForProgramIdentity(schoolId,engineering)
  assert.ok(engineeringEvidence.some(record=>record.field==='subject-prerequisites'&&/Physics and Chemistry/.test(record.detail)))
  assert.ok(engineeringEvidence.some(record=>record.field==='language'&&/DI 8404/.test(record.detail)))
  assert.ok(engineeringEvidence.some(record=>record.field==='application-rounds'&&/4 January to 8 January 2027/.test(record.detail)))
  const foreign=programs.find(program=>program.officialName==='Foreign Studies — Japanese')!
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,foreign).some(record=>record.field==='language'&&/does not require TOEFL/.test(record.detail)))
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,foreign).some(record=>record.field==='portfolio-interview'&&/not used to decide admission/.test(record.detail)))
})
