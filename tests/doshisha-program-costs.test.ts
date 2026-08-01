import test from 'node:test'
import assert from 'node:assert/strict'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programIdentitiesForSchool } from '../src/data/programIdentities'

const schoolId='catalog-japan-27'

test('Doshisha maps the official 2027 first-year payment table to every exact department',()=>{
  const programs=programIdentitiesForSchool(schoolId),coverage=programCostCoverageForSchool(schoolId)!
  assert.equal(programs.length,34);assert.equal(coverage.status,'complete');assert.equal(coverage.evidenceCount,34);assert.equal(coverage.fixedCount,34);assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){const fee=costEvidenceForProgramIdentity(schoolId,program)!;assert.equal(fee.status,'verified-fixed');assert.equal(fee.currency,'JPY');assert.equal(fee.academicYear,'2027 entry');assert.match(fee.sourceUrl,/doshisha\.ac\.jp\/admissions_undergrad\/procedure\/payment/);assert.match(fee.note,/one-time JPY 200,000 admission fee/)}
})

test('Doshisha preserves exact department fee exceptions and the Global Communications caveat',()=>{
  const programs=programIdentitiesForSchool(schoolId)
  const fee=(name:string)=>costEvidenceForProgramIdentity(schoolId,programs.find(program=>program.officialName===name)!)!
  assert.equal(fee('文学部 英文学科').max,1203000)
  assert.equal(fee('文学部 哲学科').max,1202000)
  assert.equal(fee('文学部 国文学科').max,1204000)
  assert.equal(fee('理工学部 数理システム学科').max,1731000)
  assert.equal(fee('理工学部 インテリジェント情報工学科').max,1808000)
  assert.equal(fee('生命医科学部 医工学科').max,1815000)
  const globalCommunication=fee('グローバル・コミュニケーション学部 グローバル・コミュニケーション学科')
  assert.equal(globalCommunication.max,1338000);assert.match(globalCommunication.note,/Study Abroad costs are additionally required/);assert.match(globalCommunication.note,/No amount is added/)
})
