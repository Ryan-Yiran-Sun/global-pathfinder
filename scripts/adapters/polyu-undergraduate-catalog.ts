import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parsePolyUProgrammePage, reconcilePolyUAudienceRows, type PolyUAudience, type PolyUProgrammeRow } from '../lib/polyu-catalog-reconciliation'

const schoolId='polyu'
const schoolName='The Hong Kong Polytechnic University'
const catalogUrl='https://www.polyu.edu.hk/study/ug/programmes/programme-z'
const root=process.cwd()
const refresh=process.argv.includes('--refresh')
const audiences:Array<{id:PolyUAudience;query:string;pages:number;lastPageCount:number}>=[
  {id:'jupas',query:'prog_detail_jps',pages:4,lastPageCount:1},
  {id:'non-jupas',query:'prog_detail_nj',pages:4,lastPageCount:1},
  {id:'non-jupas-ad-hd',query:'prog_detail_njh',pages:4,lastPageCount:12},
  {id:'international',query:'prog_detail_international',pages:4,lastPageCount:1},
]

const degreeType=(officialName:string)=>{
  const segments=officialName.split(/\s+-\s+/).map(segment=>segment.trim())
  return [...segments].reverse().find(segment=>/^Bachelor/i.test(segment))||segments.find(segment=>/\bB(?:A|BA|Eng|Sc|Des|FA|SW|HM|Nurs|Optom)\b/i.test(segment))||'Undergraduate bachelor degree'
}

const main=async()=>{
  const pageDefinitions=audiences.flatMap(audience=>Array.from({length:audience.pages},(_,page)=>({audience,page,url:`${catalogUrl}?ug_programmes_label_target_id_verf=${audience.query}&page=${page}`,path:resolve(root,`docs/catalog-evidence/polyu/${audience.query}-page-${page}.html`)})))
  const pages=await Promise.all(pageDefinitions.map(async definition=>({...definition,html:await readOfficialOrEvidence(definition.url,definition.path,refresh,{minLength:20_000})})))
  const rows:PolyUProgrammeRow[]=[]
  for(const audience of audiences){
    const audiencePages=pages.filter(page=>page.audience.id===audience.id).sort((left,right)=>left.page-right.page)
    for(const page of audiencePages){
      const parsed=parsePolyUProgrammePage(page.html,page.url,audience.id)
      const expectedCount=page.page===audience.pages-1?audience.lastPageCount:15
      if(parsed.rows.length!==expectedCount)throw new Error(`PolyU ${audience.id} page ${page.page}: ${parsed.rows.length} rows; expected ${expectedCount}.`)
      const expectedNext=page.page<audience.pages-1
      if(Boolean(parsed.nextUrl)!==expectedNext)throw new Error(`PolyU ${audience.id} page ${page.page}: official pagination boundary changed.`)
      rows.push(...parsed.rows)
    }
  }

  const {accepted,excluded}=reconcilePolyUAudienceRows(rows)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=accepted.map((row,index)=>({
    id:`program-${schoolId}-${catalogSlug(`${row.programmeCode}-${row.officialName}`)}-${String(index+1).padStart(3,'0')}`,
    schoolId,
    officialName:row.officialName,
    degreeType:degreeType(row.officialName),
    subjectAreas:catalogSubjectAreas(row.officialName),
    programUrl:row.programUrl,
    sourceUrl:catalogUrl,
    sourceName:'PolyU official Programme A-Z applicant-route directories',
    checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:.99,
    note:`Official programme code ${row.programmeCode}; ${row.entryDescription}; ${row.studyModeAndDuration}. ${row.audience==='international'?'The International page is the canonical identity for the three mirrored mainstream applicant directories.':'This AD/HD graduate route has its own official code, URL and two-year advanced-standing structure, so it remains distinct from similarly named four-year entry programmes.'} Fees and admissions fields remain separate field-level evidence.`,
    canonicalProgramKey:row.programUrl,
    catalogAcademicYear:'September 2026 entry',
    catalogSourceUrl:catalogUrl,
    campus:'Hong Kong campus; confirm on exact programme page',
    teachingLanguage:[],
    attendanceMode:/full-time/i.test(row.studyModeAndDuration)?'full-time':'unknown',
    deliveryMode:'on-campus',
    currentStatus:'current',
  }))
  const exclusions:CatalogExclusion[]=excluded.map(row=>({officialName:`${row.programmeCode} · ${row.officialName}`,url:row.programUrl,reason:`Applicant-route mirror of the same programme code retained through its official International programme page; ${row.audience} remains evidenced but does not inflate the programme denominator.`}))
  const sourceUrls=pageDefinitions.map(page=>page.url)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['polyu.edu.hk'],catalogAcademicYear:'September 2026 entry',platform:'PolyU Drupal Programme A-Z with four applicant-route filters and complete infinite-scroll pagination',sourceUrls,checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Fetched all four pages for each of the official JUPAS, Non-JUPAS, Non-JUPAS AD/HD and International filters concurrently and asserted the terminal pagination boundary. Mainstream programme codes appear as three applicant-route mirrors, so the International page is retained as the canonical program identity and the JUPAS/Non-JUPAS mirrors are explicit exclusions. Every AD/HD graduate route is retained separately because it has an independent official programme code, URL and two-year advanced-standing structure.',note:`195 official audience rows = ${records.length} route-aware exact bachelor programme identities + ${exclusions.length} applicant-mirror exclusions + 0 unresolved. The accepted set contains 46 mainstream International programme pages and 57 distinct AD/HD advanced-standing routes.`}
  await writeCatalogAudit(resolve(root,'docs/polyu-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
