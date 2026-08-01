import assert from 'node:assert/strict'
import test from 'node:test'
import { institutionRankingEvidence, institutionRankingSnapshot, trackedRankingPublishers } from '../src/data/rankings'

test('all three selectable publishers have real sourced records and coverage ledgers',()=>{
  for(const publisher of trackedRankingPublishers){
    const records=institutionRankingEvidence.filter(record=>record.publisher===publisher&&record.dimension==='overall')
    const coverage=institutionRankingSnapshot.coverage.filter(record=>record.publisher===publisher)
    assert.ok(records.length>0,`${publisher} has no records`)
    assert.ok(coverage.length>0,`${publisher} has no coverage ledger`)
    assert.equal(records.some(record=>!record.sourceUrl||!record.sourceInstitutionUrl),false,`${publisher} has an unsourced record`)
    assert.ok(new Set(records.map(record=>record.editionYear)).size>=5,`${publisher} lacks five publisher editions`)
  }
})

test('THE and U.S. News distinguish explicit not-ranked states from missing evidence',()=>{
  for(const publisher of ['THE','US News Global'] as const){
    const records=institutionRankingEvidence.filter(record=>record.publisher===publisher)
    assert.ok(records.some(record=>record.rankType==='not-ranked'),`${publisher} has no explicit not-ranked evidence`)
    assert.equal(records.some(record=>record.rankType==='not-ranked'&&(!record.sourceUrl||!record.note)),false)
  }
})
