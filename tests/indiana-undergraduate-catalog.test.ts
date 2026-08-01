import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseIndianaBloomingtonBachelors } from '../scripts/adapters/indiana-undergraduate-catalog'

test('Indiana official API closes all 397 Bloomington Bachelor degree rows', async () => {
  const rows = parseIndianaBloomingtonBachelors(await readFile(resolve(process.cwd(), 'docs/catalog-evidence/next-batch/iu-iub-bachelors.json'), 'utf8'))
  assert.equal(rows.length, 397)
  assert.equal(new Set(rows.map((row) => row.url)).size, 389)
  assert.ok(rows.every((row) => row.campus === 'IU Bloomington' && row.diploma_badge === "Bachelor's"))
  assert.ok(rows.some((row) => row.name === 'Accounting' && row.degree === 'Bachelor of Science in Business'))
})
