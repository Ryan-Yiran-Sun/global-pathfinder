import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseUcdCatalog } from '../scripts/adapters/ucd-undergraduate-catalog'

test('UCD public catalogue API reconciles every official undergraduate major-code row', () => {
  const snapshot = JSON.parse(readFileSync('docs/catalog-evidence/ucd/course-catalogue.official.json', 'utf8'))
  const result = parseUcdCatalog(snapshot, '2026-07-30')
  assert.equal(result.discoveredCount, 165)
  assert.equal(result.records.length, 165)
  assert.equal(result.exclusions.length, 0)
  assert.equal(result.unresolved.length, 0)
  assert.ok(result.records.some((record) => record.officialName === 'Computer Science — CSSF'))
  assert.ok(result.records.some((record) => record.officialName === 'Veterinary Medicine — VTS1'))
  assert.equal(new Set(result.records.map((record) => record.canonicalProgramKey)).size, 165)
  assert.ok(result.records.every((record) => record.canonicalProgramKey?.includes(`MAJR=`)))
})
