import test from 'node:test'
import assert from 'node:assert/strict'
import { costEvidenceForProgramUrl, programCostCoverageForSchool } from '../src/data/programCosts'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-japan-11'

test('Hitotsubashi current undergraduate denominator includes all five faculties',()=>{
  const coverage=programCatalogCoverageForSchool(schoolId)!
  const programs=programIdentitiesForSchool(schoolId)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,5)
  assert.equal(coverage.verifiedCount,5)
  assert.equal(coverage.excludedCount,0)
  assert.equal(programs.length,5)
  assert.ok(programs.some(program=>program.officialName==='Faculty of Social Data Science'))
  assert.ok(programs.some(program=>program.officialName==='Faculty of Commerce and Management'))
})

test('Hitotsubashi maps the official undergraduate fee table to every faculty',()=>{
  const coverage=programCostCoverageForSchool(schoolId)!
  const programs=programIdentitiesForSchool(schoolId)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,5)
  assert.equal(coverage.evidenceCount,5)
  assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){
    const fee=costEvidenceForProgramUrl(schoolId,program.programUrl)!
    assert.equal(fee.currency,'JPY')
    assert.equal(fee.max,642960)
    assert.match(fee.feeBasis,/282,000/)
    assert.match(fee.feeBasis,/924,960/)
  }
})

test('Hitotsubashi 2027 field ledger preserves official publication boundaries',()=>{
  const programs=programIdentitiesForSchool(schoolId)
  const coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,5)
  assert.equal(coverage.evidenceCount,25)
  assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){
    const evidence=requirementEvidenceForProgramIdentity(schoolId,program)
    assert.equal(evidence.length,5)
    assert.ok(evidence.some(record=>record.field==='academic'&&record.status==='verified-applicable'))
    assert.ok(evidence.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&/late September|late October/.test(record.detail)))
    assert.ok(evidence.filter(record=>record.status==='official-not-published').every(record=>record.sourceUrl.includes('guidelines')))
  }
  const economics=programs.find(program=>program.officialName==='Faculty of Economics')!
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,economics).some(record=>record.field==='application-rounds'&&/second-term route is limited/.test(record.detail)))
})
