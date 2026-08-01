import assert from 'node:assert/strict'
import test from 'node:test'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const programs=programIdentitiesForSchool('hkust')
const named=(name:string)=>{const found=programs.find(program=>program.officialName===name);assert.ok(found,`missing ${name}`);return found}

test('HKUST closes all 50 exact programme fee states without applying standard tuition to joint programmes',()=>{
  const coverage=programCostCoverageForSchool('hkust')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,52)
  assert.equal(coverage.evidenceCount,50)
  assert.equal(coverage.fixedCount,48)
  assert.equal(coverage.variableCount,2)
  assert.equal(coverage.excludedCount,2)
  assert.equal(coverage.unresolvedCount,0)
  const aerospace=costEvidenceForProgramIdentity('hkust',named('BEng in Aerospace Engineering'))!
  assert.equal(aerospace.status,'verified-fixed')
  assert.equal(aerospace.currency,'HKD')
  assert.equal(aerospace.max,215000)
  assert.equal(aerospace.academicYear,'2026-27')
  const wbb=costEvidenceForProgramIdentity('hkust',named('Bachelor of Business Administration in World Business'))!
  assert.equal(wbb.status,'verified-variable')
  assert.match(wbb.rawStatement,/USD 73,260.*HKD 250,000.*EUR 25,000/)
  const eabu=costEvidenceForProgramIdentity('hkust',named('BBA in Eurasian Business'))!
  assert.equal(eabu.status,'verified-variable')
  assert.equal(eabu.min,15000)
  assert.equal(eabu.max,33420)
  assert.match(eabu.rawStatement,/96,840/)
})

test('HKUST maps every exact programme to five current official application fields',()=>{
  const coverage=programRequirementCoverageForSchool('hkust')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,50)
  assert.equal(coverage.evidenceCount,250)
  assert.equal(coverage.unresolvedCount,0)
  const aerospace=requirementEvidenceForProgramIdentity('hkust',named('BEng in Aerospace Engineering'))
  assert.equal(aerospace.length,5)
  assert.ok(aerospace.some(record=>record.field==='subject-prerequisites'&&/Senior level Mathematics/.test(record.detail)&&/Physics, Chemistry, Biology, Computer Science/.test(record.detail)))
  assert.ok(aerospace.some(record=>record.field==='portfolio-interview'&&record.status==='verified-not-applicable'))
  assert.ok(aerospace.some(record=>record.field==='language'&&/IELTS Academic overall 6\.0/.test(record.detail)&&/PTE Academic overall 64/.test(record.detail)&&/Duolingo English Test overall 125/.test(record.detail)))
  assert.ok(aerospace.some(record=>record.field==='application-rounds'&&/20 November 2025/.test(record.detail)&&/30 June 2026/.test(record.detail)))
  const idt=requirementEvidenceForProgramIdentity('hkust',named('BSc in Innovation, Design and Technology'))
  assert.ok(idt.some(record=>record.field==='subject-prerequisites'&&/Design Technology/.test(record.detail)))
  assert.ok(idt.some(record=>record.field==='portfolio-interview'&&record.status==='verified-applicable'&&/compulsory/.test(record.detail)))
  const globalBusiness=requirementEvidenceForProgramIdentity('hkust',named('BBA in Global Business'))
  assert.ok(globalBusiness.some(record=>record.field==='subject-prerequisites'&&record.status==='verified-not-applicable'))
  assert.ok(globalBusiness.some(record=>record.field==='portfolio-interview'&&record.status==='verified-applicable'))
  const wbb=requirementEvidenceForProgramIdentity('hkust',named('Bachelor of Business Administration in World Business'))
  assert.ok(wbb.some(record=>record.field==='academic'&&/3\.91-4\.00/.test(record.detail)&&/42-44/.test(record.detail)))
  assert.ok(wbb.some(record=>record.field==='application-rounds'&&/1 November/.test(record.detail)&&/1 May/.test(record.detail)))
  const eabu=requirementEvidenceForProgramIdentity('hkust',named('BBA in Eurasian Business'))
  assert.ok(eabu.some(record=>record.field==='language'&&/Duolingo are not accepted/.test(record.detail)))
  assert.ok(eabu.some(record=>record.field==='portfolio-interview'&&/required/.test(record.detail)))
})
