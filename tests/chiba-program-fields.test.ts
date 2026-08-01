import assert from 'node:assert/strict'
import test from 'node:test'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForSchool } from '../src/data/programRequirements'

test('Chiba retains distinct faculty-route evidence without cross-faculty leakage',()=>{
  const schoolId='catalog-japan-24',programs=programIdentitiesForSchool(schoolId),rows=requirementEvidenceForSchool(schoolId),coverage=programRequirementCoverageForSchool(schoolId)
  assert.equal(programs.length,41)
  assert.equal(rows.length,205)
  assert.equal(coverage?.status,'complete')
  assert.equal(coverage?.unresolvedCount,0)
  const medicine=programs.find(program=>program.officialName==='School of Medicine — Medicine')!
  const horticulture=programs.find(program=>program.officialName==='Faculty of Horticulture — Horticulture')!
  assert.equal(rows.filter(row=>row.canonicalProgramKey===medicine.canonicalProgramKey).length,5)
  assert.equal(rows.filter(row=>row.canonicalProgramKey===horticulture.canonicalProgramKey).length,5)
  const horticultureRows=rows.filter(row=>row.canonicalProgramKey===horticulture.canonicalProgramKey)
  assert.match(horticultureRows.find(row=>row.field==='subject-prerequisites')?.detail||'',/subjects designated by the exact department/)
  assert.match(horticultureRows.find(row=>row.field==='application-rounds')?.detail||'',/2 October through 9 October 2026/)
  const liberalArts=programs.find(program=>program.officialName==='College of Liberal Arts and Sciences — Global Studies')!
  assert.ok(rows.filter(row=>row.canonicalProgramKey===liberalArts.canonicalProgramKey).every(row=>row.status==='official-not-published'&&/does not publish a distinct privately funded international-student selection/.test(row.detail)))
  assert.ok(rows.filter(row=>row.officialName.startsWith('Faculty of Horticulture')).every(row=>!row.detail.includes('Japanese-language proficiency is essential')))
  assert.ok(rows.filter(row=>row.field==='portfolio-interview').every(row=>!/portfolio required|interview required/i.test(row.detail)))
})
