import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug,catalogSubjectAreas,currentHongKongDate,importCatalogReconciliation,type CatalogReconciliation,writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-united-states-29',schoolName='Rutgers University'
const catalogUrl='https://www.rutgers.edu/academics/explore-undergraduate-programs'
const checkedAt=currentHongKongDate(),evidenceDir=resolve(process.cwd(),'docs/catalog-evidence/rutgers/pages')
const clean=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&#039;/g,"'").replace(/\s+/g,' ').trim()

const main=async()=>{
  const school=allSchools.find(row=>row.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error('Rutgers identity mismatch.')
  const pages=await Promise.all(Array.from({length:17},(_,index)=>readFile(resolve(evidenceDir,`page-${index}.html`),'utf8')))
  if(pages.slice(0,-1).some(page=>!page.includes('rel="next"'))||pages[16].includes('rel="next"'))throw new Error('Rutgers official pager boundary drift.')
  const offerings:{name:string;campus:string;school:string;url:string}[]=[]
  let majorCount=0
  for(const page of pages){
    const blocks=[...page.matchAll(/<li class="views-row accordion-list-item">([\s\S]*?)<\/li>/g)]
    majorCount+=blocks.length
    for(const [,block] of blocks){
      const name=clean(block.match(/<h3>([\s\S]*?)<\/h3>/)?.[1]||'')
      for(const [,row] of block.matchAll(/<tr class="program_implementation">([\s\S]*?)<\/tr>/g)){
        const cells=[...row.matchAll(/<td>([\s\S]*?)<\/td>/g)].map(match=>clean(match[1]))
        const url=row.match(/<a href="([^"]+)"/)?.[1]||''
        if(!name||cells.length<2||!url)throw new Error(`Incomplete Rutgers implementation under ${name||'unknown major'}.`)
        offerings.push({name,campus:cells[0],school:cells[1],url:new URL(url,catalogUrl).toString().replace(/^http:/,'https:')})
      }
    }
  }
  const unique=[...new Map(offerings.map(row=>[`${row.name}::${row.campus}::${row.school}::${row.url}`,row])).values()]
  if(majorCount!==168||unique.length!==245)throw new Error(`Rutgers official denominator drift: ${majorCount} majors / ${unique.length} implementations.`)
  const records=unique.map((row,index):UndergraduateProgramIdentity=>({
    id:`program-${schoolId}-${catalogSlug(`${row.name}-${row.campus}-${row.school}`)}-${String(index+1).padStart(3,'0')}`,
    schoolId,officialName:row.name,degreeType:`Undergraduate major · ${row.school}`,subjectAreas:catalogSubjectAreas(row.name),
    programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Rutgers official Explore Undergraduate Programs directory',checkedAt,
    status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,
    note:`Exact current major implementation listed by Rutgers for ${row.campus} through ${row.school}.`,
    canonicalProgramKey:`${row.name}::${row.campus}::${row.school}`,catalogAcademicYear:'Live official directory checked 2026-07-31',
    catalogSourceUrl:catalogUrl,campus:row.campus,teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:row.campus.includes('Online')?'online':'on-campus',currentStatus:'current'
  }))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['rutgers.edu'],catalogAcademicYear:'Live official directory checked 2026-07-31',platform:'Drupal complete paginated undergraduate directory',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Traversed every official directory page from page 0 through the terminal page 16. Retained every program implementation row, preserving the exact major name, campus, school, and official Learn More URL; campus-specific implementations are separate actionable application identities.',note:`168 official major headings resolve to 245 campus/school implementations; 245 = 245 verified + 0 excluded + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/rutgers-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 168 majors / 245 implementations = 245 verified + 0 excluded + 0 unresolved.\n`)
}

await main()
