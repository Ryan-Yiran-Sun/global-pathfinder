import type { ProgramRequirementCoverage, ProgramRequirementEvidence } from '../../src/types'
import { updateJsonAtomic } from './atomic-json'

type Failure={schoolId:string;programUrl:string;canonicalProgramKey?:string;field:ProgramRequirementEvidence['field'];reason:string;checkedAt:string}
type Snapshot={generatedAt:string;checkedAt:string;methodology:string;records:ProgramRequirementEvidence[];coverage:ProgramRequirementCoverage[];unresolved:Failure[]}
export type RequirementReconciliation={schoolId:string;records:ProgramRequirementEvidence[];unresolved:Failure[];catalogProgramCount:number;applicableProgramCount:number;notApplicableProgramCount:number;requiredFields:ProgramRequirementEvidence['field'][];checkedAt:string;methodology:string;note:string}

const compact=(value:string)=>value.replace(/\s+/g,' ').trim()
const concreteLanguageEvidence=/(ielts|toefl|duolingo|pte|cambridge english|cefr|\b[abc][12]\b|proficien|language (?:requirement|eligibility)|required level|minimum (?:score|grade)|test score|must meet|mother tongue|approved exemption)/i
const teachingLanguageOnly=/(teaching language|language of instruction|medium of instruction|taught in)/i
const concreteSelectionEvidence=/(portfolio|interview|audition|admission(?:s)? (?:test|exam)|entrance (?:test|exam)|selection (?:test|exam|day)|\btolc\b|\bsat\b|\bact\b|written test|aptitude test)/i
const genericAccessLabel=/(open access|restricted access|limited access|locally programmed|nationally programmed|programmed access|free admission|access mode)/i
const concreteRoundEvidence=/(deadline|application (?:opens?|closes?|period|window|round)|rolling|early action|early decision|regular decision|\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|\b\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?\b)/i

export const assertRequirementEvidenceSemantics=(record:ProgramRequirementEvidence)=>{
  if(record.status!=='verified-applicable')return
  const evidence=compact(`${record.detail} ${record.rawStatement}`)
  if(record.field==='language'&&teachingLanguageOnly.test(evidence)&&!concreteLanguageEvidence.test(evidence)){
    throw new Error(`${record.schoolId}: teaching language is not an applicant language requirement: ${record.canonicalProgramKey}`)
  }
  if(record.field==='portfolio-interview'&&genericAccessLabel.test(evidence)&&!concreteSelectionEvidence.test(evidence)){
    throw new Error(`${record.schoolId}: generic access metadata is not a portfolio/interview/test requirement: ${record.canonicalProgramKey}`)
  }
  if(record.field==='application-rounds'&&!concreteRoundEvidence.test(evidence)){
    throw new Error(`${record.schoolId}: application-round evidence has no concrete date, window or named round: ${record.canonicalProgramKey}`)
  }
}

export const importRequirementReconciliation=async(result:RequirementReconciliation,path:string)=>{
  const expected=result.applicableProgramCount*result.requiredFields.length+result.notApplicableProgramCount
  if(result.catalogProgramCount!==result.applicableProgramCount+result.notApplicableProgramCount)throw new Error(`${result.schoolId}: requirement program denominator failed.`)
  const fieldSlot=(identityKey:string,field:ProgramRequirementEvidence['field'])=>`${identityKey.toLowerCase().replace(/\/$/,'')}::${field}`
  const evidenceSlots=new Set(result.records.map(record=>fieldSlot(record.canonicalProgramKey||record.programUrl,record.field)))
  const unresolvedSlots=new Set(result.unresolved.map(record=>fieldSlot(record.canonicalProgramKey||record.programUrl,record.field)))
  for(const record of result.records)assertRequirementEvidenceSemantics(record)
  for(const slot of evidenceSlots)if(unresolvedSlots.has(slot))throw new Error(`${result.schoolId}: requirement field is both evidenced and unresolved: ${slot}`)
  if(expected!==evidenceSlots.size+unresolvedSlots.size)throw new Error(`${result.schoolId}: requirement field invariant failed: ${expected} expected != ${evidenceSlots.size} evidenced field slots + ${unresolvedSlots.size} unresolved field slots.`)
  const coverage:ProgramRequirementCoverage={schoolId:result.schoolId,status:result.unresolved.length?'partial':'complete',catalogProgramCount:result.catalogProgramCount,requiredFields:result.requiredFields,applicableProgramCount:result.applicableProgramCount,notApplicableProgramCount:result.notApplicableProgramCount,evidenceCount:result.records.length,unresolvedCount:result.unresolved.length,checkedAt:result.checkedAt,methodology:result.methodology,note:result.note}
  await updateJsonAtomic<Snapshot>(path,snapshot=>{
    snapshot.records=[...snapshot.records.filter(record=>record.schoolId!==result.schoolId),...result.records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName)||a.field.localeCompare(b.field))
    snapshot.coverage=[...snapshot.coverage.filter(record=>record.schoolId!==result.schoolId),coverage]
    snapshot.unresolved=[...snapshot.unresolved.filter(record=>record.schoolId!==result.schoolId),...result.unresolved]
    snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=result.checkedAt
    return snapshot
  })
  return coverage
}
