import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Metadata=Record<string,string[]|undefined>
type Result={rank:number;title:string;liveUrl:string;listMetadata:Metadata}
type Payload={question?:{selectedCategoryValues?:Record<string,string[]>};response?:{resultPacket?:{details?:{collectionUpdated?:number};resultsSummary?:{fullyMatching?:number;totalMatching?:number;estimatedCounts?:boolean;currStart?:number;currEnd?:number;nextStart?:number|null};results?:Result[]}}}

const schoolId='melbourne'
const schoolName='University of Melbourne'
const catalogUrl='https://study.unimelb.edu.au/find/'
const apiUrl='https://uom-search.funnelback.squiz.cloud/s/search.json?collection=uom%7Esp-courses&profile=_default&query=%21showall&num_ranks=1000&f.Tabs%7CtypeCourse=Courses&f.Study%20level%7CcourseStudyLevel=Undergraduate'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/melbourne/undergraduate-funnelback.official.json')
const expectedTotal=38
const first=(values:string[]|undefined)=>values?.[0]?.trim()||''

const main=async()=>{
  const payload=JSON.parse(await readFile(evidencePath,'utf8')) as Payload
  const packet=payload.response?.resultPacket
  const summary=packet?.resultsSummary
  const rows=packet?.results||[]
  const selected=payload.question?.selectedCategoryValues||{}
  if(!selected['f.Tabs|typeCourse']?.includes('Courses')||!selected['f.Study level|courseStudyLevel']?.includes('Undergraduate'))throw new Error(`${schoolName}: evidence does not preserve the official Courses + Undergraduate selected filters.`)
  if(summary?.totalMatching!==expectedTotal||summary.fullyMatching!==expectedTotal||summary.estimatedCounts!==false||summary.currStart!==1||summary.currEnd!==expectedTotal||summary.nextStart!==null||rows.length!==expectedTotal)throw new Error(`${schoolName}: expected a complete exact denominator of ${expectedTotal}; received ${JSON.stringify(summary)} with ${rows.length} rows.`)
  if(rows.some(row=>first(row.listMetadata.courseStudyLevel)!=='Undergraduate'||!first(row.listMetadata.courseDisplayTitle)||!row.liveUrl))throw new Error(`${schoolName}: one or more official rows lacks its undergraduate classification, title, or exact URL.`)
  const urls=rows.map(row=>canonicalCatalogUrl(row.liveUrl))
  if(new Set(urls).size!==expectedTotal)throw new Error(`${schoolName}: official undergraduate result set contains duplicate exact URLs.`)

  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const row of rows){
    const metadata=row.listMetadata
    const officialName=first(metadata.courseDisplayTitle)
    const programUrl=canonicalCatalogUrl(row.liveUrl)
    const category=first(metadata.courseOfferingCategory)
    if(!/^Bachelor\b/i.test(officialName)){
      exclusions.push({officialName,url:programUrl,reason:/Diploma/i.test(officialName)?`Non-bachelor ${category||'diploma'} award`:`Non-bachelor ${category||'enabling'} undergraduate pathway`})
      continue
    }
    const publishedAreas=metadata.courseStudyArea||[]
    const subjectAreas=[...new Set([...catalogSubjectAreas(officialName),...publishedAreas.flatMap(catalogSubjectAreas)])]
    const duration=first(metadata.courseDuration)||'not stated in the directory record'
    const delivery=first(metadata.courseDelivery)||'confirm on exact course page'
    const mode=metadata.courseStudyMode||[]
    records.push({
      id:`program-melbourne-${String(row.rank).padStart(2,'0')}-${catalogSlug(officialName)}`,
      schoolId,
      officialName,
      degreeType:category==='honours'||/Honours/i.test(officialName)?'Bachelor honours degree':'Bachelor degree',
      subjectAreas:subjectAreas.length?subjectAreas:catalogSubjectAreas(officialName),
      programUrl,
      sourceUrl:catalogUrl,
      sourceName:'University of Melbourne official Funnelback Find a course',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.99,
      note:`Exact identity retained from the complete official Courses + Undergraduate filter. Publisher category: ${category||'not stated'}; course code: ${first(metadata.courseCode)||'not stated'}; duration: ${duration}; delivery: ${delivery}; study areas: ${publishedAreas.join(', ')||'not stated'}. Honours and extended bachelor awards remain because the University explicitly includes them in its Undergraduate denominator. Fees and applicant-specific requirements remain separate field-level evidence.`,
      canonicalProgramKey:programUrl,
      catalogAcademicYear:`Live official Find a course index checked ${checkedAt}`,
      catalogSourceUrl:catalogUrl,
      campus:delivery,
      teachingLanguage:['English'],
      attendanceMode:/part time/i.test(duration)?'both':'full-time',
      deliveryMode:mode.some(value=>/online/i.test(value))?(mode.some(value=>/person|mixed/i.test(value))?'hybrid':'online'):'on-campus',
      currentStatus:'current',
    })
  }
  if(records.length+exclusions.length!==expectedTotal)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const indexUpdated=packet?.details?.collectionUpdated?new Date(packet.details.collectionUpdated).toISOString():'not published'
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['study.unimelb.edu.au','uom-search.funnelback.squiz.cloud'],catalogAcademicYear:`Live official Find a course index checked ${checkedAt}`,platform:'University of Melbourne Funnelback complete course finder',sourceUrls:[catalogUrl,apiUrl],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Queried the first-party Funnelback endpoint linked by the University of Melbourne Find a course interface with its Courses tab and Undergraduate study-level facet. Asserted 38 fully matching, non-estimated results, ranks 1–38, no next page, 38 unique exact URLs and an Undergraduate metadata value on every row. Every Bachelor-awarding result, including separately published honours and extended awards, is retained; diploma and enabling-only awards are explicit exclusions.',note:`${expectedTotal} official Undergraduate-filtered results = ${records.length} verified bachelor identities + ${exclusions.length} non-bachelor exclusions + 0 unresolved. Official index update timestamp: ${indexUpdated}.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/melbourne-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
