import test from 'node:test'
import assert from 'node:assert/strict'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

test('Kyushu reconciles all 2027 Japanese identities and route-distinct English paths',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-japan-5')!,programs=programIdentitiesForSchool('catalog-japan-5')
  assert.equal(coverage.status,'complete');assert.equal(coverage.discoveredCount,46);assert.equal(coverage.verifiedCount,46);assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount);assert.equal(programs.length,46)
  assert.ok(programs.some(p=>p.officialName==='Design — Media Design Course'))
  assert.ok(programs.some(p=>p.officialName==='Engineering — Department of Aeronautics and Astronautics'))
  assert.equal(programs.filter(p=>p.officialName.startsWith('International Undergraduate Program')).length,6)
})

test('Kyushu maps the explicit School tuition row to every current identity',()=>{
  const coverage=programCostCoverageForSchool('catalog-japan-5')!,programs=programIdentitiesForSchool('catalog-japan-5')
  assert.equal(coverage.status,'complete');assert.equal(coverage.evidenceCount,46);assert.equal(coverage.unresolvedCount,0)
  for(const program of programs){const fee=costEvidenceForProgramIdentity('catalog-japan-5',program);assert.equal(fee?.max,535800);assert.equal(fee?.currency,'JPY');assert.match(fee?.rawStatement||'',/267,900 Yen half-year/)}
})

test('Kyushu closes all five fields without crossing admissions routes',()=>{
  const coverage=programRequirementCoverageForSchool('catalog-japan-5')!,programs=programIdentitiesForSchool('catalog-japan-5')
  assert.equal(coverage.status,'complete');assert.equal(coverage.evidenceCount,230);assert.equal(coverage.unresolvedCount,0)
  const english=programs.find(p=>p.officialName==='International Undergraduate Program — Civil Engineering')!
  const fields=requirementEvidenceForProgramIdentity('catalog-japan-5',english)
  assert.equal(fields.length,5);assert.equal(fields.find(x=>x.field==='application-rounds')?.status,'verified-applicable');assert.match(fields.find(x=>x.field==='application-rounds')?.rawStatement||'',/December 7, 2026 - December 11, 2026/)
  const japanese=programs.find(p=>p.officialName==='Design — Media Design Course')!
  assert.ok(requirementEvidenceForProgramIdentity('catalog-japan-5',japanese).every(x=>x.status==='official-not-published'))
})
