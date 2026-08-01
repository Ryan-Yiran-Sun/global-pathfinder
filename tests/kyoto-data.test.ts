import test from 'node:test'
import assert from 'node:assert/strict'
import { costEvidenceForProgramUrl, programCostCoverageForSchool } from '../src/data/programCosts'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

test('Kyoto official faculty table reconciles 22 bachelor directions and two route exclusions',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-japan-1')!
  const programs=programIdentitiesForSchool('catalog-japan-1')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,24)
  assert.equal(coverage.verifiedCount,22)
  assert.equal(coverage.excludedCount,2)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(programs.length,22)
  assert.ok(programs.some(program=>program.officialName==='Informatics and Mathematical Science'))
  assert.ok(programs.some(program=>program.officialName==='Pharmacy (six-year program)'))
  assert.ok(programs.every(program=>!program.officialName.includes('Kyoto iUP')))
  assert.ok(programs.every(program=>!program.officialName.includes('International Course Program of Civil Engineering')))
})

test('Kyoto application fields preserve faculty and route boundaries without invented dates',()=>{
  const schoolId='catalog-japan-1'
  const programs=programIdentitiesForSchool(schoolId)
  const coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,22)
  assert.equal(coverage.evidenceCount,110)
  assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){
    const evidence=requirementEvidenceForProgramIdentity(schoolId,program)
    assert.equal(evidence.length,5)
    assert.ok(evidence.some(record=>record.field==='academic'&&record.status==='verified-applicable'&&/12 years/.test(record.detail)))
    assert.ok(evidence.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'))
    assert.ok(evidence.some(record=>record.field==='portfolio-interview'&&record.status==='official-not-published'))
  }
  const civil=programs.find(program=>program.officialName==='Civil, Environmental, and Resources Engineering')!
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,civil).some(record=>record.field==='language'&&/taught and assessed entirely in English/.test(record.detail)))
  const law=programs.find(program=>program.officialName==='Law')!
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,law).some(record=>record.field==='subject-prerequisites'&&/schools outside Japan/.test(record.detail)))
})

test('Kyoto current undergraduate fee row maps exactly without adding one-time charges',()=>{
  const coverage=programCostCoverageForSchool('catalog-japan-1')!
  const programs=programIdentitiesForSchool('catalog-japan-1')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,22)
  assert.equal(coverage.evidenceCount,22)
  assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){
    const fee=costEvidenceForProgramUrl('catalog-japan-1',program.programUrl)!
    assert.equal(fee.currency,'JPY')
    assert.equal(fee.max,535800)
    assert.match(fee.feeBasis,/282,000/)
    assert.match(fee.feeBasis,/17,000/)
  }
})
