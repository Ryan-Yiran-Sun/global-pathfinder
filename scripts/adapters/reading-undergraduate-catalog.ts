import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const root=process.cwd(),schoolId='catalog-united-kingdom-21',schoolName='University of Reading',catalogUrl='https://www.reading.ac.uk/ready-to-study/study/undergraduate-study'
const cacheRoot=resolve(root,'/tmp/gpf-catalogs/reading-subjects'),evidenceRoot=resolve(root,'docs/catalog-evidence/reading/subject-pages')
type Row={officialName:string;programUrl:string}
const text=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&#160;|&amp;/gi,' ').replace(/\s+/g,' ').trim()
export const parseReadingSubjectPage=(html:string):Row[]=>[...html.matchAll(/<a href=["'](https:\/\/www\.reading\.ac\.uk\/ready-to-study\/study\/subject-area\/[^"'?]+-ug\/[^"'?]+)["'] class=["']text-color-standout-dark text-weight-heavy[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match=>({programUrl:canonicalCatalogUrl(match[1]),officialName:text(match[2])}))
const degree=(name:string)=>name.match(/^(?:BA|BSc|BEng|MEng|LLB|MSci|MPharm|BVetMed|BScEd|BEd|BMus)\b/i)?.[0]||'Undergraduate award published on exact page'

const main=async()=>{
  const files=(await readdir(cacheRoot)).filter(file=>file.endsWith('.html')).sort((left,right)=>Number.parseInt(left)-Number.parseInt(right));if(files.length!==72)throw new Error(`${schoolName}: expected 72 official subject pages, found ${files.length}.`)
  const all:Row[]=[]
  for(const file of files){const source=resolve(cacheRoot,file),target=resolve(evidenceRoot,file);await mkdir(dirname(target),{recursive:true});await copyFile(source,target);all.push(...parseReadingSubjectPage(await readFile(target,'utf8')))}
  const rows=[...new Map(all.map(row=>[row.programUrl,row])).values()];if(rows.length!==322)throw new Error(`${schoolName}: expected 322 exact undergraduate routes, found ${rows.length}.`)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=rows.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(`${row.officialName}-${new URL(row.programUrl).pathname}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:degree(row.officialName),subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Reading official undergraduate subject index and exact course pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current undergraduate course linked by Reading’s complete official A–Z subject index. Placement, study-abroad and foundation variants remain separate where Reading publishes distinct exact pages. Fees and admissions require separate evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'Current live 2026 undergraduate directory',catalogSourceUrl:catalogUrl,campus:'Reading',attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['reading.ac.uk'],catalogAcademicYear:'Current live 2026 undergraduate directory',platform:'Reading official 72-subject A–Z undergraduate directory',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:[],unresolved:[],methodology:'Enumerated all 72 subject pages linked by Reading’s official undergraduate A–Z index in controlled parallel batches, extracted every exact course card, and deduplicated repeated cross-subject appearances only by identical canonical course URL.',note:`322 exact official undergraduate course routes = 322 verified + 0 excluded + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/catalog-evidence/reading/catalog-audit.json'),result);await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 322 = 322 verified + 0 excluded + 0 unresolved.\n`)
}
await main()
