import assert from 'node:assert/strict'
import test from 'node:test'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

test('UTokyo official two-stage hierarchy closes every exact Senior Division bachelor direction',()=>{
  const schoolId='catalog-japan-0'
  const catalog=programCatalogCoverageForSchool(schoolId)
  const identities=programIdentitiesForSchool(schoolId)
  assert.equal(catalog?.status,'complete')
  assert.equal(catalog?.discoveredCount,117)
  assert.equal(catalog?.verifiedCount,111)
  assert.equal(catalog?.excludedCount,6)
  assert.equal(identities.length,111)
  assert.ok(identities.some(item=>item.officialName==='Major in Veterinary Medical Sciences'&&item.degreeType==='Bachelor of Veterinary Medicine'))
  assert.ok(identities.some(item=>item.officialName==='Japan in East Asia (PEAK)'&&item.degreeType==='Bachelor of Liberal Arts'))
  assert.ok(identities.some(item=>item.officialName==='Department of Contemporary Literary Studies'&&item.degreeType==='Bachelor of Arts'))
  assert.equal(identities.some(item=>item.officialName==='College of Arts and Sciences Junior Division'),false)
  assert.equal(identities.some(item=>item.officialName==='Global Ethics'),false)
})

test('UTokyo Type 1 fields preserve Junior Division admission and current 2027 dates',()=>{
  const schoolId='catalog-japan-0'
  const identities=programIdentitiesForSchool(schoolId)
  const coverage=programRequirementCoverageForSchool(schoolId)
  assert.equal(coverage?.status,'complete')
  assert.equal(coverage?.catalogProgramCount,111)
  assert.equal(coverage?.evidenceCount,555)
  assert.equal(coverage?.unresolvedCount,0)
  for(const identity of identities){
    const evidence=requirementEvidenceForProgramIdentity(schoolId,identity)
    assert.equal(evidence.length,5)
    assert.ok(evidence.every(item=>item.academicYear==='2027 entry'))
    const subject=evidence.find(item=>item.field==='subject-prerequisites')!
    assert.match(subject.detail,/Mathematics Course 1/)
    assert.match(subject.detail,/Mathematics Course 2/)
    assert.match(subject.note,/two-stage structure/)
    const deadline=evidence.find(item=>item.field==='application-rounds')!
    assert.match(deadline.detail,/1 and 7 December 2026/)
    assert.doesNotMatch(deadline.detail,/2025/)
    const selection=evidence.find(item=>item.field==='portfolio-interview')!
    assert.match(selection.detail,/Japanese essay examination/)
    assert.match(selection.detail,/individual interview in Japanese/)
  }
  const peak=identities.find(item=>item.officialName==='Japan in East Asia (PEAK)')!
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,peak).some(item=>/PEAK admission ends with Fall 2026/.test(item.note)))
})

test('UTokyo current undergraduate fee row maps to every exact direction without using the legacy rate',()=>{
  const schoolId='catalog-japan-0'
  const identities=programIdentitiesForSchool(schoolId)
  const coverage=programCostCoverageForSchool(schoolId)
  assert.equal(coverage?.status,'complete')
  assert.equal(coverage?.catalogProgramCount,111)
  assert.equal(coverage?.evidenceCount,111)
  assert.equal(coverage?.unresolvedCount,0)
  for(const identity of identities){
    const evidence=costEvidenceForProgramIdentity(schoolId,identity)
    assert.equal(evidence?.status,'verified-fixed')
    assert.equal(evidence?.currency,'JPY')
    assert.equal(evidence?.min,642960)
    assert.equal(evidence?.max,642960)
    assert.match(evidence?.feeBasis||'',/282,000/)
    assert.match(evidence?.rawStatement||'',/before 2024 ¥535,800/)
  }
})
