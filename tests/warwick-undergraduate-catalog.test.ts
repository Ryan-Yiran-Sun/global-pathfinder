import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseWarwickUndergraduateCatalog } from '../scripts/adapters/warwick-undergraduate-catalog'

test('Warwick official 2027 SiteBuilder API closes all 192 visible course records', async () => {
  const json = await readFile(resolve(process.cwd(), 'docs/catalog-evidence/next-batch/warwick-course-list.json'), 'utf8')
  const rows = parseWarwickUndergraduateCatalog(json)
  assert.equal(rows.length, 192)
  assert.equal(new Set(rows.map((row) => row.id)).size, 192)
  assert.equal(new Set(rows.map((row) => row.programUrl)).size, 190)
  assert.ok(rows.some((row) => row.officialName === 'Accounting and Finance BSc'))
  assert.ok(rows.some((row) => row.officialName === 'Systems Engineering MEng'))
  assert.ok(rows.some((row) => row.officialName === 'Theatre and Performance Studies BA'))
})
