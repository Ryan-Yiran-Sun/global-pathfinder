import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EmoryRow={name:string;levels:string[];programUrl:string}

const schoolId='catalog-united-states-19'
const schoolName='Emory University'
const catalogUrl='https://www.emory.edu/academics/degrees-programs?level=611'
const checkedAt=currentHongKongDate()
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/emory/current-bachelors-directory.html')

const decodeHtml=(value:string)=>value.replace(/&#039;/g,"'").replace(/&amp;/g,'&').replace(/&rsquo;/g,"'").replace(/&nbsp;/g,' ').trim()

const parseRows=(html:string):EmoryRow[]=>[...html.matchAll(/<details[\s\S]*?<summary[\s\S]*?<span class="text-display-sm[^>]*>\s*<span[^>]*>\s*([^<\n][^<]*?)(?:\s*<a|\s*<\/span>)[\s\S]*?<\/summary>([\s\S]*?)<\/details>/g)].map(match=>{
  const body=match[2]
  const levelSection=body.split('<h3 class="font-sans text-base font-bold">School:</h3>')[0]
  const levels=[...levelSection.matchAll(/<li class="ml-0 inline">\s*([^<]+?)\s*<\/li>/g)].map(level=>decodeHtml(level[1]).replace(/,$/,''))
  const linkedUrl=body.match(/<a\s+href="([^"]+)"[\s\S]*?>\s*Learn more/)?.[1]
  const programUrl=linkedUrl&&new URL(linkedUrl).hostname.endsWith('emory.edu')?linkedUrl.replace(/^http:\/\//i,'https://'):catalogUrl
  return {name:decodeHtml(match[1]),levels,programUrl}
})

const main=async()=>{
  const school=allSchools.find(record=>record.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error('Emory University identity mismatch.')
  const refresh=process.argv.includes('--refresh')
  let html:string
  if(refresh){
    const pages=await Promise.all([0,1,2,3,4,5].map(page=>readOfficialOrEvidence(`${catalogUrl}&page=${page}`,resolve(process.cwd(),`docs/catalog-evidence/emory/current-bachelors-directory-page-${page}.html`),true,{minLength:100_000})))
    html=pages.at(-1)||''
    await mkdir(resolve(process.cwd(),'docs/catalog-evidence/emory'),{recursive:true})
    await writeFile(evidencePath,html,'utf8')
  }else{
    try{html=await readFile(evidencePath,'utf8')}catch{html=await readFile('/tmp/emory-bachelor-5.html','utf8');await mkdir(resolve(process.cwd(),'docs/catalog-evidence/emory'),{recursive:true});await writeFile(evidencePath,html,'utf8')}
  }
  const rows=parseRows(html)
  if(rows.length!==132||new Set(rows.map(row=>row.name)).size!==132)throw new Error(`Emory official Bachelor filter denominator drift: ${rows.length} rows / ${new Set(rows.map(row=>row.name)).size} unique names.`)
  if(!html.includes('class="js-pager__items"')||html.includes('rel="next"'))throw new Error('Emory final-page pagination evidence drifted.')

  const accepted=rows.filter(row=>row.levels.some(level=>/^(?:Major|Area Depth|Concentration)$/.test(level))||row.levels.length===1)
  const excluded=rows.filter(row=>!accepted.includes(row))
  const records=accepted.map((row,index):UndergraduateProgramIdentity=>({
    id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,
    schoolId,officialName:row.name,degreeType:`Bachelor-level ${row.levels.filter(level=>level!=="Bachelor's").join(' / ')||'program'}`,
    subjectAreas:catalogSubjectAreas(row.name),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:`${schoolName} official Bachelor's-filtered degree and program directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,
    note:`Exact identity from the official Bachelor's filter. Official type labels: ${row.levels.join(', ')}.`,canonicalProgramKey:row.name,catalogAcademicYear:'Live official directory checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:school.city,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current',
  }))
  const exclusions=excluded.map(row=>({officialName:row.name,url:row.programUrl,reason:`Official Bachelor's-filtered directory labels the option only as ${row.levels.filter(level=>level!=="Bachelor's").join(' / ')||'non-major undergraduate option'}; it is not a standalone major, concentration, area depth, or bachelor award`}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['emory.edu'],catalogAcademicYear:'Live official directory checked 2026-07-31',platform:"Emory official Bachelor's-filtered degree and program directory",sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:"Reconciled the final accumulated page of Emory's official university-wide Bachelor's filter, which includes Emory College, Oxford College, Goizueta Business School, and the School of Nursing. Major, concentration, area-depth, and standalone bachelor-award rows are retained; minor-only rows are explicit exclusions.",note:`${rows.length} unique official Bachelor-filter rows = ${records.length} bachelor-bearing program identities + ${exclusions.length} minor-only exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/emory-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName} catalog complete: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved = ${rows.length} official rows.\n`)
}

await main()
