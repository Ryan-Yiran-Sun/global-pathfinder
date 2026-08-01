import test from 'node:test'
import assert from 'node:assert/strict'
import costs from '../src/data/program-cost-evidence.verified.json'

test('Science Tokyo preserves separate science-engineering and medical-dental undergraduate fee schedules',()=>{
  const records=costs.records.filter(record=>record.schoolId==='catalog-japan-7')
  assert.equal(records.length,23)
  const science=records.filter(record=>record.max===635400),medical=records.filter(record=>record.max===642960)
  assert.equal(science.length,17)
  assert.equal(medical.length,6)
  assert.ok(['School of Medicine','School of Dentistry','Course for Oral Health Engineering'].every(name=>medical.some(record=>record.officialName===name)))
  assert.ok(['Computer Science','Architecture and Building Engineering','Life Science and Technology'].every(name=>science.some(record=>record.officialName===name)))
  assert.ok(records.every(record=>record.currency==='JPY'&&record.status==='verified-fixed'&&/JPY 282,000/.test(record.feeBasis)&&/JPY 17,000/.test(record.feeBasis)))
  assert.ok(records.every(record=>/not averaged across the institution/i.test(record.note)))
})
