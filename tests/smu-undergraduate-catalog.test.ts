import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSmuCatalog, smuOfficialUndergraduatePrograms } from '../scripts/adapters/smu-undergraduate-catalog'

test('SMU official admissions directory closes all eleven directly advertised undergraduate programmes', () => {
  const result = buildSmuCatalog('2026-07-30')
  assert.equal(smuOfficialUndergraduatePrograms.length, 11)
  assert.equal(result.discoveredCount, result.records.length + result.exclusions.length + result.unresolved.length)
  assert.equal(result.records.length, 11)
  assert.equal(result.unresolved.length, 0)
  assert.ok(result.records.some((record) => record.officialName === 'Bachelor of Science (Computing & Law)'))
  assert.ok(result.records.some((record) => record.officialName.includes('Politics, Law and Economics')))
  assert.ok(result.records.every((record) => !/Deferred Declaration|2nd Major|Double Degree/i.test(record.officialName)))
  assert.equal(new Set(result.records.map((record) => record.programUrl)).size, 11)
})
