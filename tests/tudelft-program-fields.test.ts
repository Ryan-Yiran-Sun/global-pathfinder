import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { parseTuDelftCommonRules, parseTuDelftSubjectMatrix } from '../scripts/adapters/tudelft-program-fields'

test('TU Delft official matrix retains all 16 published programme subject rows', async () => {
  const directory = resolve(process.cwd(), 'docs/requirement-evidence/tudelft')
  const admission = await readFile(resolve(directory, 'international--admission-requirements.html'), 'utf8')
  const matrix = parseTuDelftSubjectMatrix(admission)
  assert.equal(matrix.size, 16)
  assert.deepEqual(matrix.get('aerospace engineering'), ['Mathematics', 'Physics'])
  assert.deepEqual(matrix.get('nanobiology'), ['Mathematics', 'Physics', 'Chemistry', 'Biology'])
})

test('TU Delft common-rule assertions cover language, deadlines and pending Health registration', async () => {
  const directory = resolve(process.cwd(), 'docs/requirement-evidence/tudelft')
  const [admission, application, dates, health] = await Promise.all(['international--admission-requirements.html', 'international--application-procedure.html', 'international--dates-deadlines.html', 'health-and-technology--dutch-homepage.html'].map((file) => readFile(resolve(directory, file), 'utf8')))
  assert.ok(Object.values(parseTuDelftCommonRules(admission, application, dates, health)).every(Boolean))
})
