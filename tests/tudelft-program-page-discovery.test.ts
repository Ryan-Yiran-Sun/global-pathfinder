import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseTuDelftEvidenceLinks } from '../scripts/fetch-tudelft-program-pages'

test('TU Delft project-page discovery follows the actual enrolment spelling and deduplicates links', async () => {
  const html = await readFile(resolve(process.cwd(), 'docs/catalog-evidence/next-batch/tudelft-aerospace.html'), 'utf8')
  const links = parseTuDelftEvidenceLinks(html, 'https://www.tudelft.nl/en/onderwijs/opleidingen/bachelors/ae/bsc-aerospace-engineering')
  assert.equal(new Set(links.map((row) => row.url)).size, links.length)
  assert.ok(links.some((row) => /admission-requirements$/.test(row.url)))
  assert.ok(links.some((row) => /selection-procedure$/.test(row.url)))
  assert.ok(links.some((row) => /tuition-and-additional-fees$/.test(row.url)))
})
