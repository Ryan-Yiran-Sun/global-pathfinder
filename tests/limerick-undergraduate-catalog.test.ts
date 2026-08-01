import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseLimerickDirectory } from '../scripts/adapters/limerick-undergraduate-catalog'
test('Limerick alphabetical list reconciles all 101 undergraduate cards', () => { const result = parseLimerickDirectory(readFileSync('docs/catalog-evidence/limerick/undergraduate-alphabetical-list.official.html', 'utf8'), '2026-07-30'); assert.equal(result.records.length, 99); assert.equal(result.exclusions.length, 2); assert.equal(result.unresolved.length, 0); assert.ok(result.records.some((record) => record.officialName.includes('Undergraduate Entry Medicine - BMBS — LM301'))); assert.ok(result.records.some((record) => record.officialName.includes('Cybersecurity Practitioner'))) })
