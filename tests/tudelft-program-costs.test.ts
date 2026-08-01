import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseTuDelftBachelorFees } from '../scripts/adapters/tudelft-program-costs'

test('TU Delft official 2026/2027 page retains both exact Bachelor tuition categories', async () => {
  const html = await readFile(resolve(process.cwd(), 'docs/requirement-evidence/tudelft-tuition-fees-finances.html'), 'utf8')
  assert.deepEqual(parseTuDelftBachelorFees(html), { statutory: 2694, institutional: 19906 })
})
