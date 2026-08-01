import assert from 'node:assert/strict'
import test from 'node:test'
import type { ProgramRequirementEvidence } from '../src/types'
import { assertRequirementEvidenceSemantics } from '../scripts/lib/requirement-reconciliation'

const record=(field:ProgramRequirementEvidence['field'],detail:string):ProgramRequirementEvidence=>({
  id:`requirement-test-${field}`,
  schoolId:'semantic-test-school',
  officialName:'Test programme',
  programUrl:'https://example.edu/programme',
  canonicalProgramKey:'https://example.edu/programme',
  audience:'international',
  field,
  status:'verified-applicable',
  academicYear:'2026/27',
  detail,
  rawStatement:detail,
  sourceUrl:'https://example.edu/programme',
  sourceName:'Official programme page',
  checkedAt:'2026-07-30',
  accessMethod:'direct-official-page',
  confidence:.99,
  note:'Semantic import test.',
})

test('teaching language alone cannot close an applicant language requirement',()=>{
  assert.throws(()=>assertRequirementEvidenceSemantics(record('language','Teaching language: English.')),/not an applicant language requirement/)
  assert.doesNotThrow(()=>assertRequirementEvidenceSemantics(record('language','Language of instruction: English. IELTS Academic 6.5 is required.')))
})

test('generic access labels cannot become selection supplements',()=>{
  assert.throws(()=>assertRequirementEvidenceSemantics(record('portfolio-interview','Access mode: locally programmed.')),/generic access metadata/)
  assert.doesNotThrow(()=>assertRequirementEvidenceSemantics(record('portfolio-interview','Restricted access: applicants must complete the TOLC-E admission test.')))
})

test('application-round evidence requires a concrete date, window or named round',()=>{
  assert.throws(()=>assertRequirementEvidenceSemantics(record('application-rounds','See the official admissions page for how to apply.')),/no concrete date/)
  assert.doesNotThrow(()=>assertRequirementEvidenceSemantics(record('application-rounds','Applications close 15 January 2027.')))
})
