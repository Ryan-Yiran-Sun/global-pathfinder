import assert from 'node:assert/strict'
import test from 'node:test'
import { parsePolimiFields, parsePolitoFields } from '../scripts/adapters/italy-polimi-polito-program-fields'

test('Polimi metadata is not misclassified as an admissions threshold', () => {
  const parsed = parsePolimiFields('Livello Laurea Durata 3 Anni Lingua Italiano Campus Milano Bovisa Classe di laurea Classe di laurea L-4 Come accedere Scopri Costi e borse')
  assert.match(parsed.programmeClassification, /L-4/)
  assert.equal(parsed.teachingLanguage, 'Italiano')
  assert.equal(parsed.academic, '')
  assert.equal(parsed.language, '')
  assert.equal(parsed.selection, '')
  assert.equal(parsed.application, '')
})

test('Polito fields preserve exact mandatory admission-test statement', () => {
  const parsed = parsePolitoFields("Degree: Bachelor's degree Academic Year: 2026/2027 Language: Italian Admissions: Capped number of students, mandatory admission test Academic advisor: Name Degree code: L-8: INFORMATION TECHNOLOGY ENGINEERING Department: D")
  assert.match(parsed.programmeClassification, /Bachelor/)
  assert.equal(parsed.teachingLanguage, 'Italian')
  assert.equal(parsed.academic, '')
  assert.equal(parsed.language, '')
  assert.equal(parsed.selection, 'Capped number of students, mandatory admission test')
  assert.equal(parsed.application, '')
})
