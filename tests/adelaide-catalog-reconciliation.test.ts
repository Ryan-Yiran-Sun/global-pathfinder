import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseAdelaideSearchPage, reconcileAdelaideSearchPackets } from '../scripts/lib/adelaide-catalog-reconciliation'

test('Adelaide University reconciles every official search page to 315 undergraduate bachelor identities',async()=>{
  const packets=[]
  for(let start=1;start<=6001;start+=500)packets.push(parseAdelaideSearchPage(await readFile(resolve(process.cwd(),`docs/catalog-evidence/adelaide/search-pages/start-${start}.json`),'utf8')))
  const result=reconcileAdelaideSearchPackets(packets)
  assert.equal(result.publishedTotal,6090)
  assert.equal(result.degreeRows.length,570)
  assert.equal(result.records.length,315)
  assert.equal(new Set(result.records.map(record=>record.degreeCode)).size,315)
  assert.ok(result.records.some(record=>record.officialName==='Bachelor of Media and Communication majoring in Digital and Social Media Storytelling'))
  assert.ok(result.records.some(record=>record.officialName==='Bachelor of Science (Honours) majoring in Space Science and Astrophysics'))
})
