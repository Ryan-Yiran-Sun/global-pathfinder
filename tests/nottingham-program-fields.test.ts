import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseNottinghamPageFields } from '../scripts/adapters/nottingham-program-fields'

const pages = JSON.parse(readFileSync('docs/requirement-evidence/nottingham/2027-program-pages/all-program-pages.official.json', 'utf8')).records
const page = (name: string) => pages.find((record: { name: string }) => record.name.includes(name))

test('Nottingham parser keeps international fee separate from home fee', () => {
  const parsed = parseNottinghamPageFields(page('Computer Science BSc'))
  assert.equal(parsed.fee, 33500)
  assert.equal(parsed.aLevel, 'A*AA')
  assert.match(parsed.english, /^6\.5/)
})

test('Nottingham parser retains genuine programme selection requirements', () => {
  const architecture = parseNottinghamPageFields(page('Architecture BArch'))
  const pharmacy = parseNottinghamPageFields(page('Pharmacy MPharm'))
  assert.match(architecture.portfolio, /16 images/i)
  assert.match(pharmacy.interview, /multi-mini interview/i)
  assert.match(pharmacy.subjectPrerequisite, /chemistry/i)
})
