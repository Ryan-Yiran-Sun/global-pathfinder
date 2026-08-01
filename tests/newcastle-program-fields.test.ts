import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import { parseNewcastlePageFields } from '../scripts/adapters/newcastle-program-fields'

test('Newcastle exact-page parser retains fees, offers and genuine selection exceptions', async () => {
  const snapshot = JSON.parse(await readFile(resolve(process.cwd(), 'docs/requirement-evidence/newcastle/2026-27-program-pages/all-program-pages.official.json'), 'utf8')) as { records: Array<{ code: string; name: string; url: string; title: string; body: string }> }
  const accounting = parseNewcastlePageFields(snapshot.records.find((row) => row.code === 'N400')!)
  assert.equal(accounting.fee, 25_750)
  assert.match(accounting.aLevel, /AAB/)
  const architecture = parseNewcastlePageFields(snapshot.records.find((row) => row.code === 'K100')!)
  assert.match(architecture.selection, /portfolio/i)
  const medicine = parseNewcastlePageFields(snapshot.records.find((row) => row.code === 'A101')!)
  assert.equal(medicine.fee, 57_300)
  assert.match(medicine.graduateOffer, /2\.1/)
  assert.match(medicine.ucat, /UCAT/)
})
