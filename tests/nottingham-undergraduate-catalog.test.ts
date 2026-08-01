import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseNottinghamCatalog } from '../scripts/adapters/nottingham-undergraduate-catalog'

test('Nottingham official API closes all visible 2027 undergraduate identities', () => {
  const json = readFileSync('docs/catalog-evidence/nottingham/2027-coursepages.official.json', 'utf8')
  const result = parseNottinghamCatalog(json, '2026-07-30')
  assert.equal(result.discoveredCount, 201)
  assert.equal(result.records.length, 201)
  assert.equal(result.exclusions.length, 0)
  assert.equal(result.unresolved.length, 0)
  assert.equal(new Set(result.records.map((record) => record.canonicalProgramKey)).size, 201)
  const pharmacy = result.records.find((record) => record.officialName.includes('Pharmacy MPharm'))
  assert.equal(pharmacy?.degreeType, 'MPharm Hons')
  assert.match(pharmacy?.officialName || '', /B230/)
  assert.equal(result.records.filter((record) => !record.programUrl.includes('/UG/2027/')).length, 1)
  assert.match(result.records.find((record) => !record.programUrl.includes('/UG/2027/'))?.officialName || '', /Veterinary Medicine and Surgery April/)
})
