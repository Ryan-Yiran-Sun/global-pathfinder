import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import { programCatalogCoverageForSchool, programDiscoveryForSchool } from '../src/data/programIdentities'
import { programCostCoverageForSchool } from '../src/data/programCosts'
import { rankingCoverageForSchool } from '../src/data/rankings'
import { programRequirementCoverageForSchool } from '../src/data/programRequirements'
import platformSnapshot from '../docs/catalog-platform-identification.json'

type PlatformRecord={schoolId:string;status:'adapter-ready'|'review-required'|'unresolved';family:string|null;confidence:number;reusableAdapter:string|null;evidenceUrl:string|null;signals:string[];catalogLinkCandidates:string[];failureReason?:string}
const platformBySchool=new Map((platformSnapshot.records as PlatformRecord[]).map(record=>[record.schoolId,record]))

const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const records=allSchools.map((school,index)=>{
  const catalog=programCatalogCoverageForSchool(school.id)
  const discovery=programDiscoveryForSchool(school.id)
  const fees=programCostCoverageForSchool(school.id)
  const rankings=rankingCoverageForSchool(school.id)
  const requirements=programRequirementCoverageForSchool(school.id)
  const platformIdentification=platformBySchool.get(school.id)
  const catalogPhase=catalog?.status==='complete'?'complete':catalog?.status==='partial'?'reconciling':discovery?'platform-identification':'queued'
  const noCurrentCatalogPrograms=catalog?.status==='complete'&&catalog.verifiedCount===0&&['merged','closed','non-degree-granting'].includes(catalog.lifecycleStatus||'current')
  const feePhase=noCurrentCatalogPrograms?'not-applicable':catalog?.status!=='complete'?'blocked-by-catalog':fees?.status==='complete'?'complete':fees?.status==='failed'?'failed':'queued'
  const rankingPublishers=['QS','THE','US News Global'].map(publisher=>{
    const series=rankings.filter(item=>item.publisher===publisher)
    return {publisher,status:series.length&&series.every(item=>item.status==='complete')?'complete':series.length?'partial':'queued',series:series.length,verifiedEditions:series.reduce((sum,item)=>sum+item.verifiedYears.length,0)}
  })
  const requirementPhase=noCurrentCatalogPrograms?'not-applicable':catalog?.status!=='complete'?'blocked-by-catalog':requirements?.status==='complete'?'complete':requirements?.status==='failed'?'failed':requirements?.evidenceCount?'partial':'queued'
  return {priority:index+1,schoolId:school.id,name:school.name,country:school.country,officialHomepage:school.institutionIdentity?.officialHomepage||school.source.url,catalog:{phase:catalogPhase,platform:catalog?.platform||null,officialCatalogUrl:catalog?.catalogUrl||null,exactPageDiscoveries:discovery?.exactProgramCount||0,discoveredCount:catalog?.discoveredCount||0,verifiedCount:catalog?.verifiedCount||0,excludedCount:catalog?.excludedCount||0,unresolvedCount:catalog?Math.max(catalog.discoveredCount-catalog.verifiedCount-catalog.excludedCount,0):null,checkedAt:catalog?.checkedAt||discovery?.checkedAt||null,nextAction:catalogPhase==='complete'?'monitor-next-academic-year':catalogPhase==='reconciling'?'resolve-enumerated-catalog-gaps':catalogPhase==='platform-identification'?(platformIdentification?.status==='adapter-ready'?'enumerate-with-reusable-platform-adapter':platformIdentification?.status==='review-required'?'review-platform-and-official-catalog-entry':'retry-platform-identification'):'locate-official-undergraduate-catalog',platformIdentification:platformIdentification?{status:platformIdentification.status,family:platformIdentification.family,confidence:platformIdentification.confidence,reusableAdapter:platformIdentification.reusableAdapter,evidenceUrl:platformIdentification.evidenceUrl,signals:platformIdentification.signals,catalogLinkCandidates:platformIdentification.catalogLinkCandidates,failureReason:platformIdentification.failureReason||null}:null},fees:{phase:feePhase,evidenceCount:fees?.evidenceCount||0,catalogProgramCount:catalog?.verifiedCount||0,unresolvedCount:catalog?.status==='complete'?(fees?.unresolvedCount??catalog.verifiedCount):null,checkedAt:fees?.checkedAt||null,nextAction:feePhase==='complete'?'monitor-next-academic-year':feePhase==='blocked-by-catalog'?'wait-for-complete-catalog':'verify-every-program-fee-and-applicability-rule'},requirements:{phase:requirementPhase,fields:['academic','subject-prerequisites','language','portfolio-interview','application-rounds'],evidenceCount:requirements?.evidenceCount||0,unresolvedCount:catalog?.status==='complete'?(requirements?.unresolvedCount??catalog.verifiedCount*5):null,checkedAt:requirements?.checkedAt||null,nextAction:requirementPhase==='complete'?'monitor-next-academic-year':requirementPhase==='blocked-by-catalog'?'wait-for-complete-catalog':'collect-field-level-official-evidence'},rankings:rankingPublishers}
}).sort((a,b)=>{
  const phaseOrder:Record<string,number>={reconciling:0,'platform-identification':1,queued:2,complete:3}
  return phaseOrder[a.catalog.phase]-phaseOrder[b.catalog.phase]||b.catalog.exactPageDiscoveries-a.catalog.exactPageDiscoveries||a.country.localeCompare(b.country)||a.name.localeCompare(b.name)
}).map((record,index)=>({...record,priority:index+1}))

const activePlatformIdentification=records.filter(item=>item.catalog.phase==='platform-identification')
const summary={institutions:records.length,catalogComplete:records.filter(item=>item.catalog.phase==='complete').length,catalogReconciling:records.filter(item=>item.catalog.phase==='reconciling').length,catalogPlatformIdentification:activePlatformIdentification.length,catalogPlatformAdapterReady:activePlatformIdentification.filter(item=>item.catalog.platformIdentification?.status==='adapter-ready').length,catalogPlatformReviewRequired:activePlatformIdentification.filter(item=>item.catalog.platformIdentification?.status==='review-required').length,catalogPlatformUnresolved:activePlatformIdentification.filter(item=>item.catalog.platformIdentification?.status==='unresolved').length,catalogQueued:records.filter(item=>item.catalog.phase==='queued').length,feeComplete:records.filter(item=>item.fees.phase==='complete').length,feeBlockedByCatalog:records.filter(item=>item.fees.phase==='blocked-by-catalog').length,requirementComplete:records.filter(item=>item.requirements.phase==='complete').length,requirementPartial:records.filter(item=>item.requirements.phase==='partial').length,requirementBlockedByCatalog:records.filter(item=>item.requirements.phase==='blocked-by-catalog').length,rankingSeriesComplete:records.flatMap(item=>item.rankings).filter(item=>item.status==='complete').length,rankingSeriesQueued:records.flatMap(item=>item.rankings).filter(item=>item.status==='queued').length}
const output={generatedAt:new Date().toISOString(),checkedAt,methodology:'Persistent, resumable acquisition queue. A single exact program page is discovery evidence only. Catalog completion requires official enumeration and discovered = verified + excluded + unresolved with unresolved = 0. Fee and requirement completion begins only after the exact catalog is closed.',summary,records}
await writeFile(resolve(process.cwd(),'docs/institution-data-acquisition-queue.json'),`${JSON.stringify(output,null,2)}\n`,'utf8')
process.stdout.write(`${JSON.stringify(summary,null,2)}\n`)
