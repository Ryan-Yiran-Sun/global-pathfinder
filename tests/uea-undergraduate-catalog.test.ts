import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseUeaCatalog } from '../scripts/adapters/uea-undergraduate-catalog'

test('UEA official public course index closes every 2026/27 undergraduate row', () => {
  const json = readFileSync('docs/catalog-evidence/uea/2026-27-undergraduate-algolia.official.json', 'utf8')
  const result = parseUeaCatalog(json, '2026-07-30')
  assert.equal(result.discoveredCount, 375)
  assert.equal(result.records.length, 374)
  assert.equal(result.exclusions.length, 1)
  assert.equal(result.unresolved.length, 0)
  assert.equal(new Set(result.records.map((record) => record.canonicalProgramKey)).size, 374)
  assert.match(result.exclusions[0].officialName, /Dip HE Clinical Sciences/)
  assert.ok(result.records.some((record) => /BSc \(Hons\) Economics — L100/.test(record.officialName)))
  assert.ok(result.records.some((record) => /MBBS Medicine \(Graduate Entry\)/.test(record.officialName)))
})
