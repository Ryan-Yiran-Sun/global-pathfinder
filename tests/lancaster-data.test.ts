import assert from 'node:assert/strict'
import test from 'node:test'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-united-kingdom-15',programs=programIdentitiesForSchool(schoolId)
const named=(name:string)=>{const found=programs.find(program=>program.officialName===name);assert.ok(found,`missing ${name}`);return found}

test('Lancaster closes all 473 exact 2027 fee publication states without substituting a prior-year amount',()=>{
  const coverage=programCostCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,473)
  assert.equal(coverage.evidenceCount,473)
  assert.equal(coverage.unresolvedCount,0)
  assert.ok(coverage.notPublishedCount>=450)
  const accounting=costEvidenceForProgramIdentity(schoolId,named('Accounting and Finance : BSc Hons'))!
  assert.equal(accounting.status,'official-not-published')
  assert.match(accounting.rawStatement,/International: TBC/)
  assert.equal(accounting.min,undefined)
  const foundation=costEvidenceForProgramIdentity(schoolId,named('Biochemistry (with a Foundation Year) : BSc Hons'))!
  assert.equal(foundation.status,'not-applicable')
  assert.match(foundation.rawStatement,/International: n\/a/)
})

test('Lancaster parses five exact application fields for every current course and preserves exceptions',()=>{
  const coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,473)
  assert.equal(coverage.evidenceCount,2365)
  assert.equal(coverage.unresolvedCount,0)
  const biomed=requirementEvidenceForProgramIdentity(schoolId,named('Biomedicine : BSc Hons'))
  assert.ok(biomed.some(record=>record.field==='academic'&&/A levels AAB/.test(record.detail)&&/International Baccalaureate 35 points/.test(record.detail)))
  assert.ok(biomed.some(record=>record.field==='subject-prerequisites'&&/Biology/.test(record.detail)&&/Chemistry, Mathematics or Physics/.test(record.detail)))
  assert.ok(biomed.some(record=>record.field==='language'&&/IELTS score of 6\.5 overall/.test(record.detail)&&/6\.0 in each component/.test(record.detail)))
  const architecture=requirementEvidenceForProgramIdentity(schoolId,named('Architecture : BA Hons'))
  assert.ok(architecture.some(record=>record.field==='portfolio-interview'&&/submit a portfolio/.test(record.detail)))
  const medicine=requirementEvidenceForProgramIdentity(schoolId,named('Medicine and Surgery : MBChB'))
  assert.ok(medicine.some(record=>record.field==='portfolio-interview'&&/UCAT/.test(record.detail)&&/multiple mini interview/.test(record.detail)))
  assert.ok(medicine.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&/2027.*not yet been confirmed/.test(record.detail)))
  const graduate=requirementEvidenceForProgramIdentity(schoolId,named('Law (Graduate Entry) : LLB Hons'))
  assert.ok(graduate.some(record=>record.field==='academic'&&/2:2 honours/.test(record.detail)))
})
