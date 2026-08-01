import assert from 'node:assert/strict'
import test from 'node:test'
import { costEvidenceForSchool, programCostCoverageForSchool } from '../src/data/programCosts'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForSchool } from '../src/data/programRequirements'

test('Chiba maps the official undergraduate fee class to every exact programme',()=>{
  const schoolId='catalog-japan-24',programs=programIdentitiesForSchool(schoolId),fees=costEvidenceForSchool(schoolId)
  assert.equal(programs.length,41)
  assert.equal(fees.length,41)
  assert.equal(programCostCoverageForSchool(schoolId)?.status,'complete')
  assert.ok(fees.every(row=>row.currency==='JPY'&&row.min===642960&&row.max===642960&&row.sourceUrl.includes('chiba-u.ac.jp')))
  assert.ok(fees.every(row=>/282,000/.test(row.feeBasis)&&/17,000/.test(row.feeBasis)))
})

test('ICU closes staged fees and all five 2027 ELBA fields for every later-declared major',()=>{
  const schoolId='catalog-japan-15',programs=programIdentitiesForSchool(schoolId),fees=costEvidenceForSchool(schoolId),fields=requirementEvidenceForSchool(schoolId)
  assert.equal(programs.length,31)
  assert.equal(fees.length,31)
  assert.equal(programCostCoverageForSchool(schoolId)?.status,'complete')
  assert.ok(fees.every(row=>row.status==='verified-variable'&&row.min===1521000&&row.max===1599000&&/300,000/.test(row.rawStatement)))
  assert.equal(fields.length,155)
  assert.equal(programRequirementCoverageForSchool(schoolId)?.status,'complete')
  for(const program of programs){
    const rows=fields.filter(row=>row.canonicalProgramKey===program.canonicalProgramKey)
    assert.deepEqual(new Set(rows.map(row=>row.field)),new Set(['academic','subject-prerequisites','language','portfolio-interview','application-rounds']))
    assert.ok(rows.every(row=>row.academicYear.includes('2027')))
  }
  assert.ok(fields.filter(row=>row.field==='language').every(row=>/IELTS 6\.5/.test(row.detail)&&/TOEFL iBT 79/.test(row.detail)))
  assert.ok(fields.filter(row=>row.field==='application-rounds').every(row=>/1 October 2026/.test(row.detail)&&/8 October 2026/.test(row.detail)))
})
