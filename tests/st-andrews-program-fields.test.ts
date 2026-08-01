import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseStAndrewsPageFields } from '../scripts/adapters/st-andrews-program-fields'

const pages = JSON.parse(readFileSync('docs/requirement-evidence/st-andrews/program-pages/all-program-pages.official.json', 'utf8')).records
const page = (name: string) => pages.find((record: { name: string }) => record.name.includes(name))

test('St Andrews parser retains overseas fee and distinct standard/minimum offers', () => {
  const parsed = parseStAndrewsPageFields(page('Social Anthropology MA'))
  assert.equal(parsed.fee, 33250)
  assert.match(parsed.aLevel, /AAB/)
  assert.match(parsed.minimumAlevel, /ABB/)
  assert.match(parsed.ib, /36/)
})

test('St Andrews parser retains joint science subject prerequisites', () => {
  const parsed = parseStAndrewsPageFields(page('Biology and Computer Science'))
  assert.match(parsed.subjectPrerequisite, /Biology/i)
  assert.match(parsed.subjectPrerequisite, /Mathematics/i)
})
