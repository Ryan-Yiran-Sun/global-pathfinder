import assert from 'node:assert/strict'
import test from 'node:test'
import type { InstitutionRankingEvidence } from '../src/types'
import { rankingLineSegments, rankingTimeline, rankingYearProgress, resolveRankingPublisher } from '../src/features/rankings/rankingChartModel'

const record=(editionYear:number,rankType:InstitutionRankingEvidence['rankType']='exact'):InstitutionRankingEvidence=>({
  id:`record-${editionYear}-${rankType}`,schoolId:'school-a',publisher:'QS',rankingName:'QS World University Rankings',editionYear,dimension:'overall',rankType,
  ...(rankType==='exact'?{rank:editionYear-2000}:rankType==='band'?{band:'201-250'}:{}),sourceUrl:'https://publisher.example/ranking',sourceName:'Publisher',sourceInstitutionName:'School A',sourceInstitutionUrl:'https://publisher.example/school-a',matchMethod:'publisher-entity-exact',matchConfidence:1,checkedAt:'2026-07-30',accessMethod:'publisher-api',confidence:1,note:'Verified',
})

test('ranking timeline preserves declared publisher editions when records are missing',()=>{
  assert.deepEqual(rankingTimeline([record(2022),record(2024),record(2026)],[2026,2025,2024,2023,2022]),[2022,2023,2024,2025,2026])
})

test('ranking line breaks at missing editions instead of implying an uninterrupted trend',()=>{
  const series=[record(2022),record(2023),record(2025),record(2026)]
  assert.deepEqual(rankingLineSegments(series,[2022,2023,2024,2025,2026]).map(segment=>segment.map(item=>item.editionYear)),[[2022,2023],[2025,2026]])
})

test('non-numeric publisher states remain on the timeline and break the numeric line',()=>{
  const series=[record(2022),record(2023,'not-ranked'),record(2024,'band'),record(2025)]
  assert.deepEqual(rankingLineSegments(series,rankingTimeline(series)).map(segment=>segment.map(item=>item.editionYear)),[[2022],[2025]])
})

test('timeline derives exact editions for schools without a coverage declaration',()=>{
  assert.deepEqual(rankingTimeline([record(2027),record(2025),record(2026)]),[2025,2026,2027])
})

test('ranking years span the full chart domain instead of being compressed against year zero',()=>{
  const timeline=[2021,2022,2023,2024,2026]
  assert.equal(rankingYearProgress(2021,timeline),0)
  assert.equal(rankingYearProgress(2026,timeline),1)
  assert.equal(rankingYearProgress(2023,timeline),.4)
})

test('publisher choice remains selectable for an explicit empty-state view',()=>{
  assert.equal(resolveRankingPublisher({schoolId:'school-a',publisher:'US News Global'},'school-a','QS'),'US News Global')
})

test('switching school identity cannot retain the previous school publisher choice',()=>{
  assert.equal(resolveRankingPublisher({schoolId:'school-a',publisher:'US News Global'},'school-b','THE'),'THE')
})
