import test from 'node:test'
import assert from 'node:assert/strict'
import { rankingCoverageForSchool, rankingsForSchool } from '../src/data/rankings'

test('Tohoku and Kyushu preserve five exact QS publisher-profile editions',()=>{
  const tohoku=rankingsForSchool('catalog-japan-3').filter(x=>x.publisher==='QS'&&x.dimension==='overall')
  const kyushu=rankingsForSchool('catalog-japan-5').filter(x=>x.publisher==='QS'&&x.dimension==='overall')
  assert.deepEqual(tohoku.sort((a,b)=>a.editionYear-b.editionYear).map(x=>[x.editionYear,x.rank,x.rankType]),[[2023,79,'exact'],[2024,113,'exact'],[2025,107,'exact'],[2026,109,'exact'],[2027,102,'exact']])
  assert.deepEqual(kyushu.sort((a,b)=>a.editionYear-b.editionYear).map(x=>[x.editionYear,x.rank,x.rankType]),[[2023,135,'exact'],[2024,164,'tied'],[2025,167,'tied'],[2026,170,'tied'],[2027,171,'exact']])
  assert.equal(rankingCoverageForSchool('catalog-japan-3','QS')?.status,'complete')
  assert.equal(rankingCoverageForSchool('catalog-japan-5','QS')?.status,'complete')
})
