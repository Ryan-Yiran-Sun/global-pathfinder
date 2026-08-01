import type { ProgramCostCoverage, ProgramCostEvidence } from '../../src/types'
import { updateJsonAtomic } from './atomic-json'

type Failure={schoolId:string;programUrl:string;reason:string;checkedAt:string}
type Snapshot={generatedAt:string;checkedAt:string;methodology:string;records:ProgramCostEvidence[];coverage:ProgramCostCoverage[];unresolved:Failure[]}
export type CostReconciliation={schoolId:string;records:ProgramCostEvidence[];unresolved:Failure[];catalogProgramCount?:number;checkedAt:string;methodology:string;note:string;excludedCount:number}

export const importCostReconciliation=async(result:CostReconciliation,path:string)=>{
  const catalogProgramCount=result.catalogProgramCount??result.records.length+result.unresolved.length+result.excludedCount
  if(catalogProgramCount!==result.records.length+result.unresolved.length+result.excludedCount)throw new Error(`${result.schoolId}: fee coverage invariant failed.`)
  const coverage:ProgramCostCoverage={schoolId:result.schoolId,status:result.unresolved.length?'partial':'complete',catalogProgramCount,evidenceCount:result.records.length,fixedCount:result.records.filter(record=>record.status==='verified-fixed').length,rangeCount:result.records.filter(record=>record.status==='verified-range').length,variableCount:result.records.filter(record=>record.status==='verified-variable').length,indicativeCount:result.records.filter(record=>record.status==='verified-indicative').length,notPublishedCount:result.records.filter(record=>record.status==='official-not-published').length,excludedCount:result.excludedCount,unresolvedCount:result.unresolved.length,checkedAt:result.checkedAt,methodology:result.methodology,note:result.note}
  await updateJsonAtomic<Snapshot>(path,snapshot=>{
    snapshot.records=[...snapshot.records.filter(record=>record.schoolId!==result.schoolId),...result.records].sort((a,b)=>a.schoolId.localeCompare(b.schoolId)||a.officialName.localeCompare(b.officialName))
    snapshot.coverage=[...snapshot.coverage.filter(record=>record.schoolId!==result.schoolId),coverage]
    snapshot.unresolved=[...snapshot.unresolved.filter(record=>record.schoolId!==result.schoolId),...result.unresolved]
    snapshot.generatedAt=new Date().toISOString();snapshot.checkedAt=result.checkedAt
    return snapshot
  })
  return coverage
}
