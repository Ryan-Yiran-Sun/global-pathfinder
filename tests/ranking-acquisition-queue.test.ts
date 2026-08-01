import assert from 'node:assert/strict'
import test from 'node:test'
import type { InstitutionRankingEvidence } from '../src/types'
import { auditRankingEditions } from '../scripts/build-ranking-acquisition-queue'

const record=(editionYear:number,rankType:InstitutionRankingEvidence['rankType']):InstitutionRankingEvidence=>({
  id:`record-${editionYear}`,schoolId:'school',publisher:'QS',rankingName:'QS World University Rankings',editionYear,dimension:'overall',rankType,
  rank:rankType==='exact'?editionYear:undefined,sourceUrl:'https://publisher.example/ranking',sourceName:'Publisher table',sourceInstitutionName:'School',sourceInstitutionUrl:'https://publisher.example/school',matchMethod:'publisher-entity-exact',matchConfidence:1,checkedAt:'2026-07-30',accessMethod:'publisher-api',confidence:1,note:'fixture',
})

test('missing ranking editions remain acquisition debt rather than being inferred as not ranked',()=>{
  const audited=auditRankingEditions([record(2026,'exact'),record(2025,'not-ranked'),record(2024,'not-published')],[2026,2025,2024,2023])
  assert.deepEqual(audited.map(item=>item.state),['ranked','verified-not-ranked','publisher-did-not-publish','evidence-not-acquired'])
  assert.equal(audited.at(-1)?.recordId,undefined)
})
