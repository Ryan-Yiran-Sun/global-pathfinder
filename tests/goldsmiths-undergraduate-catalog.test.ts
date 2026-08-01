import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseGoldsmithsDirectory } from '../scripts/adapters/goldsmiths-undergraduate-catalog'

test('Goldsmiths official finder closes all 71 undergraduate results', () => {
  const result = parseGoldsmithsDirectory(readFileSync('docs/catalog-evidence/goldsmiths/undergraduate-course-finder.official.html', 'utf8'), '2026-07-30')
  assert.equal(result.discoveredCount, 71)
  assert.equal(result.records.length, 71)
  assert.equal(result.unresolved.length, 0)
  assert.ok(result.records.some((record) => record.officialName === 'BSc (Hons) Computer Science'))
  assert.ok(result.records.some((record) => record.officialName.includes('BMus (Hons) Popular Music')))
})
