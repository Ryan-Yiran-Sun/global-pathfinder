import assert from 'node:assert/strict'
import test from 'node:test'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-united-kingdom-28',programs=programIdentitiesForSchool(schoolId)
const named=(name:string)=>{const matches=programs.filter(program=>program.officialName===name);assert.ok(matches.length,`missing ${name}`);return matches[0]}

test('Aberdeen closes all 397 exact degree fee states and keeps scholarship pricing conditional',()=>{
  const coverage=programCostCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete');assert.equal(coverage.catalogProgramCount,397);assert.equal(coverage.evidenceCount,397);assert.equal(coverage.unresolvedCount,0)
  const accountancy=costEvidenceForProgramIdentity(schoolId,named('Accountancy'))!
  assert.equal(accountancy.status,'verified-fixed');assert.equal(accountancy.currency,'GBP');assert.equal(accountancy.min,20800);assert.equal(accountancy.max,20800)
  assert.match(accountancy.rawStatement,/£14,800.*eligible self-funded students/);assert.match(accountancy.note||'',/never used as the default fee/)
  const certificate=costEvidenceForProgramIdentity(schoolId,named('Certificate in Archaeology'))!
  assert.equal(certificate.status,'verified-fixed');assert.equal(certificate.min,1020);assert.equal(certificate.period,'credit-point');assert.match(certificate.standardStudyLoad||'',/15-credit unit/)
  const theology=costEvidenceForProgramIdentity(schoolId,named('Theology (Online)'))!
  assert.equal(theology.status,'verified-indicative');assert.equal(theology.min,36200);assert.equal(theology.period,'total-program');assert.match(theology.standardStudyLoad||'',/480-credit/);assert.match(theology.rawStatement,/eight years.*September 2026/)
  const chemistry=costEvidenceForProgramIdentity(schoolId,named('Chemistry with Industrial Placement (5 years)'))!
  assert.equal(chemistry.status,'official-not-published');assert.match(chemistry.rawStatement,/directs applicants to the University Tuition Fees page/)
  const gateway=costEvidenceForProgramIdentity(schoolId,named('Gateway2Medicine'))!
  assert.equal(gateway.status,'official-not-published');assert.match(gateway.academicYear,/historical Home fee 2022\/23/);assert.match(gateway.note||'',/historical amount.*is substituted as current international tuition/)
})

test('Aberdeen closes five application fields per exact degree without inventing cycle years',()=>{
  const coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete');assert.equal(coverage.catalogProgramCount,397);assert.equal(coverage.evidenceCount,1985);assert.equal(coverage.unresolvedCount,0)
  const accountancy=requirementEvidenceForProgramIdentity(schoolId,named('Accountancy'))
  assert.ok(accountancy.some(record=>record.field==='academic'&&/2027 entry/.test(record.detail)&&/A LEVELS.*BBC/.test(record.detail)&&/INTERNATIONAL BACCALAUREATE.*32 points/.test(record.detail)))
  assert.ok(accountancy.some(record=>record.field==='subject-prerequisites'&&/GCSE Mathematics/.test(record.detail)))
  assert.ok(accountancy.some(record=>record.field==='language'&&/IELTS Academic/.test(record.detail)&&/OVERALL - 6\.0/.test(record.detail)))
  assert.ok(accountancy.some(record=>record.field==='application-rounds'&&/14 January at 18:00 UK time/.test(record.detail)&&/no year is inferred/.test(record.detail)))
  const medicine=requirementEvidenceForProgramIdentity(schoolId,named('Medicine'))
  assert.ok(medicine.some(record=>record.field==='application-rounds'&&/15 October at 18:00 UK time/.test(record.detail)&&/no year is inferred/.test(record.detail)))
  assert.ok(medicine.some(record=>record.field==='portfolio-interview'&&/may be called for an interview/.test(record.detail)))
})
