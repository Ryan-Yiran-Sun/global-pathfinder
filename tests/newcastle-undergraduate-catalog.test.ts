import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { parseNewcastleCatalogEvidence, removeMistakenNewcastleFromNottingham } from '../scripts/adapters/newcastle-undergraduate-catalog'

test('University of Newcastle Australia official degree directory closes the complete 284-row denominator', async () => {
  const result = parseNewcastleCatalogEvidence(
    await readFile(resolve(process.cwd(), 'docs/catalog-evidence/newcastle/official-degrees-a-z.rendered.txt'), 'utf8'),
    await readFile(resolve(process.cwd(), 'docs/catalog-evidence/newcastle/official-degrees-sitemap.rendered.txt'), 'utf8'),
  )
  assert.equal(result.discoveredCount, 284)
  assert.equal(result.records.length, 151)
  assert.equal(result.exclusions.length, 133)
  assert.equal(result.unresolved.length, 0)
  assert.equal(new Set(result.records.map((record) => record.canonicalProgramKey)).size, 151)
  assert.ok(result.records.some((record) => /Bachelor of Aerospace Systems Engineering/i.test(record.officialName)))
  assert.ok(result.records.some((record) => /Bachelor of Medical Science and Doctor of Medicine/i.test(record.officialName)))
  assert.ok(result.exclusions.every((row) => !/^Bachelor\b/i.test(row.officialName)))
  assert.equal(result.records.length + result.exclusions.length + result.unresolved.length, result.discoveredCount)
})

test('Newcastle cleanup removes only the mistaken Nottingham import and its fabricated completion state', () => {
  const newcastle = {
    id: 'program-newcastle-n400-accounting', schoolId: 'catalog-united-kingdom-16', officialName: 'Accounting and Finance — N400', degreeType: 'BSc Honours', subjectAreas: ['accounting'], programUrl: 'https://www.ncl.ac.uk/undergraduate/degrees/n400', sourceUrl: 'https://www.ncl.ac.uk/undergraduate/degrees/', sourceName: 'official', checkedAt: '2026-07-30', status: 'verified-identity' as const, discoveryMethod: 'official-course-catalog' as const, confidence: 0.99,
  }
  const unrelated = { ...newcastle, id: 'program-nottingham-valid', schoolId: 'catalog-united-kingdom-8' }
  const mistaken = { ...newcastle, id: 'program-newcastle-n400-accounting', schoolId: 'catalog-united-kingdom-8' }
  const snapshot = { records: [unrelated, mistaken], catalogs: [{ schoolId: 'catalog-united-kingdom-8' }], unresolved: [] }
  const cleaned = removeMistakenNewcastleFromNottingham(snapshot)
  assert.deepEqual(cleaned.records, [unrelated])
  assert.deepEqual(cleaned.catalogs, [{ schoolId: 'catalog-united-kingdom-8' }])
})
