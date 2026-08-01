import test from 'node:test'
import assert from 'node:assert/strict'
import identities from '../src/data/program-identities.verified.json'
import requirements from '../src/data/program-requirement-evidence.verified.json'

test('Tama Art University closes all current 2027 field publication states without generic art-school inference',()=>{
  const programs=identities.records.filter(record=>record.schoolId==='catalog-japan-29')
  const records=requirements.records.filter(record=>record.schoolId==='catalog-japan-29')
  assert.equal(programs.length,15)
  assert.equal(records.length,75)
  assert.equal(new Set(records.map(record=>`${record.canonicalProgramKey}::${record.field}`)).size,75)
  assert.ok(records.every(record=>record.academicYear==='2027 entry'&&record.status==='official-not-published'))
  assert.ok(records.every(record=>record.sourceUrl.startsWith('https://www.tamabi.ac.jp/')&&record.checkedAt==='2026-07-30'))
  const selection=records.filter(record=>record.field==='portfolio-interview')
  assert.equal(selection.length,15)
  assert.ok(selection.every(record=>/No portfolio, submitted-work review, practical examination, essay or interview is asserted/.test(record.detail)))
  assert.ok(records.filter(record=>record.field==='application-rounds').every(record=>/guide publication date as an application deadline/.test(record.note)))
})
