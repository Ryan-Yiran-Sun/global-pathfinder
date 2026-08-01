import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildUvaEvidence } from '../scripts/adapters/uva-program-fields'
import { parseUvaDirectory, type UvaDirectory } from '../scripts/adapters/uva-undergraduate-catalog'

const snapshot = JSON.parse(readFileSync('docs/catalog-evidence/uva/bachelors-list.official.json', 'utf8')) as UvaDirectory

test('UvA official JSON list reconciles all 64 bachelor UUIDs', () => {
  const result = parseUvaDirectory(snapshot, '2026-07-30')
  assert.equal(result.discoveredCount, 64)
  assert.equal(result.records.length, 64)
  assert.equal(result.exclusions.length, 0)
  assert.equal(result.unresolved.length, 0)
  assert.equal(new Set(result.records.map(record => record.canonicalProgramKey)).size, 64)
  assert.ok(result.records.some(record => record.officialName === 'Global Communication Science (Communication Science)'))
  assert.ok(result.records.some(record => record.officialName === 'Politics, Psychology, Law and Economics (PPLE)'))
})

test('UvA exact programme evidence closes all fee and five-field publication states', () => {
  const result = parseUvaDirectory(snapshot, '2026-07-30')
  const evidence = buildUvaEvidence(result.records, snapshot, '2026-07-30')
  assert.equal(evidence.costs.length, 64)
  assert.equal(evidence.requirements.length, 320)
  for (const identity of result.records) {
    assert.equal(evidence.costs.filter(record => record.canonicalProgramKey === identity.canonicalProgramKey).length, 1)
    assert.deepEqual(new Set(evidence.requirements.filter(record => record.canonicalProgramKey === identity.canonicalProgramKey).map(record => record.field)), new Set(['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']))
  }
  assert.ok(evidence.requirements.filter(record => record.field === 'language').every(record => record.status === 'official-not-published'))
  assert.ok(evidence.requirements.filter(record => record.field === 'portfolio-interview').every(record => record.status === 'official-not-published'))
  assert.ok(evidence.requirements.filter(record => record.field === 'language').every(record => /teaching language is not substituted/i.test(record.detail)))
})
