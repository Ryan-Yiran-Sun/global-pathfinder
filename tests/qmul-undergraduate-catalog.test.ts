import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { parseQmulCatalogEvidence } from '../scripts/adapters/qmul-undergraduate-catalog'

test('QMUL 2027 course finder reconciles all 121 results and excludes only three non-degree awards', async () => {
  const result = parseQmulCatalogEvidence(await readFile(resolve(process.cwd(), 'docs/catalog-evidence/qmul/2027-course-finder.official.json'), 'utf8'))
  assert.equal(result.discoveredCount, 121)
  assert.equal(result.records.length, 118)
  assert.equal(result.exclusions.length, 3)
  assert.equal(result.unresolved.length, 0)
  assert.ok(result.exclusions.every((row) => /certificate\/graduate-diploma/i.test(row.reason)))
  assert.ok(result.records.some((record) => record.officialName.includes('Medicine (5 Year Programme)')))
  assert.ok(result.records.some((record) => record.degreeType === 'MSci (Hons)'))
  assert.equal(result.records.length + result.exclusions.length + result.unresolved.length, result.discoveredCount)
})
