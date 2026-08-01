import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { UndergraduateProgramIdentity } from '../src/types'
import { buildUcdEvidence, parseUcdPageFields } from '../scripts/adapters/ucd-program-fields'

const pages = JSON.parse(readFileSync('docs/requirement-evidence/ucd/program-pages/all-program-pages.official.json', 'utf8'))
const identities = (JSON.parse(readFileSync('src/data/program-identities.verified.json', 'utf8')).records as UndergraduateProgramIdentity[]).filter((record) => record.schoolId === 'ucd')
const page = (name: string) => pages.records.find((record: { name: string }) => record.name.startsWith(name))

test('UCD parser retains exact academic and subject thresholds', () => {
  const computerScience = parseUcdPageFields(page('Computer Science — CSSF'))
  assert.match(computerScience.aLevel, /AAC/)
  assert.match(computerScience.ib, /33/)
  assert.match(computerScience.subjects, /Mathematics/i)
})

test('UCD parser retains veterinary practical experience and route status', () => {
  const vet = parseUcdPageFields(page('Veterinary Medicine — VTS1'))
  assert.match(vet.selection, /60 hours practical experience/i)
  assert.match(vet.application, /Application through CAO/i)
  assert.equal(vet.closed, true)
})

test('UCD closes all exact fee publication and five requirement slots', () => {
  const result = buildUcdEvidence(identities, pages)
  assert.equal(result.costs.length, 165)
  assert.ok(result.costs.every((record) => record.status === 'official-not-published' && record.currency === undefined))
  assert.equal(result.requirements.length, 825)
  assert.equal(new Set(result.requirements.map((record) => `${record.canonicalProgramKey}::${record.field}`)).size, 825)
})
