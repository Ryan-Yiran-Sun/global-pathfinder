import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Row={title:string;url:string;text:string}
type Evidence={sourceUrl:string;checkedAt:string;pageCount:number;discoveredCount:number;rows:Row[]}
const schoolId='catalog-united-kingdom-32',schoolName='Brunel University London',catalogUrl='https://www.brunel.ac.uk/study/courses'
const credentials=['MOptom','MEng','MSci','BEng','BSc','LLB','BA']
const degree=(name:string)=>credentials.filter(item=>new RegExp(`\\b${item}\\b`).test(name)).join(' / ')||'Undergraduate pathway'

const main=async()=>{
  const evidence=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/brunel/current-course-directory.rendered.official.json'),'utf8')) as Evidence
  const rows=[...new Map(evidence.rows.map(row=>[row.url,row])).values()]
  if(rows.length!==evidence.discoveredCount||evidence.pageCount!==34)throw new Error(`${schoolName}: rendered pagination evidence is incomplete.`)
  const records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    if(!/LevelUndergraduate\b/i.test(row.text)){
      exclusions.push({officialName:row.title,url:row.url,reason:'Official course card is explicitly labelled at a non-undergraduate level.'});return
    }
    records.push({id:`program-brunel-${catalogSlug(row.title)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.title,degreeType:degree(row.title),subjectAreas:catalogSubjectAreas(row.title),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Brunel University London official Explore our courses directory',checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Exact current course identity retained because the university course card explicitly labels its level as Undergraduate.',canonicalProgramKey:row.url,catalogAcademicYear:'Live directory checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:'London',teachingLanguage:['English'],currentStatus:'current'})
  })
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['brunel.ac.uk'],catalogAcademicYear:'Live directory checked 2026-07-31',platform:'Brunel client-rendered paginated complete course directory',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt:evidence.checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Traversed all 34 client-rendered course-directory pages, retained every unique official course URL, and classified solely from the university-published Level label on each card. Only cards labelled Undergraduate are retained; every other directory result is explicitly excluded.',note:`${rows.length} official course cards = ${records.length} Undergraduate identities + ${exclusions.length} explicit non-undergraduate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/brunel-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
