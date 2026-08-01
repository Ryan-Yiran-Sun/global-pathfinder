import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseTuDelftBachelorProgrammes } from '../scripts/adapters/tudelft-undergraduate-catalog'

test('TU Delft official directory closes all 17 Bachelor programme cards', async () => {
  const html = await readFile(resolve(process.cwd(), 'docs/catalog-evidence/next-batch/tudelft-bachelors.html'), 'utf8')
  const rows = parseTuDelftBachelorProgrammes(html)
  assert.equal(rows.length, 17)
  assert.equal(new Set(rows.map((row) => row.programUrl)).size, 17)
  assert.equal(rows.filter((row) => row.teachingLanguage === 'English').length, 4)
  assert.ok(rows.some((row) => row.officialName === 'Aerospace Engineering'))
  assert.ok(rows.some((row) => row.officialName === 'Computer Science & Engineering'))
  assert.ok(rows.some((row) => row.officialName === 'Systems Engineering, Policy Analysis & Management'))
})

test('TU Delft parser refuses a page without the institution-wide complete-directory statement', () => {
  assert.throws(() => parseTuDelftBachelorProgrammes('<a href="/bachelors/example" class="card"><h3>Example</h3></a>'), /complete-directory statement/)
})
