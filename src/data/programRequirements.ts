import type { ProgramRequirementCoverage, UndergraduateProgramIdentity } from '../types'
import { allPreloadedEvidence, evidenceManifest, schoolEvidence } from './evidenceStore'
import { normalizeProgramIdentityKey, programIdentityKey, programPageKey } from './programIdentities'
export const requirementEvidenceForSchool=(schoolId:string)=>schoolEvidence(schoolId).requirements
export const requirementEvidenceForProgramIdentity=(schoolId:string,program:Pick<UndergraduateProgramIdentity,'programUrl'>&Partial<Pick<UndergraduateProgramIdentity,'canonicalProgramKey'>>)=>requirementEvidenceForSchool(schoolId).filter(record=>normalizeProgramIdentityKey(record.canonicalProgramKey)===programIdentityKey(program))
export const requirementEvidenceForProgramUrl=(schoolId:string,programUrl:string)=>requirementEvidenceForSchool(schoolId).filter(record=>programPageKey(record.programUrl)===programPageKey(programUrl))
const coverage=evidenceManifest.requirement.coverage as ProgramRequirementCoverage[]
export const programRequirementCoverageForSchool=(schoolId:string)=>coverage.find(record=>record.schoolId===schoolId)
export const programRequirementEvidence=allPreloadedEvidence().flatMap(value=>value.requirements)
export const programRequirementSnapshot={...evidenceManifest.requirement,records:programRequirementEvidence,unresolved:[]}
