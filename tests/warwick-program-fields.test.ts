import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseWarwickCourseFields } from '../scripts/adapters/warwick-program-fields'

test('Warwick standard exact page retains qualification offers, English Band and no-interview evidence', async () => {
  const html = await readFile(resolve(process.cwd(), 'docs/requirement-evidence/warwick/study-undergraduate-courses-bsc-accounting-finance.html'), 'utf8')
  const parsed = parseWarwickCourseFields(html)
  assert.equal(parsed.standard, true)
  assert.equal(parsed.aLevel, 'A*AA including A in Maths.')
  assert.match(parsed.ib, /^38 to include 6 in Higher Level Mathematics/)
  assert.equal(parsed.languageBand, 'C')
  assert.equal(parsed.selection, 'none')
  assert.equal(parsed.applicationRoute, 'UCAS')
})

test('Warwick media course retains its actual admissions portfolio', async () => {
  const html = await readFile(resolve(process.cwd(), 'docs/requirement-evidence/warwick/study-undergraduate-courses-ba-media-creative.html'), 'utf8')
  assert.equal(parseWarwickCourseFields(html).selection, 'portfolio')
})

test('Warwick foundation route retains compulsory Selection Day instead of generic no-interview text', async () => {
  const html = await readFile(resolve(process.cwd(), 'docs/requirement-evidence/warwick/study-undergraduate-courses-bsc-accounting-finance-foundation-year.html'), 'utf8')
  assert.equal(parseWarwickCourseFields(html).selection, 'selection-day')
})
