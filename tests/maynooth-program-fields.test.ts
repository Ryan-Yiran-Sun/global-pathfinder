import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildMaynoothEvidence, parseMaynoothPageFields } from '../scripts/adapters/maynooth-program-fields'
import type { UndergraduateProgramIdentity } from '../src/types'

const pages = JSON.parse(readFileSync('docs/requirement-evidence/maynooth/program-pages/all-program-pages.official.json', 'utf8'))
const identities = (JSON.parse(readFileSync('src/data/program-identities.verified.json', 'utf8')).records as UndergraduateProgramIdentity[]).filter((record) => record.schoolId === 'catalog-ireland-4')
const page = (name: string) => pages.records.find((record: { name: string }) => record.name.startsWith(name))

test('Maynooth parser retains exact points, subjects and closing dates', () => {
  const media = parseMaynoothPageFields(page('BA MEDIA STUDIES'))
  assert.match(media.points, /367/)
  assert.match(media.subjects, /H5 English/i)
  assert.match(media.application, /01 July 2026/i)
})

test('Maynooth parser separates genuine selection from generic accommodation wording', () => {
  assert.match(parseMaynoothPageFields(page('BACHELOR OF MUSIC')).selection, /online video audition/i)
  assert.match(parseMaynoothPageFields(page('BACHELOR OF SOCIAL SCIENCE (COMMUNITY AND YOUTH WORK)')).selection, /individual and group interview/i)
  assert.match(parseMaynoothPageFields(page('BA ADULT, COMMUNITY AND FURTHER EDUCATION')).selection, /invited for interview/i)
  assert.equal(parseMaynoothPageFields(page('BA MEDIA STUDIES')).selection, '')
})

test('Maynooth closes every fee and five-field slot without treating incidental amounts as tuition', () => {
  const result = buildMaynoothEvidence(identities, pages)
  assert.equal(result.costs.length, 80)
  assert.equal(result.requirements.length, 400)
  assert.equal(new Set(result.requirements.map((record) => `${record.canonicalProgramKey}::${record.field}`)).size, 400)
  assert.ok(result.costs.every((record) => record.status === 'official-not-published' && record.currency === undefined && record.min === undefined))
  const engineering = result.costs.find((record) => record.officialName.startsWith('BACHELOR OF ENGINEERING'))
  assert.match(engineering?.note || '', /Scholarships/)
})

test('Maynooth retains official alternate application routes', () => {
  assert.match(parseMaynoothPageFields(page('BSC COMPUTER SCIENCE & SOFTWARE ENGINEERING — CSEIEC')).application, /MIEC Team/i)
  assert.match(parseMaynoothPageFields(page('BSOCSC (COMMUNITY AND YOUTH WORK)')).application, /MUAPPLY/i)
  assert.match(parseMaynoothPageFields(page('ETUDES JURIDIQUES/LEGAL STUDIES')).application, /not open to applications by students in Ireland/i)
})
