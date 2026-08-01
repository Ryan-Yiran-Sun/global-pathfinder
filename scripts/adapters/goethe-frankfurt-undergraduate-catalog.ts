import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const root=process.cwd(),schoolId='catalog-germany-12',schoolName='Goethe University Frankfurt',refresh=process.argv.includes('--refresh')
const catalogUrl='https://www.uni-frankfurt.de/de/studium/studiengaenge'
type Row={officialName:string;degreeType:string;programUrl:string}
const text=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').replace(/\s+/g,' ').trim()
export const parseGoetheDirectoryPage=(html:string):Row[]=>[...html.matchAll(/<article[^>]*aria-labelledby=[^>]*>[\s\S]*?<span[^>]*aria-description=["']Course Degree["'][^>]*>([^<]+)<\/span><h4[^>]*>([\s\S]*?)<\/h4>[\s\S]*?<a[^>]+href=["']([^"']*\/studium\/studiengaenge\/[^"']+)["']/gi)].map(match=>({degreeType:text(match[1]),officialName:text(match[2]),programUrl:canonicalCatalogUrl(new URL(match[3],catalogUrl).href)}))
const isUndergraduate=(degree:string)=>/Bachelor|Staatsexamen|Erstes Theologisches Examen|^L[1235]\s*-/i.test(degree)

const main=async()=>{
  const pages=await Promise.all(Array.from({length:9},async(_value,index)=>{const page=index+1;return readOfficialOrEvidence(`${catalogUrl}?page=${page}`,resolve(root,'docs/catalog-evidence/germany/goethe',`official-directory-page-${page}.html`),refresh,{minLength:200_000,timeoutMs:90_000})}))
  const rows=[...new Map(pages.flatMap(parseGoetheDirectoryPage).map(row=>[row.programUrl,row])).values()],undergraduate=rows.filter(row=>isUndergraduate(row.degreeType)),excluded=rows.filter(row=>!isUndergraduate(row.degreeType))
  if(rows.length!==186||undergraduate.length!==94)throw new Error(`${schoolName}: expected 186 official routes / 94 undergraduate; found ${rows.length} / ${undergraduate.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=undergraduate.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(`${row.officialName}-${row.degreeType}-${new URL(row.programUrl).pathname}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'Goethe University Frankfurt official complete paginated degree directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current undergraduate-entry route from the complete official nine-page degree directory. Main/minor and teacher-training routes remain separate where the official directory publishes distinct identities. Fees and admissions require separate evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'Current live directory checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:'Frankfurt am Main',attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uni-frankfurt.de'],catalogAcademicYear:'Current live directory checked 2026-07-31',platform:'Goethe University official Next.js paginated degree directory',sourceUrls:[...Array.from({length:9},(_value,index)=>`${catalogUrl}?page=${index+1}`),...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:excluded.map(row=>({officialName:`${row.officialName} · ${row.degreeType}`,url:row.programUrl,reason:`Official directory credential ${row.degreeType} is not an undergraduate-entry award.`})),unresolved:[],methodology:'Enumerated all nine pages exposed by the official degree-directory paginator, parsed every exact programme card and its published credential, deduplicated only identical canonical URLs across page boundaries, and reconciled the complete denominator before import.',note:`186 official routes = ${records.length} verified exact undergraduate identities + ${excluded.length} explicit non-undergraduate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/catalog-evidence/germany/goethe/catalog-audit.json'),result)
  await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 186 = ${records.length} verified + ${excluded.length} excluded + 0 unresolved.\n`)
}

await main()
