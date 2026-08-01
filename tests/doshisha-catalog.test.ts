import test from 'node:test'
import assert from 'node:assert/strict'
import identities from '../src/data/program-identities.verified.json'

test('Doshisha official 14-faculty structure closes all 34 department identities',()=>{
  const catalog=identities.catalogs.find(record=>record.schoolId==='catalog-japan-27')
  const records=identities.records.filter(record=>record.schoolId==='catalog-japan-27')
  assert.equal(catalog?.status,'complete')
  assert.equal(catalog?.discoveredCount,34)
  assert.equal(catalog?.verifiedCount,34)
  assert.equal(identities.unresolved.filter(record=>record.schoolId==='catalog-japan-27').length,0)
  assert.equal(records.length,34)
  assert.ok(records.some(record=>record.officialName==='社会学部 メディア学科'))
  assert.ok(records.some(record=>record.officialName==='理工学部 インテリジェント情報工学科'))
  assert.equal(records.filter(record=>record.officialName.includes('グローバル・コミュニケーション学部')).length,1)
})
