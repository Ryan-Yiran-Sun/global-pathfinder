import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseMcMasterDirectory, parseQueensDirectory, parseWesternDirectory, parseWindsorDirectory } from '../scripts/adapters/ontario-public-program-directories'

const fixture = (path: string) => readFileSync(path, 'utf8')
const invariant = (result: ReturnType<typeof parseMcMasterDirectory>) => {
  assert.equal(result.discoveredCount, result.records.length + result.exclusions.length + result.unresolved.length)
  assert.equal(result.unresolved.length, 0)
  assert.equal(new Set(result.records.map((record) => record.canonicalProgramKey)).size, result.records.length)
}

test('McMaster complete direct-entry directory closes all official cards', () => { const result = parseMcMasterDirectory(fixture('docs/catalog-evidence/mcmaster/undergraduate-programs.official.html'), '2026-07-30'); invariant(result); assert.equal(result.discoveredCount, 25); assert.equal(result.records.length, 23); assert.equal(result.exclusions.length, 2); assert.ok(result.records.some((record) => record.officialName === 'Integrated Business & Humanities')) })
test('Queen’s complete all-level finder closes every row and retains all bachelor rows', () => { const result = parseQueensDirectory(fixture('docs/catalog-evidence/queens/all-programs.official.html'), '2026-07-30'); invariant(result); assert.equal(result.discoveredCount, 253); assert.equal(result.records.length, 82); assert.equal(result.exclusions.length, 171); assert.ok(result.records.some((record) => record.officialName === 'Media and Performance Production')) })
test('Western finder reconciles repeated and HTTP/HTTPS-mirrored module links and explicitly excludes minors', () => { const result = parseWesternDirectory(fixture('docs/catalog-evidence/western/program-finder.official.json'), '2026-07-30'); invariant(result); assert.equal(result.discoveredCount, 262); assert.equal(result.records.length, 199); assert.equal(result.exclusions.length, 63); assert.ok(result.records.some((record) => record.officialName.includes('Creative Arts & Production'))); assert.ok(result.records.every((record) => record.programUrl.startsWith('https://'))) })
test('Windsor complete embedded dataset retains every Undergraduate row including on-hold identities', () => { const result = parseWindsorDirectory(fixture('docs/catalog-evidence/windsor/all-programs.official.html'), '2026-07-30'); invariant(result); assert.equal(result.discoveredCount, 175); assert.equal(result.records.length, 97); assert.equal(result.exclusions.length, 78); assert.equal(result.records.filter((record) => record.currentStatus === 'teach-out').length, 2); assert.ok(result.records.some((record) => record.officialName.includes('Communication, Media & Film'))) })
