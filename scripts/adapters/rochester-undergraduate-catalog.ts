import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-30', schoolName='University of Rochester'
const catalogUrl='https://www.rochester.edu/academics/programs.html'
const checkedAt=currentHongKongDate()

const main=async()=>{
  const school=allSchools.find(record=>record.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error('Rochester application identity mismatch.')
  const markdown=await readFile(resolve(process.cwd(),'docs/catalog-evidence/rochester/current-academic-programs.md'),'utf8')
  const body=markdown.slice(markdown.indexOf('Programs (including majors and minors)Type of degree'),markdown.indexOf('[How to apply]'))
  let academicSchool=''
  const rows:Array<{school:string;name:string;url:string;awards:string}>=[]
  for(const line of body.split('\n')){
    const heading=line.match(/^## (.+)$/); if(heading){academicSchool=heading[1];continue}
    const row=line.match(/^\[([^\]]+)\]\(([^)]+)\)(.+)$/)
    if(row)rows.push({school:academicSchool,name:row[1],url:canonicalCatalogUrl(row[2]).replace(/^http:\/\//i,'https://'),awards:row[3].trim()})
  }
  if(rows.length!==248||new Set(rows.map(row=>`${row.school}::${row.name}`)).size!==248)throw new Error(`Rochester denominator drift: ${rows.length}.`)
  const bachelor=/(^|,\s*)(BA|BS|BM|ABSN|BS\/MS)(,|$)/
  const accepted=rows.filter(row=>bachelor.test(row.awards))
  const exclusions=rows.filter(row=>!bachelor.test(row.awards)).map(row=>({officialName:row.name,url:row.url,reason:`Official awards are ${row.awards}; no bachelor award listed`}))
  const records=accepted.map((row,index):UndergraduateProgramIdentity=>({id:`program-${schoolId}-${catalogSlug(`${row.name}-${row.school}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:`Official listed awards: ${row.awards}`,subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:`${schoolName} official Academic Programs directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact program identity from the complete university-wide directory. School: ${row.school}. Bachelor-bearing rows are retained without inferring which additional listed awards share identical curricula.`,canonicalProgramKey:`${row.school}::${row.name}`,catalogAcademicYear:'Live official directory checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:school.city,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['rochester.edu'],catalogAcademicYear:'Live official directory checked 2026-07-31',platform:'University-wide official Academic Programs directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Reconciled every unique Program + School row in the complete official university-wide Academic Programs directory. Retained each row whose published award list explicitly contains BA, BS, BM, ABSN or BS/MS; minor-only, certificate-only and graduate/professional-only rows are explicit exclusions.',note:`${rows.length} official rows = ${records.length} bachelor-bearing identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/rochester-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName} catalog complete: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved = ${rows.length} official rows.\n`)
}
await main()
