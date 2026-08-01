import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-germany-8'
const schoolName='University of Tübingen'
const catalogUrl='https://uni-tuebingen.de/en/study/finding-a-course/degree-programs-available/'
const root=resolve(process.cwd(),'docs/catalog-evidence/tuebingen/current-degree-programs')
const pageCount=35
const pageSize=10

const main=async()=>{
  const rows:{name:string;degree:string;url:string;page:number}[]=[]
  for(let page=1;page<=pageCount;page++){
    const text=await readFile(resolve(root,`tuebingen-page-${page}.md`),'utf8')
    const blocks=text.split(/^### /m).slice(1)
    if(blocks.length!==pageSize) throw new Error(`${schoolName}: page ${page} has ${blocks.length} rows, expected ${pageSize}.`)
    for(const block of blocks){
      const name=block.split('\n')[0].trim()
      const degree=(block.match(/\*\*Degree\*\*\s+([^\n]+)/)||[])[1]?.trim()
      const raw=(block.match(/\[Details\]\((https:\/\/uni-tuebingen\.de\/[^ )]+)/)||[])[1]
      if(!degree||!raw) throw new Error(`${schoolName}: incomplete official row on page ${page}: ${name}`)
      rows.push({name,degree,url:canonicalCatalogUrl(raw),page})
    }
  }
  const unique=[...new Map(rows.map(row=>[row.url,row])).values()]
  if(rows.length!==350||unique.length!==350) throw new Error(`${schoolName}: official denominator changed (${rows.length}/${unique.length}/350).`)
  const checkedAt=currentHongKongDate(), records:UndergraduateProgramIdentity[]=[], exclusions:CatalogExclusion[]=[]
  for(const [index,row] of unique.entries()){
    const retain=/^Bachelor(?: \(major subject\)| \(mono\)| \(minor subject\))?$|^Secondary-school teaching degree: \(Bachelor of Education major\)$|^Qualification for senior teachers at vocational schools \(Bachelor of Education\), (?:major|second) subject$|^(?:Staatsexamen|Theology degree|Magister \/ Magistra Theologiae|Theologische Hauptprüfung)$/.test(row.degree)
    if(!retain){exclusions.push({officialName:row.name,url:row.url,reason:`Official degree type is ${row.degree}; not a first undergraduate/bachelor award in this undergraduate catalog.`});continue}
    records.push({id:`program-tuebingen-${catalogSlug(`${row.name}-${row.degree}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:row.degree,subjectAreas:catalogSubjectAreas(`${row.name} ${row.degree}`),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'University of Tübingen official complete degree-program directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:`Exact official directory identity from page ${row.page}; degree classification: ${row.degree}. Major/minor and teaching-subject identities remain distinct because the university publishes separate official detail URLs.`,canonicalProgramKey:new URL(row.url).pathname.toLowerCase(),catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Tübingen, Germany',teachingLanguage:['German','English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const discoveredCount=records.length+exclusions.length
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uni-tuebingen.de'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'Official 35-page degree-program directory',sourceUrls:[catalogUrl,...Array.from({length:pageCount},(_,i)=>`${catalogUrl}?tx_in2utcourses_list%5BcoursesPaginator%5D%5BcurrentPage%5D=${i+1}`)],checkedAt,discoveredCount,records,exclusions,unresolved:[],methodology:'Fetched every page exposed by the official paginator (35 pages x 10 rows), required an exact official detail URL and degree type for every row, deduplicated by URL, retained bachelor and first-professional undergraduate identities, and explicitly excluded master, doctorate, diploma, supplementary-subject preparation and other non-bachelor awards.',note:`${discoveredCount} official rows = ${records.length} verified undergraduate identities + ${exclusions.length} explicit non-undergraduate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/tuebingen-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${discoveredCount} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
