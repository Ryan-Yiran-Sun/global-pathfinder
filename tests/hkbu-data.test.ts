import test from 'node:test'
import assert from 'node:assert/strict'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForSchool, programCostCoverageForSchool } from '../src/data/programCosts'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-hong-kong-1'
test('HKBU closes all 88 route identities without flattening applicant audiences',()=>{
  const programs=programIdentitiesForSchool(schoolId)
  assert.equal(programs.length,88)
  assert.equal(programs.filter(program=>/Senior Year/i.test(program.officialName)).length,44)
  assert.equal(programs.filter(program=>/内地高考生/i.test(program.officialName)).length,22)
  const fees=programCostCoverageForSchool(schoolId)
  assert.equal(fees?.status,'complete');assert.equal(fees?.evidenceCount,88);assert.equal(fees?.unresolvedCount,0)
  const feeRows=costEvidenceForSchool(schoolId)
  assert.equal(feeRows.filter(row=>row.status==='verified-fixed'&&row.max===190000).length,44)
  assert.equal(feeRows.filter(row=>row.status==='not-applicable').length,44)
  const requirements=programRequirementCoverageForSchool(schoolId)
  assert.equal(requirements?.status,'complete');assert.equal(requirements?.applicableProgramCount,44);assert.equal(requirements?.notApplicableProgramCount,44);assert.equal(requirements?.evidenceCount,264);assert.equal(requirements?.unresolvedCount,0)
})

test('HKBU retains route-specific language, dates and portfolio evidence',()=>{
  const programs=programIdentitiesForSchool(schoolId)
  const international=programs.find(program=>program.officialName==='Bachelor of Communication (Hons) in Game Design and Animation (Year 1)')!
  const mainland=programs.find(program=>/\u6e38戏设计与动画/.test(program.officialName))!
  const senior=programs.find(program=>/Game Design and Animation \(Senior Year\)/.test(program.officialName))!
  const internationalRows=requirementEvidenceForProgramIdentity(schoolId,international)
  assert.equal(internationalRows.length,5)
  assert.ok(internationalRows.some(row=>row.field==='language'&&/IELTS Academic 6\.0/.test(row.detail)))
  assert.ok(internationalRows.some(row=>row.field==='portfolio-interview'&&row.status==='verified-applicable'&&/digital portfolio/i.test(row.detail)))
  assert.ok(internationalRows.some(row=>row.field==='application-rounds'&&/16 November/.test(row.detail)))
  const mainlandRows=requirementEvidenceForProgramIdentity(schoolId,mainland)
  assert.equal(mainlandRows.length,5)
  assert.ok(mainlandRows.some(row=>row.field==='academic'&&/高考/.test(row.rawStatement)&&/110/.test(row.detail)))
  assert.ok(mainlandRows.some(row=>row.field==='application-rounds'&&/11 June/.test(row.detail)))
  const seniorRows=requirementEvidenceForProgramIdentity(schoolId,senior)
  assert.equal(seniorRows.length,1);assert.equal(seniorRows[0].status,'verified-not-applicable')
})
