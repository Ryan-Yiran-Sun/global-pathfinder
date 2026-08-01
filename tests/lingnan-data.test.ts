import test from 'node:test'
import assert from 'node:assert/strict'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForSchool, programCostCoverageForSchool } from '../src/data/programCosts'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-hong-kong-2'
test('Lingnan closes all 33 route identities with 25 international-applicable programmes',()=>{
  const programs=programIdentitiesForSchool(schoolId)
  assert.equal(programs.length,33)
  const fees=programCostCoverageForSchool(schoolId)
  assert.equal(fees?.status,'complete');assert.equal(fees?.evidenceCount,33);assert.equal(fees?.unresolvedCount,0)
  const feeRows=costEvidenceForSchool(schoolId)
  assert.equal(feeRows.filter(row=>row.status==='not-applicable').length,8)
  assert.equal(feeRows.filter(row=>row.status==='verified-range').length,4)
  assert.equal(feeRows.filter(row=>row.status==='verified-fixed'&&row.max===175000).length,21)
  const animation=feeRows.find(row=>/Animation and Digital Arts/.test(row.officialName))!
  assert.equal(animation.min,140000);assert.equal(animation.max,175000)
  const requirements=programRequirementCoverageForSchool(schoolId)
  assert.equal(requirements?.status,'complete');assert.equal(requirements?.applicableProgramCount,25);assert.equal(requirements?.notApplicableProgramCount,8);assert.equal(requirements?.evidenceCount,133);assert.equal(requirements?.unresolvedCount,0)
})

test('Lingnan exact routes retain complete field semantics without inventing selection requirements',()=>{
  const programs=programIdentitiesForSchool(schoolId)
  const dataScience=programs.find(program=>/Data Science/.test(program.officialName))!
  const rows=requirementEvidenceForProgramIdentity(schoolId,dataScience)
  assert.equal(rows.length,5)
  assert.equal(rows.find(row=>row.field==='language')?.status,'verified-applicable')
  assert.match(rows.find(row=>row.field==='language')?.detail||'',/TOEFL iBT 79/)
  assert.equal(rows.find(row=>row.field==='subject-prerequisites')?.status,'official-not-published')
  assert.equal(rows.find(row=>row.field==='portfolio-interview')?.status,'official-not-published')
  assert.match(rows.find(row=>row.field==='application-rounds')?.detail||'',/30 June 2026/)
  const localSenior=programs.find(program=>/Creative Media Industries/.test(program.officialName))!
  const localRows=requirementEvidenceForProgramIdentity(schoolId,localSenior)
  assert.equal(localRows.length,1);assert.equal(localRows[0].status,'verified-not-applicable')
})
