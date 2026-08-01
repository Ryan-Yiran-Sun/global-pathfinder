import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseWarwickPublishedOverseasFeeState } from '../scripts/adapters/warwick-program-costs'

test('Warwick exact 2027 course page preserves unpublished current fees and prior-year bands separately', async () => {
  const html = await readFile(resolve(process.cwd(), 'docs/requirement-evidence/warwick/study-undergraduate-courses-bsc-accounting-finance.html'), 'utf8')
  assert.deepEqual(parseWarwickPublishedOverseasFeeState(html), { nextYearNotSet: true, band1: true, band2: true })
})
