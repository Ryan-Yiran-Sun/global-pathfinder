import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { statusAndDetailForTest } from '../scripts/adapters/ontario-public-program-fields'

const expected = { mcmaster: 23, queens: 82, western: 199, windsor: 97 } as const
for (const [key, count] of Object.entries(expected)) test(`${key} exact-page fee and five-field audits close their full catalogue denominator`, async () => {
  const cost = JSON.parse(await readFile(`docs/program-field-audits/${key}-cost-reconciliation.audit-only.json`, 'utf8')) as { catalogProgramCount: number; evidenceCount: number; unresolved: unknown[]; records: Array<{ status: string; min?: number; max?: number; note: string }> }
  const requirements = JSON.parse(await readFile(`docs/program-field-audits/${key}-requirement-reconciliation.audit-only.json`, 'utf8')) as { catalogProgramCount: number; evidenceCount: number; unresolved: unknown[]; requiredFields: string[]; records: Array<{ canonicalProgramKey: string; field: string; status: string }> }
  assert.equal(cost.catalogProgramCount, count); assert.equal(cost.evidenceCount, count); assert.equal(cost.unresolved.length, 0)
  assert.ok(cost.records.every((record) => record.status === 'official-not-published' && record.min === undefined && record.max === undefined && /No institution\/faculty average/.test(record.note)))
  assert.equal(requirements.catalogProgramCount, count); assert.equal(requirements.evidenceCount, count * 5); assert.equal(requirements.unresolved.length, 0); assert.equal(requirements.requiredFields.length, 5)
  assert.equal(new Set(requirements.records.map((record) => `${record.canonicalProgramKey}::${record.field}`)).size, count * 5)
  assert.ok(requirements.records.every((record) => ['verified-applicable', 'official-not-published'].includes(record.status)))
})

test('Ontario field parser rejects navigation and career-word false positives', () => {
  assert.equal(statusAndDetailForTest('Deadlines Supplementary Applications English Proficiency Applicant Portals', 'application-rounds').status, 'official-not-published')
  assert.equal(statusAndDetailForTest('Interview Series Newsletters and department events', 'portfolio-interview').status, 'official-not-published')
  assert.equal(statusAndDetailForTest('Portfolio Management, Derivatives and Risk Management career track', 'portfolio-interview').status, 'official-not-published')
  assert.equal(statusAndDetailForTest('Language Requirements: See language requirements.', 'language').status, 'official-not-published')
  assert.equal(statusAndDetailForTest('Audition required. Candidates must prepare two monologues.', 'portfolio-interview').status, 'verified-applicable')
  assert.equal(statusAndDetailForTest('Application deadline: February 1, 2027.', 'application-rounds').status, 'verified-applicable')
})
