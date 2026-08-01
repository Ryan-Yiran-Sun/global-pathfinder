import assert from 'node:assert/strict'
import test from 'node:test'
import { buildLuissEvidence } from '../scripts/adapters/luiss-program-fields'
import type { CatalogReconciliation } from '../scripts/lib/catalog-reconciliation'

test('LUISS builder rejects cache collisions by validating every exact page title', () => {
  const records = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, schoolId: 'catalog-italy-5', officialName: `Course ${i}`, degreeType: 'Bachelor', subjectAreas: [], programUrl: `https://www.luiss.it/course-${i}`, sourceUrl: 'https://www.luiss.it/sitemap.xml', sourceName: 'x', checkedAt: '2026-07-30', status: 'verified-identity' as const, discoveryMethod: 'official-course-catalog' as const, confidence: 1, note: '', canonicalProgramKey: `https://www.luiss.it/course-${i}` }))
  const catalog = { schoolId: 'catalog-italy-5', schoolName: 'LUISS', catalogUrl: 'https://www.luiss.it/sitemap.xml', expectedDomains: ['luiss.it'], catalogAcademicYear: '2026-2027', platform: '', sourceUrls: [], checkedAt: '2026-07-30', discoveredCount: 7, records, exclusions: [], unresolved: [], methodology: '', note: '' } satisfies CatalogReconciliation
  const pages = { checkedAt: '2026-07-30', schoolId: 'catalog-italy-5', catalogCount: 7, records: records.map((record, i) => ({ name: record.officialName, url: record.programUrl, title: i ? `Bachelor Degree Program in Course ${i}` : 'Wrong title', body: '' })) }
  assert.throws(() => buildLuissEvidence(catalog, pages), /title mismatch/)
})
