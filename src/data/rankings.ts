import type { InstitutionRankingCoverage, InstitutionRankingEvidence } from '../types'
import { allPreloadedEvidence, evidenceManifest, schoolEvidence } from './evidenceStore'
export const trackedRankingPublishers=['QS','THE','US News Global'] as const
export const rankingPublisherSummaries=evidenceManifest.ranking.publisherSummaries
export const rankingDatabaseSummary={records:evidenceManifest.totals.rankings,institutions:Object.values(evidenceManifest.schools).filter(value=>value.rankings).length,publishers:trackedRankingPublishers.length,completeFiveYearSeries:evidenceManifest.ranking.coverage.filter(record=>record.status==='complete').length,partialFiveYearSeries:evidenceManifest.ranking.coverage.filter(record=>record.status==='partial').length,entityVerifiedRecords:evidenceManifest.totals.rankings}
export const rankingsForSchool=(schoolId:string)=>schoolEvidence(schoolId).rankings.slice().sort((a,b)=>b.editionYear-a.editionYear||a.publisher.localeCompare(b.publisher))
export function rankingCoverageForSchool(schoolId:string):InstitutionRankingCoverage[]
export function rankingCoverageForSchool(schoolId:string,publisher:InstitutionRankingEvidence['publisher']):InstitutionRankingCoverage|undefined
export function rankingCoverageForSchool(schoolId:string,publisher?:InstitutionRankingEvidence['publisher']){const coverage=(evidenceManifest.ranking.coverage as InstitutionRankingCoverage[]).filter(record=>record.schoolId===schoolId);return publisher?coverage.find(record=>record.publisher===publisher):coverage}
export const rankingPublishersForSchool=(schoolId:string)=>[...new Set(rankingsForSchool(schoolId).map(record=>record.publisher))]
export const rankingHistorySeriesForSchool=(schoolId:string,publisher:InstitutionRankingEvidence['publisher'],dimension:InstitutionRankingEvidence['dimension']='overall')=>rankingsForSchool(schoolId).filter(record=>record.publisher===publisher&&record.dimension===dimension).sort((a,b)=>a.editionYear-b.editionYear)
export const overallRankingsForSchool=(schoolId:string)=>rankingsForSchool(schoolId).filter(record=>record.dimension==='overall')
export const subjectRankingsForSchool=(schoolId:string,subjects:string[]=[])=>{const terms=subjects.map(value=>value.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()).filter(Boolean);return rankingsForSchool(schoolId).filter(record=>{if(record.dimension!=='subject'||!record.subject)return false;if(!terms.length)return true;const subject=record.subject.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();return terms.some(term=>subject.includes(term)||term.includes(subject))})}
export const institutionRankingEvidence=allPreloadedEvidence().flatMap(value=>value.rankings)
export const institutionRankingSnapshot={...evidenceManifest.ranking,records:institutionRankingEvidence}
