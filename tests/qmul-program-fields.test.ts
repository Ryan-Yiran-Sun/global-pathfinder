import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { parseQmulPageFields } from '../scripts/adapters/qmul-program-fields'

test('QMUL exact-page parser preserves current-year fee non-publication and programme exceptions', async () => {
  const snapshot = JSON.parse(await readFile(resolve(process.cwd(), 'docs/requirement-evidence/qmul/2027-program-pages/all-program-pages.official.json'), 'utf8')) as { records: Array<{ name: string; award: string; url: string; title: string; body: string }> }
  assert.equal(snapshot.records.length, 118)
  const aerospace = parseQmulPageFields(snapshot.records.find((row) => row.name === 'Aerospace Engineering')!)
  assert.equal(aerospace.feePending, true)
  assert.match(aerospace.typicalOffer, /AAB/)
  assert.match(aerospace.prerequisite, /Mathematics.*Physics or Chemistry/)
  const medicine = parseQmulPageFields(snapshot.records.find((row) => row.name === 'Medicine (5 Year Programme)')!)
  assert.match(medicine.ucat, /Fourth decile/)
  assert.match(medicine.octoberDeadline, /15 October/)
  const appliedFinance = parseQmulPageFields(snapshot.records.find((row) => row.name === 'Applied Finance')!)
  assert.equal(appliedFinance.employerPays, true)
})
