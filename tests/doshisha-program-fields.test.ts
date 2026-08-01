import test from 'node:test'
import assert from 'node:assert/strict'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-japan-27'

test('Doshisha closes all five current-cycle publication states for all 34 exact departments',()=>{
  const programs=programIdentitiesForSchool(schoolId),coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(programs.length,34);assert.equal(coverage.status,'complete');assert.equal(coverage.catalogProgramCount,34);assert.equal(coverage.evidenceCount,170);assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){const evidence=requirementEvidenceForProgramIdentity(schoolId,program);assert.equal(evidence.length,5);assert.deepEqual(new Set(evidence.map(record=>record.field)),new Set(['academic','subject-prerequisites','language','portfolio-interview','application-rounds']));assert.ok(evidence.every(record=>record.status==='official-not-published'&&record.academicYear.includes('2027')))}
})

test('Doshisha does not roll the completed 2026 guide into fabricated 2027 requirements',()=>{
  const program=programIdentitiesForSchool(schoolId).find(item=>item.officialName==='社会学部 メディア学科')!
  const evidence=requirementEvidenceForProgramIdentity(schoolId,program)
  assert.ok(evidence.every(record=>/official-not-published/.test(record.status)))
  assert.match(evidence.find(record=>record.field==='application-rounds')!.detail,/No 2026 date is reused/)
  assert.match(evidence.find(record=>record.field==='subject-prerequisites')!.detail,/no subject table is copied from 2026/)
  assert.match(evidence.find(record=>record.field==='language')!.note,/No EJU Japanese, TOEFL, IELTS/)
  assert.match(evidence.find(record=>record.field==='portfolio-interview')!.note,/not used to invent/)
})
