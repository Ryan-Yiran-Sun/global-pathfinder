import test from 'node:test'
import assert from 'node:assert/strict'
import { costEvidenceForProgramUrl, programCostCoverageForSchool } from '../src/data/programCosts'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const schoolId='catalog-japan-20'

test('Ochanomizu current denominator closes 14 admitting departments and two explicit exclusions',()=>{
  const coverage=programCatalogCoverageForSchool(schoolId)!,programs=programIdentitiesForSchool(schoolId)
  assert.equal(coverage.status,'complete');assert.equal(coverage.discoveredCount,16);assert.equal(coverage.verifiedCount,14);assert.equal(coverage.excludedCount,2);assert.equal(programs.length,14)
  assert.ok(programs.some(program=>program.officialName==='Department of Human-Centered Engineering'))
  assert.ok(programs.some(program=>program.officialName==='Department of Culture and Information Engineering'))
  assert.equal(programs.some(program=>/Human-Environmental Sciences/.test(program.officialName)),false)
  assert.equal(programs.some(program=>/Global Studies/.test(program.officialName)),false)
})

test('Ochanomizu preserves the proposed 2027 tuition boundary for every department',()=>{
  const coverage=programCostCoverageForSchool(schoolId)!,programs=programIdentitiesForSchool(schoolId)
  assert.equal(coverage.status,'complete');assert.equal(coverage.evidenceCount,14);assert.equal(coverage.indicativeCount,14);assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){const fee=costEvidenceForProgramUrl(schoolId,program.programUrl)!;assert.equal(fee.status,'verified-indicative');assert.equal(fee.currency,'JPY');assert.equal(fee.max,642960);assert.match(fee.academicYear,/Proposed|final decision/);assert.match(fee.note,/not a final fixed fee/)}
})

test('Ochanomizu closes five current-cycle field states without inventing subject or language thresholds',()=>{
  const programs=programIdentitiesForSchool(schoolId),coverage=programRequirementCoverageForSchool(schoolId)!
  assert.equal(coverage.status,'complete');assert.equal(coverage.catalogProgramCount,14);assert.equal(coverage.evidenceCount,70);assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){const evidence=requirementEvidenceForProgramIdentity(schoolId,program);assert.equal(evidence.length,5);assert.ok(evidence.some(record=>record.field==='academic'&&record.status==='verified-applicable'));assert.ok(evidence.some(record=>record.field==='subject-prerequisites'&&record.status==='official-not-published'));assert.ok(evidence.some(record=>record.field==='language'&&record.status==='official-not-published'));assert.ok(evidence.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&record.sourceUrl.endsWith('R09shihiryu.pdf')&&/not yet been safely transcribed/.test(record.detail)))}
  const performing=programs.find(program=>program.officialName==='Department of Performing Arts')!
  assert.ok(requirementEvidenceForProgramIdentity(schoolId,performing).some(record=>record.field==='portfolio-interview'&&record.status==='verified-applicable'&&/Dance Education/.test(record.detail)))
})
