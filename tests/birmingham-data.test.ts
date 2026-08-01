import assert from 'node:assert/strict'
import test from 'node:test'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-united-kingdom-7',programs=programIdentitiesForSchool(schoolId)
const named=(name:string)=>{const found=programs.find(program=>program.officialName===name);assert.ok(found,`missing ${name}`);return found}

test('Birmingham closes 310 latest-entry international fee states without rolling 2026 values into 2027',()=>{
  const coverage=programCostCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete');assert.equal(coverage.catalogProgramCount,310);assert.equal(coverage.evidenceCount,310);assert.equal(coverage.unresolvedCount,0)
  const biochemistry=costEvidenceForProgramIdentity(schoolId,named('Biochemistry BSc'))!
  assert.equal(biochemistry.status,'official-not-published');assert.equal(biochemistry.academicYear,'2027');assert.match(biochemistry.rawStatement,/To be confirmed/);assert.equal(biochemistry.min,undefined)
  const dubai=costEvidenceForProgramIdentity(schoolId,named('Accounting and Finance (Dubai) BSc'))!
  assert.equal(dubai.status,'verified-fixed');assert.equal(dubai.currency,'AED');assert.equal(dubai.min,141842);assert.equal(dubai.max,141842)
})

test('Birmingham closes five exact application fields and respects campus and cycle boundaries',()=>{
  const coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete');assert.equal(coverage.catalogProgramCount,310);assert.equal(coverage.evidenceCount,1550);assert.equal(coverage.unresolvedCount,0)
  const biochemistry=requirementEvidenceForProgramIdentity(schoolId,named('Biochemistry BSc'))
  assert.ok(biochemistry.some(record=>record.field==='academic'&&/A Level: AAB/.test(record.detail)&&/IB: 6,6,5/.test(record.detail)))
  assert.ok(biochemistry.some(record=>record.field==='subject-prerequisites'&&/Chemistry/.test(record.detail)&&/Biology \/ Physics/.test(record.detail)))
  assert.ok(biochemistry.some(record=>record.field==='language'&&/IELTS\*: 6\.0 overall/.test(record.detail)))
  assert.ok(biochemistry.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&/prior cycle.*not rolled forward/.test(record.detail)))
  const dentistry=requirementEvidenceForProgramIdentity(schoolId,named('Dental Surgery BDS'))
  assert.ok(dentistry.some(record=>record.field==='portfolio-interview'&&/interview process/.test(record.detail)))
  const dubai=requirementEvidenceForProgramIdentity(schoolId,named('Accounting and Finance (Dubai) BSc'))
  assert.ok(dubai.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&/no UK UCAS date/.test(record.detail)))
})
