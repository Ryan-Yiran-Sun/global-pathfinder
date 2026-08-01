import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { UndergraduateProgramIdentity } from '../src/types'
import { removeLegacyMistakenIndianaRecords } from '../scripts/adapters/indiana-undergraduate-catalog'

const record = (id: string, schoolId: string): UndergraduateProgramIdentity => ({
  id,
  schoolId,
  officialName: id,
  degreeType: 'Bachelor',
  subjectAreas: [],
  programUrl: 'https://example.edu/program',
  sourceUrl: 'https://example.edu/program',
  sourceName: 'Test fixture',
  checkedAt: '2026-07-30',
  status: 'verified-identity',
  discoveryMethod: 'official-api',
  confidence: 1,
})

describe('Indiana mistaken-import cleanup', () => {
  it('removes only Indiana-prefixed records written under Columbia and preserves Columbia evidence', () => {
    const columbia = record('program-catalog-united-states-4-psychology-major', 'catalog-united-states-4')
    const mistakenIndiana = record('program-indiana-accounting-001', 'catalog-united-states-4')
    const correctIndiana = record('program-indiana-accounting-001', 'catalog-united-states-44')
    const snapshot = {
      records: [columbia, mistakenIndiana, correctIndiana],
      catalogs: [{ schoolId: 'catalog-united-states-4' }],
      unresolved: [{ schoolId: 'catalog-united-states-4' }],
    }

    const cleaned = removeLegacyMistakenIndianaRecords(snapshot)

    assert.deepEqual(cleaned.records, [columbia, correctIndiana])
    assert.deepEqual(cleaned.catalogs, [{ schoolId: 'catalog-united-states-4' }])
    assert.deepEqual(cleaned.unresolved, [{ schoolId: 'catalog-united-states-4' }])
  })
})
