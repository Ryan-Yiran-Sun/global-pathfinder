import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseFontysDirectory } from '../scripts/adapters/fontys-undergraduate-catalog'
import { buildFontysEvidence } from '../scripts/adapters/fontys-program-fields'

test('Fontys unpaginated official finder fully reconciles all cards', () => {
  const html = readFileSync('docs/catalog-evidence/fontys/all-programmes.official.html', 'utf8')
  const result = parseFontysDirectory(html, '2026-07-30')
  assert.equal(result.discoveredCount, 351)
  assert.equal(result.records.length, 144)
  assert.equal(result.exclusions.length, 207)
  assert.equal(result.unresolved.length, 0)
  assert.equal(result.discoveredCount, result.records.length + result.exclusions.length + result.unresolved.length)
  assert.equal(new Set(result.records.map(record => record.canonicalProgramKey)).size, 144)
  assert.ok(result.records.some(record => record.officialName === 'Automotive Engineering — full-time'))
  assert.ok(result.records.some(record => record.officialName === 'Accountancy — part-time'))
  assert.ok(result.records.some(record => record.teachingLanguage.includes('English')))
})

test('Fontys exact page cache closes fee and five-field publication states', () => {
  const identities = parseFontysDirectory(readFileSync('docs/catalog-evidence/fontys/all-programmes.official.html', 'utf8'), '2026-07-30').records
  const pages = JSON.parse(readFileSync('docs/requirement-evidence/fontys/program-pages/all-program-pages.official.json', 'utf8'))
  const evidence = buildFontysEvidence(identities, pages)
  assert.equal(evidence.costs.length, 144)
  assert.equal(evidence.requirements.length, 720)
  for (const identity of identities) {
    assert.equal(evidence.costs.filter(record => record.canonicalProgramKey === identity.canonicalProgramKey).length, 1)
    assert.deepEqual(new Set(evidence.requirements.filter(record => record.canonicalProgramKey === identity.canonicalProgramKey).map(record => record.field)), new Set(['academic', 'subject-prerequisites', 'language', 'portfolio-interview', 'application-rounds']))
  }
})
