import test from 'node:test'
import assert from 'node:assert/strict'
import costs from '../src/data/program-cost-evidence.verified.json'

test('Musashino Art University maps all 2027 department fee bands and the Student-status surcharge exactly',()=>{
  const records=costs.records.filter(record=>record.schoolId==='catalog-japan-28')
  assert.equal(records.length,13)
  assert.ok(records.every(record=>record.status==='verified-fixed'&&record.currency==='JPY'&&record.academicYear==='2027 entry'&&record.audience==='international'))
  for(const name of ['日本画学科','油絵学科［油絵専攻］','油絵学科［グラフィックアーツ専攻］','デザイン情報学科'])assert.equal(records.find(record=>record.officialName===name)?.max,2098000)
  for(const name of ['彫刻学科','工芸工業デザイン学科'])assert.equal(records.find(record=>record.officialName===name)?.max,2113000)
  for(const name of ['視覚伝達デザイン学科','空間演出デザイン学科','建築学科','基礎デザイン学科','芸術文化学科','クリエイティブイノベーション学科','映像学科'])assert.equal(records.find(record=>record.officialName===name)?.max,2083000)
  const visual=records.find(record=>record.officialName==='視覚伝達デザイン学科')!
  assert.match(visual.feeBasis,/JPY 363,000/)
  assert.match(visual.feeBasis,/JPY 1,720,000/)
  assert.match(visual.feeBasis,/JPY 2,343,000/)
  assert.match(visual.feeBasis,/JPY 4,660/)
  assert.match(visual.note,/Student residence status/)
})
