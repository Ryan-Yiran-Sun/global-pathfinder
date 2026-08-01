import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../src/data/schools'
import { programCatalogCoverageForSchool, programDiscoveryForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForSchool, programCostCoverageForSchool } from '../src/data/programCosts'
import { rankingCoverageForSchool, rankingsForSchool } from '../src/data/rankings'
import { programRequirementCoverageForSchool, requirementEvidenceForSchool } from '../src/data/programRequirements'

const checkedAt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Hong_Kong',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const records=allSchools.map(school=>{
  const catalog=programCatalogCoverageForSchool(school.id)
  const discovery=programDiscoveryForSchool(school.id)
  const fees=programCostCoverageForSchool(school.id)
  const rankingCoverage=rankingCoverageForSchool(school.id)
  const requirements=programRequirementCoverageForSchool(school.id)
  const identities=programIdentitiesForSchool(school.id)
  const rankingRecords=rankingsForSchool(school.id)
  const nextActions:string[]=[]
  if(!catalog)nextActions.push(discovery?'enumerate-and-reconcile-complete-undergraduate-catalog':'discover-and-reconcile-complete-undergraduate-catalog')
  else if(catalog.status!=='complete')nextActions.push('finish-undergraduate-catalog-reconciliation')
  if(identities.length&&(!fees||fees.unresolvedCount>0))nextActions.push('verify-program-level-international-fees')
  if(identities.length&&(!requirements||requirements.unresolvedCount>0))nextActions.push('verify-program-level-application-fields')
  if(!rankingCoverage.length)nextActions.push('import-five-year-publisher-ranking-series')
  else if(rankingCoverage.some(item=>item.status!=='complete'))nextActions.push('finish-five-year-ranking-gaps')
  return {schoolId:school.id,name:school.name,country:school.country,region:school.region,officialHomepage:school.institutionIdentity?.officialHomepage||school.source.url,catalog:{status:catalog?.status||'not-started',platform:catalog?.platform,verifiedPrograms:catalog?.verifiedCount||0,discoveredCount:catalog?.discoveredCount||0,excludedCount:catalog?.excludedCount||0,checkedAt:catalog?.checkedAt},discovery:{status:discovery?.status||'not-started',exactProgramPages:discovery?.exactProgramCount||0,sourceCount:discovery?.sourceCount||0,checkedAt:discovery?.checkedAt},fees:{status:fees?.status||'not-started',evidenceCount:costEvidenceForSchool(school.id).length,catalogProgramCount:catalog?.verifiedCount||0,discoveredProgramCount:identities.length,unresolvedCount:catalog?.status==='complete'?(fees?.unresolvedCount??catalog.verifiedCount):null,checkedAt:fees?.checkedAt},requirements:{status:requirements?.status||'not-started',evidenceCount:requirementEvidenceForSchool(school.id).length,catalogProgramCount:catalog?.verifiedCount||0,unresolvedCount:catalog?.status==='complete'?(requirements?.unresolvedCount??catalog.verifiedCount*5):null,checkedAt:requirements?.checkedAt},rankings:{recordCount:rankingRecords.length,seriesCount:rankingCoverage.length,completeFiveYearSeries:rankingCoverage.filter(item=>item.status==='complete').length,partialSeries:rankingCoverage.filter(item=>item.status==='partial').length,publishers:[...new Set(rankingRecords.map(item=>item.publisher))],checkedAt:rankingRecords.map(item=>item.checkedAt).sort().at(-1)},nextActions}
}).sort((a,b)=>a.country.localeCompare(b.country)||a.name.localeCompare(b.name))

const summary={institutions:records.length,catalogComplete:records.filter(item=>item.catalog.status==='complete').length,catalogReconciliationInProgress:records.filter(item=>item.catalog.status==='partial').length,catalogNotStarted:records.filter(item=>item.catalog.status==='not-started').length,institutionsWithExactPageDiscoveries:records.filter(item=>item.discovery.exactProgramPages>0).length,exactProgramPageDiscoveries:records.reduce((sum,item)=>sum+item.discovery.exactProgramPages,0),catalogVerifiedPrograms:records.reduce((sum,item)=>sum+item.catalog.verifiedPrograms,0),feeEvidence:records.reduce((sum,item)=>sum+item.fees.evidenceCount,0),feeComplete:records.filter(item=>item.fees.status==='complete').length,requirementEvidence:records.reduce((sum,item)=>sum+item.requirements.evidenceCount,0),requirementComplete:records.filter(item=>item.requirements.status==='complete').length,rankingRecords:records.reduce((sum,item)=>sum+item.rankings.recordCount,0),rankingFiveYearSeriesComplete:records.reduce((sum,item)=>sum+item.rankings.completeFiveYearSeries,0)}
const output={generatedAt:new Date().toISOString(),checkedAt,methodology:'Single source of truth for resumable institution catalog, exact-program fee and publisher-specific five-year ranking work. Exact single-page discoveries are recorded separately and never promoted to catalog coverage. Adapters must select unresolved rows and never refresh successful evidence unless its next-review date is due.',summary,records}
await writeFile(resolve(process.cwd(),'docs/data-coverage-ledger.json'),`${JSON.stringify(output,null,2)}\n`,'utf8')
process.stdout.write(`${JSON.stringify(summary,null,2)}\n`)
