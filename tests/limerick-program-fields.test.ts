import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildLimerickEvidence, parseLimerickPageFields } from '../scripts/adapters/limerick-program-fields'
import type { UndergraduateProgramIdentity } from '../src/types'

const pages = JSON.parse(readFileSync('docs/requirement-evidence/limerick/program-pages/all-program-pages.official.json', 'utf8'))
const identities = (JSON.parse(readFileSync('src/data/program-identities.verified.json', 'utf8')).records as UndergraduateProgramIdentity[]).filter((record) => record.schoolId === 'catalog-ireland-3')
const page = (name: string) => pages.records.find((record: { name: string }) => record.name.startsWith(name))

test('Limerick parser retains exact Non-EU fees and does not substitute Medicine EU fee', () => {
  assert.equal(parseLimerickPageFields(page('Computer Science Common Entry')).nonEu, 22596)
  assert.equal(parseLimerickPageFields(page('Architecture - BArch')).nonEu, 22596)
  assert.equal(parseLimerickPageFields(page('Undergraduate Entry Medicine')).nonEu, undefined)
})

test('Limerick parser retains programme selection and inactive states', () => {
  assert.match(parseLimerickPageFields(page('Contemporary Dance')).selection, /Audition required/i)
  assert.match(parseLimerickPageFields(page('Undergraduate Entry Medicine')).selection, /HPAT/i)
  assert.equal(parseLimerickPageFields(page('Cybersecurity Practitioner')).inactive, true)
})

test('Limerick closes every fee and five-field programme slot without averages', () => {
  const result = buildLimerickEvidence(identities, pages)
  assert.equal(result.costs.length, 99)
  assert.equal(result.requirements.length, 495)
  assert.equal(new Set(result.requirements.map((record) => `${record.canonicalProgramKey}::${record.field}`)).size, 495)
  const medicine = result.costs.find((record) => record.officialName.startsWith('Undergraduate Entry Medicine'))
  assert.equal(medicine?.status, 'official-not-published')
  assert.equal(medicine?.currency, undefined)
  const inactive = result.requirements.find((record) => record.officialName.startsWith('Cybersecurity Practitioner') && record.field === 'application-rounds')
  assert.match(inactive?.detail || '', /not currently running/i)
})
