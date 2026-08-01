import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSapienzaFields } from '../scripts/adapters/sapienza-program-fields'

test('Sapienza parser separates programme metadata from admissions thresholds', () => {
  const parsed = parseSapienzaFields('Bachelor class L-31 Duration 3 years Access procedure Admission test Language English Degree programme code', 'The official call for applications outlines the admission procedures. Your test results may highlight gaps. What you will find: procedures and deadlines to be met; test topics and assessment criteria; instructions for those coming from foreign countries.')
  assert.equal(parsed.programmeClassification, 'L-31 | 3 years')
  assert.equal(parsed.teachingLanguage, 'English')
  assert.equal(parsed.academic, '')
  assert.equal(parsed.subjects, '')
  assert.equal(parsed.language, '')
  assert.match(parsed.selection, /Admission test/)
  assert.match(parsed.selection, /OFA/)
  assert.match(parsed.foreignQualificationRoute, /foreign qualifications/)
  assert.equal(parsed.application, '')
})

test('Sapienza open-access navigation does not become a test or application-round claim',()=>{
  const parsed=parseSapienzaFields('Bachelor class L-20 Duration 3 years Access procedure Open access Language Italian Degree programme code','The official call for applications outlines the admission procedures.')
  assert.equal(parsed.selection,'')
  assert.equal(parsed.application,'')
})
