import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseStAndrewsDirectory } from '../scripts/adapters/st-andrews-undergraduate-catalog'

test('St Andrews official search reconciles all 152 undergraduate results', () => {
  const result = parseStAndrewsDirectory(readFileSync('docs/catalog-evidence/st-andrews/undergraduate-funnelback.official.html', 'utf8'), '2026-07-30')
  assert.equal(result.discoveredCount, 152)
  assert.equal(result.records.length, 152)
  assert.equal(result.unresolved.length, 0)
  assert.equal(new Set(result.records.map((record) => record.programUrl)).size, 152)
  const anthropology = result.records.find((record) => record.officialName.includes('Social Anthropology MA'))
  assert.match(anthropology?.officialName || '', /L600/)
  assert.equal(anthropology?.degreeType, 'MA')
})
