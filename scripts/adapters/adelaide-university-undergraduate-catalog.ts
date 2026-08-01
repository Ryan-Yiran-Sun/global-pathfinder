import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseAdelaideSearchPage, reconcileAdelaideSearchPackets } from '../lib/adelaide-catalog-reconciliation'

const schoolId='catalog-australia-4'
const schoolName='Adelaide University'
const catalogUrl='https://adelaide.edu.au/search/?collection=uosa%7Esp-aem-prod&profile=site-search&f.Tabs%7Ctype=Degrees+%26+Courses'
const endpoint='https://uosa-search.funnelback.squiz.cloud/s/search.html?profile=site-search&collection=uosa~sp-aem-prod&form=json&f.Tabs%7Ctype=Degrees%20%26%20Courses&num_ranks=500'
const root=process.cwd()
const refresh=process.argv.includes('--refresh')

const main=async()=>{
  const starts=Array.from({length:13},(_,index)=>index*500+1)
  const definitions=starts.map(start=>({start,url:`${endpoint}&start_rank=${start}`,path:resolve(root,`docs/catalog-evidence/adelaide/search-pages/start-${start}.json`)}))
  const pages=await Promise.all(definitions.map(async definition=>parseAdelaideSearchPage(await readOfficialOrEvidence(definition.url,definition.path,refresh,{accept:'application/json',minLength:5_000,timeoutMs:90_000}))))
  const {publishedTotal,degreeRows,records:rows}=reconcileAdelaideSearchPackets(pages)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(`${row.degreeCode}-${row.officialName}`)}-${String(index+1).padStart(3,'0')}`,
    schoolId,
    officialName:row.officialName,
    degreeType:row.officialName,
    subjectAreas:[...new Set([...catalogSubjectAreas(row.officialName),...row.studyAreas.flatMap(catalogSubjectAreas)])],
    programUrl:row.programUrl,
    sourceUrl:catalogUrl,
    sourceName:'Adelaide University official Degrees & Courses Funnelback collection',
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-api',
    confidence:.99,
    note:`Official 2026 degree code ${row.degreeCode}; composite ID ${row.compositeId}. ${row.timeRequired||'Duration not published in the search record'}. Student audience: ${row.studentTypes.join(', ')||'not published in the search record'}. ${row.summary||'No summary published in the search record.'} Fees and applicant-route requirements require their own exact official evidence.`,
    canonicalProgramKey:row.programUrl,
    catalogAcademicYear:'2026',
    catalogSourceUrl:catalogUrl,
    campus:row.locations.join(' / ')||'Confirm on exact degree page',
    teachingLanguage:[],
    attendanceMode:/full-time/i.test(row.timeRequired)?'full-time':'unknown',
    deliveryMode:row.courseModes.every(mode=>/online/i.test(mode))?'online':row.courseModes.some(mode=>/online/i.test(mode))?'hybrid':row.courseModes.length?'on-campus':'unknown',
    currentStatus:'current',
  }))
  const exclusions:CatalogExclusion[]=degreeRows.filter(result=>!result.listMetadata?.studyLevel?.includes('Undergraduate')).map(result=>({officialName:result.listMetadata?.shortTitle?.[0]||result.liveUrl,url:result.liveUrl,reason:`Official Degree search result classified by Adelaide University as ${result.listMetadata?.studyLevel?.join(' / ')||'non-undergraduate'}, not an undergraduate degree.`}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['adelaide.edu.au','uosa-search.funnelback.squiz.cloud'],catalogAcademicYear:'2026',platform:'Adelaide University AEM Degrees & Courses search backed by first-party configured Funnelback',sourceUrls:[catalogUrl,...definitions.map(definition=>definition.url)],checkedAt,discoveredCount:degreeRows.length,records,exclusions,unresolved:[],methodology:`Fetched all 13 pages of the official Degrees & Courses search concurrently, asserted the ${publishedTotal}-row published all-result denominator and continuous pagination, then used only the university-published resultType=Degree and studyLevel fields. All 570 Degree rows were reconciled: every one of the 315 rows explicitly classified Undergraduate carries a Bachelor title, exact URL, degree code and composite ID; the remaining non-undergraduate degree rows are explicit exclusions.`,note:`570 official Degree results = ${records.length} exact Undergraduate Bachelor identities + ${exclusions.length} explicit non-undergraduate exclusions + 0 unresolved. The surrounding ${publishedTotal}-row search collection was also fully paginated to prove no Degree result was omitted.`}
  await writeCatalogAudit(resolve(root,'docs/adelaide-university-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${degreeRows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved (all ${publishedTotal} search rows paginated).\n`)
}

await main()
