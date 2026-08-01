import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'
import { reconcileSwinburneCourseQueries, type SwinburneFunnelbackResult } from '../lib/swinburne-catalog-reconciliation'

type FunnelbackPayload={response?:{resultPacket?:{details?:{collectionSize?:string};resultsSummary?:{totalMatching?:number};results?:SwinburneFunnelbackResult[]}}}

const schoolId='catalog-australia-13'
const schoolName='Swinburne University of Technology'
const catalogUrl='https://www.swinburne.edu.au/courses/find-a-course/'
const endpoint='https://sut-search.funnelback.squiz.cloud/s/search.json'
const root=process.cwd()
const courseTypes=['bachelor degree','bachelor degree with honours','bachelor degree with work placement','double degree','honours degree'] as const
const searchUrl=(courseType:string)=>{
  const url=new URL(endpoint)
  url.searchParams.set('collection','sut~sp-course-search')
  url.searchParams.set('query','!showall')
  url.searchParams.set('num_ranks','500')
  url.searchParams.set('f.AccreditationStatus|AccreditationStatus','current')
  url.searchParams.set('f.Course type|CourseTypes',courseType)
  return url.toString()
}
const metadata=(row:SwinburneFunnelbackResult,key:string)=>row.listMetadata?.[key]||[]

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const refresh=process.argv.includes('--refresh')
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/swinburne/find-a-course.html'),refresh)
  if(!html.includes('sut~sp-course-search')||!html.includes('sut-search.funnelback.squiz.cloud'))throw new Error('Swinburne: official Find a Course page no longer publishes the expected course-search service configuration.')

  const queryResults=await Promise.all(courseTypes.map(async courseType=>{
    const url=searchUrl(courseType)
    const json=await readOfficialOrEvidence(url,resolve(root,`docs/catalog-evidence/swinburne/${catalogSlug(courseType)}.json`),refresh,{accept:'application/json',minLength:100})
    const packet=(JSON.parse(json) as FunnelbackPayload).response?.resultPacket
    const rows=packet?.results||[]
    const total=packet?.resultsSummary?.totalMatching
    if(total===undefined||total!==rows.length)throw new Error(`Swinburne: ${courseType} query returned ${rows.length}/${total??'missing'} rows; deterministic full retrieval did not close.`)
    return {courseType,url,total,rows}
  }))
  const sourceUrls:string[]=[catalogUrl,...queryResults.map(result=>result.url)]
  const {queryCounts,rows}=reconcileSwinburneCourseQueries(queryResults)
  if(rows.length<100)throw new Error(`Swinburne: official filtered directory unexpectedly collapsed to ${rows.length} unique course URLs.`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,[programUrl,row]] of rows.entries()){
    const awardName=row.title!.replace(/\s+/g,' ').trim()
    const specialization=metadata(row,'CourseSubtitle').find(value=>value.trim()&&!/online delivery only/i.test(value))?.trim()
    const name=specialization&&!awardName.toLowerCase().includes(specialization.toLowerCase())?`${awardName} (${specialization})`:awardName
    if(!/\bBachelor\b/i.test(awardName)){
      exclusions.push({officialName:name,url:programUrl,reason:'Official current undergraduate-degree filter row does not identify a bachelor award in its exact title'})
      continue
    }
    const areas=[...metadata(row,'StudyAreas'),...metadata(row,'disciplines')].filter(value=>value&&value.toLowerCase()!=='null')
    const modes=metadata(row,'StudyModes')
    const campuses=metadata(row,'Campuses')
    records.push({
      id:`program-${schoolId}-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName:name,
      degreeType:metadata(row,'CourseTypes').join(', ')||'Bachelor degree',
      subjectAreas:[...new Set(areas.flatMap(area=>catalogSubjectAreas(area)))],
      programUrl,
      sourceUrl:catalogUrl,
      sourceName:'Swinburne official Find a Course Funnelback collection',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.99,
      note:`Exact current award${specialization?` and official specialization (${specialization})`:''} retained from the official course collection using its AccreditationStatus and CourseTypes facets. Course code: ${metadata(row,'CourseCode').join(', ')||'not stated'}. Study areas: ${areas.join(', ')||'not stated'}. Local/international audience mirror URLs were reconciled to one canonical project identity. Fees and application fields remain separate field-level evidence work.`,
      canonicalProgramKey:programUrl,
      catalogAcademicYear:'2026 live course collection',
      catalogSourceUrl:catalogUrl,
      campus:campuses.join(', ')||'Campus depends on the exact course page',
      teachingLanguage:['English'],
      attendanceMode:modes.some(value=>/full-time/i.test(value))?'full-time':modes.some(value=>/part-time/i.test(value))?'part-time':'unknown',
      deliveryMode:campuses.some(value=>/online/i.test(value))&&!campuses.some(value=>!/online/i.test(value))?'online':campuses.length?'on-campus':'unknown',
      currentStatus:'current',
    })
  }
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['swinburne.edu.au','sut-search.funnelback.squiz.cloud'],catalogAcademicYear:'2026 live course collection',platform:'Swinburne first-party configured Funnelback course collection',sourceUrls,checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],
    methodology:'Validated the course-only Funnelback collection published by Swinburne Find a Course, queried every Current row across the five official bachelor/double/honours course-type facets, required each response count to equal its returned row count, merged overlapping facets and local/international audience mirrors by canonical exact course URL, preserved CourseSubtitle as the exact specialization identity when present, retained awards explicitly identifying a Bachelor degree, and assigned explicit exclusion reasons to any filtered non-bachelor rows.',
    note:`Official facet counts ${JSON.stringify(queryCounts)} reconciled to ${rows.length} canonical current award/specialization URLs after collapsing local/international audience mirrors: ${records.length} exact bachelor identities, ${exclusions.length} explicit non-bachelor exclusions and zero unresolved. Raw official responses are cached for offline replay.`,
  }
  await writeCatalogAudit(resolve(root,'docs/swinburne-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved\n`)
}

await main()
