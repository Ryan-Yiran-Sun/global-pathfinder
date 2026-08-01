import assert from 'node:assert/strict'
import test from 'node:test'
import { parseFreiburgProgrammePage } from '../scripts/adapters/freiburg-program-fields'

test('Freiburg parser separates teaching language, proficiency, selection and first-semester dates',()=>{
  const parsed=parseFreiburgProgrammePage('Language of instruction German Language requirements German C1 First semester Programme start: Winter Semester Admission: Restricted admission (8 places) Selection procedure Average grade and extracurricular activities Application period: 1 June – 15 July Application: online Higher semesters Application period: other')
  assert.equal(parsed.teachingLanguage,'German')
  assert.equal(parsed.languageRequirement,'German C1')
  assert.match(parsed.selection,/Restricted admission/)
  assert.match(parsed.selection,/Average grade/)
  assert.equal(parsed.applicationPeriod,'1 June – 15 July')
})

test('Freiburg free admission does not become a selection supplement',()=>{
  const parsed=parseFreiburgProgrammePage('Language of instruction German Language requirements German C1 First semester Admission: Without special prerequisites for admission (free admission) Application period: 1 June – 8 October Application: online')
  assert.equal(parsed.selection,'')
  assert.equal(parsed.applicationPeriod,'1 June – 8 October')
})
