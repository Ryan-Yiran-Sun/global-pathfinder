import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseUccFeeTable, parseUccPageFields } from '../scripts/adapters/ucc-program-fields'

const pages = JSON.parse(readFileSync('docs/requirement-evidence/ucc/program-pages/all-program-pages.official.json', 'utf8')).records
const page = (name: string) => pages.find((record: { name: string }) => record.name.startsWith(name))
test('UCC 2027/28 fee table retains exact code amounts', () => {
  const rows = parseUccFeeTable(readFileSync('docs/cost-evidence/ucc/international-undergraduate-fees-2027-28.official.html', 'utf8'))
  assert.equal(rows.length, 77)
  assert.equal(rows.find((row) => row.codes.includes('CK703'))?.fee, 23314)
  assert.equal(rows.find((row) => row.codes.includes('CK791'))?.fee, 58614)
})
test('UCC parser retains restricted-course interview and deadline', () => {
  const parsed = parseUccPageFields(page('Theatre & Performative Practices'))
  assert.match(parsed.selection, /Admission Interview/i)
  assert.match(parsed.deadline, /1 February/i)
})
