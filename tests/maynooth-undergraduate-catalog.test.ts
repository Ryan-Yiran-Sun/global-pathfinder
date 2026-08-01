import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseMaynoothDirectory } from '../scripts/adapters/maynooth-undergraduate-catalog'
test('Maynooth reconciles repeated subject listings to 80 exact qualification routes', () => { const result = parseMaynoothDirectory(readFileSync('docs/catalog-evidence/maynooth/honours-degrees-2026-27.official.html', 'utf8'), '2026-07-30'); assert.equal(result.discoveredCount, 80); assert.equal(result.records.length, 80); assert.equal(result.unresolved.length, 0); assert.ok(result.records.some((record) => record.officialName.includes('BA MEDIA STUDIES') && record.officialName.includes('MH109 / MEDST'))); assert.ok(result.records.some((record) => record.officialName.includes('BSC COMPUTER SCIENCE & SOFTWARE ENGINEERING'))); assert.equal(new Set(result.records.map((record) => record.canonicalProgramKey)).size, 80) })
