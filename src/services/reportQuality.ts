import type { PlanningReport, SchoolRecord } from '../types'
import { reportPortfolioCounts, verifiedProgramsForDestination } from '../features/report/reportPortfolio'

export interface ReportQualityIssue {
  code:string
  detail:string
}

const europeanCountries=new Set(['Netherlands','Ireland','Germany','France','Switzerland','Italy','Finland','Sweden','Denmark','Norway','Spain','Nordic Europe'])
const destinationMatches=(school:SchoolRecord,destination:string)=>destination==='Europe'
  ? school.region==='Continental Europe'||europeanCountries.has(school.country)
  : school.country===destination

export const auditPlanningReport=(report:PlanningReport):ReportQualityIssue[]=>{
  const issues:ReportQualityIssue[]=[]
  const add=(code:string,detail:string)=>issues.push({code,detail})
  const selected=(report.profile.countries.value||[]).filter(value=>value!=='unsure')
  const excluded=(report.profile.excludedCountries.value||[]).filter(value=>value!=='none')
  const selectedSet=new Set(selected)
  const recommendationKeys=new Set<string>()
  const researchKeys=new Set<string>()
  const explicitSubjects=(report.profile.proposedMajors.value||[]).filter(Boolean)

  if(!report.readiness.ready)add('readiness','A report was produced from an unready profile.')
  if(selected.some(destination=>excluded.includes(destination)))add('destination-conflict','A destination is both selected and excluded.')
  if(new Set(report.countryStrategy.map(item=>item.country)).size!==report.countryStrategy.length)add('duplicate-country-strategy','Country strategy contains duplicate destinations.')
  if(report.countryStrategy.some(item=>!selectedSet.has(item.country)))add('unexpected-country-strategy','Country strategy contains a destination that the user did not select.')
  if(selected.some(destination=>!report.countryStrategy.some(item=>item.country===destination)))add('missing-country-strategy','A selected destination has no strategy section.')
  const destinationTerms:Record<string,RegExp>={
    'United States':/\bUS\b|United States|美国|美國|Common App/i,
    'United Kingdom':/\bUK\b|United Kingdom|英国|英國|UCAS/i,
    Canada:/Canada|加拿大/i,
    Singapore:/Singapore|新加坡/i,
    Japan:/Japan|日本|EJU/i,
    Australia:/Australia|澳大利亚|澳大利亞/i,
    'Hong Kong':/Hong Kong|香港/i,
  }
  const selectedDestinationTerms=selected.map(destination=>destinationTerms[destination]).filter((term):term is RegExp=>Boolean(term))
  const workflowText=[...(report.gradeSpecificPlan?.counselorChecks||[]),...report.timeline.flatMap(item=>[item.title,item.action,...(item.deliverables||[])])].join(' ')
  for(const [destination,term] of Object.entries(destinationTerms)){
    if(selectedSet.has(destination)||selectedDestinationTerms.some(selectedTerm=>selectedTerm.source===term.source))continue
    if(term.test(workflowText))add('unexpected-workflow-destination',`Workflow text references ${destination}, which the user did not select.`)
  }

  for(const item of report.recommendations){
    const program=item.programRecord
    if(!program)add('formal-program-missing',`${item.school.name} has no exact program record.`)
    if(!selected.some(destination=>destinationMatches(item.school,destination)))add('formal-destination',`${item.school.name} is outside the selected destination pool.`)
    if(excluded.some(destination=>destinationMatches(item.school,destination)))add('excluded-formal-destination',`${item.school.name} is in an excluded destination.`)
    if(!Number.isFinite(item.score))add('formal-score',`${item.school.name} has a non-finite score.`)
    if(program){
      const key=program.id||program.programUrl
      if(recommendationKeys.has(key))add('duplicate-formal-program',`${item.school.name} · ${item.program} appears more than once.`)
      recommendationKeys.add(key)
      if(program.verification==='needs-review'||!/^https:\/\//.test(program.programUrl))add('formal-evidence',`${item.school.name} · ${item.program} lacks a verified HTTPS program identity.`)
      if(explicitSubjects.length&&item.specializationFit.level==='broad')add('specific-intent-substitution',`${item.school.name} · ${item.program} is only broadly adjacent to the explicit subject intent: ${explicitSubjects.join(' / ')}.`)
      if(item.eligibility.english==='met'){
        const requirement=program.languageRequirements.find(value=>value.minimumOverall)
        const score=report.profile.englishTest.value
        const missingComponent=Object.keys(requirement?.minimumComponents||{}).some(component=>typeof score?.[component as keyof typeof score]!=='number')
        const failedComponent=Object.entries(requirement?.minimumComponents||{}).some(([component,minimum])=>(score?.[component as keyof typeof score] as number)<minimum)
        if(!requirement?.minimumOverall||!score?.overall||score.estimated||score.overall<requirement.minimumOverall||missingComponent||failedComponent)add('english-overclaim',`${item.school.name} · ${item.program} marks English as met without a verified test, overall score and every published component.`)
      }
    }
    if(item.eligibility.academic==='comfortable'&&['rough','estimate'].includes(report.profile.assessmentConfidence.value||''))add('academic-overclaim',`${item.school.name} · ${item.program} is marked academically comfortable from provisional attainment.`)
  }

  for(const candidate of report.researchCandidates||[]){
    if(!selectedSet.has(candidate.destination))add('research-destination',`${candidate.school.name} is attached to an unselected destination.`)
    if(excluded.some(destination=>destinationMatches(candidate.school,destination)))add('excluded-research-destination',`${candidate.school.name} is in an excluded destination.`)
    for(const program of candidate.exactPrograms||[]){
      const key=program.id||program.programUrl
      if(researchKeys.has(key))add('duplicate-research-program',`${candidate.school.name} · ${program.officialName} appears more than once in research candidates.`)
      researchKeys.add(key)
      if(!/^https:\/\//.test(program.programUrl))add('research-evidence',`${candidate.school.name} · ${program.officialName} lacks an HTTPS official program URL.`)
      if(explicitSubjects.length&&(program.fitScore||0)<55)add('specific-intent-research-substitution',`${candidate.school.name} · ${program.officialName} does not clear the explicit-subject fit floor for ${explicitSubjects.join(' / ')}.`)
      const assessment=program.preliminaryAssessment
      if(!assessment)continue
      if(!Number.isFinite(assessment.confidenceScore)||assessment.confidenceScore<0||assessment.confidenceScore>.69)add('preliminary-confidence',`${candidate.school.name} · ${program.officialName} has an invalid preliminary confidence.`)
      if(assessment.evidenceCoverage.completed>assessment.evidenceCoverage.total)add('preliminary-coverage',`${candidate.school.name} · ${program.officialName} has impossible evidence coverage.`)
      if(assessment.tier==='safety'&&(['Grade 9','Grade 10'].includes(report.profile.grade.value||'')||assessment.evidenceCoverage.fields.academic!=='verified'))add('preliminary-safety-overclaim',`${candidate.school.name} · ${program.officialName} is marked safer without mature verified academic evidence.`)
    }
  }

  const portfolio=reportPortfolioCounts(report)
  if(portfolio.counts.reach+portfolio.counts.match+portfolio.counts.safety!==report.recommendations.length+portfolio.preliminaryProgramCount)add('portfolio-counts','Tier totals do not reconcile to formal plus preliminary programs.')
  if(portfolio.verifiedProgramTotal!==report.recommendations.length+portfolio.researchProgramCount)add('verified-program-counts','Verified program total does not reconcile to formal plus research programs.')
  for(const strategy of report.countryStrategy){
    const derived=verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],strategy.country)
    if(strategy.verifiedProgramCount!==derived.verifiedProgramTotal||strategy.fullyComparedProgramCount!==derived.comparisonCount)add('country-counts',`${strategy.country} persisted counts disagree with the report programs.`)
  }

  for(const item of report.timeline){
    if(item.evidenceStatus==='verified-date'&&(!item.sourceUrl?.startsWith('https://')||!item.checkedAt))add('timeline-evidence',`${item.title} claims a verified date without source metadata.`)
  }
  for(const row of report.applicationPlan){
    if(!report.timeline.some(item=>item.taskType==='school-deadline'&&item.schoolName===row.schoolName&&item.programName===row.programName))add('application-plan-orphan',`${row.schoolName} · ${row.programName} has no matching timeline item.`)
  }

  if(report.recommendations.length&&!report.decisionSummary.headline.includes(report.recommendations[0].school.name))add('decision-leader','Decision summary does not name the leading exact recommendation.')
  if(!report.recommendations.length&&!/候选研究|候選研究|candidate-research/i.test(report.decisionSummary.headline))add('research-boundary','A report without formal recommendations does not clearly identify research mode.')
  const coreDecisionText=[report.decisionSummary.headline,report.diagnosis.summary,...report.countryStrategy.map(item=>item.rationale)].join(' ').toLowerCase()
  for(const subject of explicitSubjects)if(!coreDecisionText.includes(subject.toLowerCase()))add('specific-intent-omission',`The report does not carry the explicit subject “${subject}” into its core decision sections.`)
  return issues
}

export const assertPlanningReportQuality=(report:PlanningReport)=>{
  const issues=auditPlanningReport(report)
  if(issues.length)throw new Error(`Report quality gate failed: ${issues.map(issue=>`${issue.code}: ${issue.detail}`).join(' | ')}`)
}
