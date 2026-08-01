import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseGalwayDirectory } from '../scripts/adapters/galway-undergraduate-catalog'
test('Galway official undergraduate table closes all 68 CAO-coded degrees', () => { const result = parseGalwayDirectory(readFileSync('docs/catalog-evidence/galway/undergraduate-courses.official.html', 'utf8'), '2026-07-30'); assert.equal(result.records.length, 68); assert.equal(result.unresolved.length, 0); assert.ok(result.records.some((record) => record.officialName.includes('Computer Science and Information Technology') && record.officialName.includes('GY350'))); assert.ok(result.records.every((record) => !/Fees & Funding/i.test(record.officialName))) })
