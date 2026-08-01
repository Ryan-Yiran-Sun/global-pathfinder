import test from 'node:test'
import assert from 'node:assert/strict'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForSchool, programCostCoverageForSchool } from '../src/data/programCosts'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

test('HKU complete catalogue has an exact fee state and five application fields per identity',()=>{
  const programs=programIdentitiesForSchool('hku')
  assert.equal(programs.length,136)
  const fees=programCostCoverageForSchool('hku')
  assert.equal(fees?.status,'complete');assert.equal(fees?.evidenceCount,136);assert.equal(fees?.unresolvedCount,0)
  assert.equal(costEvidenceForSchool('hku').length,136)
  const requirements=programRequirementCoverageForSchool('hku')
  assert.equal(requirements?.status,'complete');assert.equal(requirements?.evidenceCount,680);assert.equal(requirements?.unresolvedCount,0)
  for(const program of programs){
    const rows=requirementEvidenceForProgramIdentity('hku',program)
    assert.equal(rows.length,5)
    assert.ok(rows.some(row=>row.field==='language'&&row.status==='verified-applicable'&&/IELTS Academic 6\.5/.test(row.detail)))
    assert.ok(rows.some(row=>row.field==='application-rounds'&&row.status==='verified-applicable'&&/21 August 2026/.test(row.detail)))
  }
})

test('HKU fee mapping preserves STEM/non-STEM categories and does not flatten collaborative fees',()=>{
  const fees=costEvidenceForSchool('hku')
  assert.equal(fees.find(row=>row.officialName==='Bachelor of Laws')?.max,224000)
  assert.equal(fees.find(row=>row.officialName==='Bachelor of Engineering in Mechanical Engineering')?.max,249000)
  assert.equal(fees.find(row=>row.officialName==='HKU-University of California, Berkeley Dual Degree Programme')?.status,'official-not-published')
})
