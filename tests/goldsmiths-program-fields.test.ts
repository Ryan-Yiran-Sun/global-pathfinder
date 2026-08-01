import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseGoldsmithsPageFields } from '../scripts/adapters/goldsmiths-program-fields'

const pages = JSON.parse(readFileSync('docs/requirement-evidence/goldsmiths/program-pages/all-program-pages.official.json', 'utf8')).records
const page = (name: string) => pages.find((record: { name: string }) => record.name.includes(name))

test('Goldsmiths parser retains exact international fee and entry scores', () => {
  const parsed = parseGoldsmithsPageFields(page('Computer Science'))
  assert.equal(parsed.fee, 23000)
  assert.equal(parsed.aLevel, 'CCC')
  assert.match(parsed.ib, /27 points/)
  assert.match(parsed.english, /6\.0/)
})

test('Goldsmiths parser detects genuine art and music selection', () => {
  assert.match(parseGoldsmithsPageFields(page('Fine Art')).selection, /upload a portfolio/i)
  assert.match(parseGoldsmithsPageFields(page('Popular Music')).selection, /online interview/i)
})
