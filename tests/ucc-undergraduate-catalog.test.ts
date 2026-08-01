import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseUccDirectory } from '../scripts/adapters/ucc-undergraduate-catalog'

test('UCC embedded official directory closes all 122 rows', () => {
  const result = parseUccDirectory(readFileSync('docs/catalog-evidence/ucc/undergraduate-courses.official.html', 'utf8'), '2026-07-30')
  assert.equal(result.discoveredCount, 122)
  assert.equal(result.records.length, 119)
  assert.equal(result.exclusions.length, 3)
  assert.equal(result.unresolved.length, 0)
  assert.ok(result.records.some((record) => record.officialName.includes('Pharmacy — CK703')))
  assert.ok(result.records.some((record) => record.officialName.includes('Medicine (Graduate Entry) — CK791')))
  assert.ok(result.exclusions.some((item) => item.officialName === 'Dental Hygiene'))
})
