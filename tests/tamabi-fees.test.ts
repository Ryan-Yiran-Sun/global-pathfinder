import test from 'node:test'
import assert from 'node:assert/strict'
import costs from '../src/data/program-cost-evidence.verified.json'

test('Tama Art University maps every published department fee and materials deposit exactly',()=>{
  const records=costs.records.filter(record=>record.schoolId==='catalog-japan-29')
  assert.equal(records.length,15)
  assert.ok(records.every(record=>record.status==='verified-fixed'&&record.currency==='JPY'&&record.academicYear==='2026'))
  const japanese=records.find(record=>record.officialName.includes('日本画'))!
  assert.equal(japanese.max,1695000)
  assert.match(japanese.feeBasis,/JPY 48,000/)
  assert.match(japanese.feeBasis,/JPY 89,000/)
  const sculpture=records.find(record=>record.officialName==='彫刻学科')!
  assert.equal(sculpture.max,1710000)
  assert.match(sculpture.feeBasis,/JPY 63,000/)
  const artStudies=records.find(record=>record.officialName==='芸術学科')!
  assert.equal(artStudies.max,1679000)
  assert.match(artStudies.feeBasis,/JPY 18,000/)
  const graphic=records.find(record=>record.officialName==='グラフィックデザイン学科')!
  assert.equal(graphic.max,1685000)
  assert.doesNotMatch(graphic.feeBasis,/private-materials deposit of JPY/)
})
