import assert from 'node:assert/strict'
import test from 'node:test'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../src/data/programCosts'
import { programIdentitiesForSchool } from '../src/data/programIdentities'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity } from '../src/data/programRequirements'

const programs=programIdentitiesForSchool('polyu')
const named=(fragment:string,route:'international'|'senior')=>{const found=programs.find(program=>program.officialName.includes(fragment)&&program.programUrl.includes(route==='international'?'/international/':'/non-jupas-adhd-grad/'));assert.ok(found,`missing ${fragment} ${route}`);return found}

test('PolyU closes every exact fee state while keeping local Senior Year routes inapplicable internationally',()=>{
  const coverage=programCostCoverageForSchool('polyu')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,195)
  assert.equal(coverage.evidenceCount,103)
  assert.equal(coverage.fixedCount,46)
  assert.equal(coverage.excludedCount,92)
  assert.equal(coverage.unresolvedCount,0)
  const design=costEvidenceForProgramIdentity('polyu',named('Design (Advertising Design','international'))!
  assert.equal(design.status,'verified-fixed')
  assert.equal(design.currency,'HKD')
  assert.equal(design.max,200000)
  assert.equal(design.academicYear,'2026-27')
  const senior=costEvidenceForProgramIdentity('polyu',named('Design (Advertising Design)','senior'))!
  assert.equal(senior.status,'not-applicable')
})

test('PolyU closes 46 international routes x five fields plus 57 explicit local-only routes',()=>{
  const coverage=programRequirementCoverageForSchool('polyu')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,103)
  assert.equal(coverage.applicableProgramCount,46)
  assert.equal(coverage.notApplicableProgramCount,57)
  assert.equal(coverage.evidenceCount,287)
  assert.equal(coverage.unresolvedCount,0)
  const design=requirementEvidenceForProgramIdentity('polyu',named('Design (Advertising Design','international'))
  assert.equal(design.length,5)
  assert.ok(design.some(record=>record.field==='portfolio-interview'&&record.status==='verified-applicable'&&/softcopy portfolio/.test(record.detail)&&/Zoom Interview/.test(record.detail)))
  assert.ok(design.some(record=>record.field==='application-rounds'&&/2026-05-15/.test(record.detail)))
  assert.ok(design.some(record=>record.field==='language'&&/TOEFL iBT 80/.test(record.detail)&&/IELTS Academic overall 6\.0/.test(record.detail)))
  const architecture=requirementEvidenceForProgramIdentity('polyu',named('Architectural Studies','international'))
  assert.ok(architecture.some(record=>record.field==='portfolio-interview'&&/portfolio/.test(record.detail)&&/aptitude test/.test(record.detail)))
  const building=requirementEvidenceForProgramIdentity('polyu',named('Building Sciences and Engineering','international'))
  assert.ok(building.some(record=>record.field==='subject-prerequisites'&&/Physics subject are preferred/.test(record.detail)&&/not an absolute prerequisite/.test(record.detail)))
  const senior=requirementEvidenceForProgramIdentity('polyu',named('Design (Advertising Design)','senior'))
  assert.equal(senior.length,1)
  assert.equal(senior[0].status,'verified-not-applicable')
})
