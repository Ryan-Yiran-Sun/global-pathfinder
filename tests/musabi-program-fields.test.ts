import test from 'node:test'
import assert from 'node:assert/strict'
import requirements from '../src/data/program-requirement-evidence.verified.json'

test('Musashino Art University closes all exact 2027 foreign-student application field states without flattening department exams',()=>{
  const records=requirements.records.filter(record=>record.schoolId==='catalog-japan-28')
  assert.equal(records.length,65)
  assert.equal(new Set(records.map(record=>record.canonicalProgramKey)).size,13)
  for(const key of new Set(records.map(record=>record.canonicalProgramKey))){
    const rows=records.filter(record=>record.canonicalProgramKey===key)
    assert.deepEqual(new Set(rows.map(record=>record.field)),new Set(['academic','subject-prerequisites','language','portfolio-interview','application-rounds']))
  }
  assert.ok(records.filter(record=>record.field==='subject-prerequisites').every(record=>record.status==='official-not-published'))
  assert.ok(records.filter(record=>record.field==='language').every(record=>record.status==='verified-applicable'&&/EJU/.test(record.detail)&&/JLPT N2/.test(record.detail)))
  assert.ok(records.filter(record=>record.field==='application-rounds').every(record=>/29 October/.test(record.detail)&&/13 January 2027/.test(record.detail)))
  assert.ok(records.filter(record=>record.field==='portfolio-interview').every(record=>/exact mix and task for this department/i.test(record.detail)&&/does not assert one universal portfolio/i.test(record.detail)))
  assert.ok(records.every(record=>record.sourceUrl==='https://www.musabi.ac.jp/admission/undergraduate/foreign/'&&record.checkedAt))
})
