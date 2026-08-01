import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseLseCatalog } from '../scripts/adapters/lse-undergraduate-catalog'

test('LSE official delivery API closes all published undergraduate programme entities', () => {
  const result = parseLseCatalog(readFileSync('docs/catalog-evidence/lse/all-published-programme-search-data.official.json', 'utf8'), '2026-07-30')
  assert.equal(result.discoveredCount, 43); assert.equal(result.records.length, 43); assert.equal(result.exclusions.length, 0); assert.equal(result.unresolved.length, 0)
  assert.equal(new Set(result.records.map((record) => record.canonicalProgramKey)).size, 43)
  assert.ok(result.records.some((record) => record.officialName === 'BSc Economics'))
  assert.ok(result.records.some((record) => record.officialName === 'BA Anthropology and Law'))
})
