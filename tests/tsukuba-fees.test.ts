import test from 'node:test'
import assert from 'node:assert/strict'
import costs from '../src/data/program-cost-evidence.verified.json'

test('Tsukuba tuition uses the official Japan-campus schedule without inventing residence-status ranges',()=>{
  const records=costs.records.filter(record=>record.schoolId==='catalog-japan-8')
  assert.equal(records.length,28)
  for(const name of ['社会学類','国際総合学類','生物学類','生物資源学類','地球学類','医療科学類']){
    const record=records.find(item=>item.officialName===name)
    assert.equal(record?.status,'verified-fixed')
    assert.equal(record?.min,535800)
    assert.equal(record?.max,535800)
    assert.doesNotMatch(record?.rawStatement||'',/Student residence status|608,?800/)
  }
  const ordinary=records.find(item=>item.officialName==='数学類')
  assert.equal(ordinary?.status,'verified-fixed')
  assert.equal(ordinary?.max,535800)
  assert.equal(records.find(item=>item.officialName.includes('マレーシア'))?.status,'official-not-published')
})
