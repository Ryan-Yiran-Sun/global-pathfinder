import test from 'node:test'
import assert from 'node:assert/strict'
import { rankingCoverageForSchool, rankingsForSchool } from '../src/data/rankings'

const schoolId='catalog-japan-27'

test('Doshisha QS history preserves all five publisher bands without fake point ranks',()=>{
  const rows=rankingsForSchool(schoolId).filter(record=>record.publisher==='QS'&&record.dimension==='overall').sort((a,b)=>a.editionYear-b.editionYear)
  assert.equal(rows.length,5)
  assert.deepEqual(rows.map(row=>[row.editionYear,row.band]),[[2023,'1001-1200'],[2024,'1001-1200'],[2025,'1201-1400'],[2026,'1201-1400'],[2027,'1401+']])
  assert.ok(rows.every(row=>row.rankType==='band'&&row.rank===undefined&&row.sourceInstitutionUrl==='https://www.topuniversities.com/universities/doshisha-university'))
  const coverage=rankingCoverageForSchool(schoolId).find(record=>record.publisher==='QS')!
  assert.equal(coverage.status,'complete');assert.deepEqual(coverage.verifiedYears,[2027,2026,2025,2024,2023])
})
