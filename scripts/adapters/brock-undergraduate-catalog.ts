import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-canada-18',schoolName='Brock University',catalogUrl='https://brocku.ca/programs/'
const evidenceRoot=resolve(process.cwd(),'docs/catalog-evidence/brock/current-undergraduate-programs')
const directoryPath=resolve(evidenceRoot,'directory.official.md'),outcomeDirectory=resolve(evidenceRoot,'outcomes'),expectedTotal=79
const titleCase=(value:string)=>value.split('-').map(part=>part==='bch'?'BCH':part[0].toUpperCase()+part.slice(1)).join(' ')
const exactDegree=(slug:string)=>({
  'bachelor-of-business':'Bachelor of Business Administration',
  'bachelor-of-arts-and-sciences':'Bachelor of Arts and Sciences',
  'bachelor-of-child-health-bch':'Bachelor of Child Health (BCH)',
  'bachelor-of-computing-and-business':'Bachelor of Computing and Business',
  'bachelor-of-recreation-and-leisure':'Bachelor of Recreation and Leisure Studies',
}[slug]||titleCase(slug))

const main=async()=>{
  const directory=await readFile(directoryPath,'utf8')
  const rows=[...directory.matchAll(/^### \[([^\]]+)\]\((https:\/\/brocku\.ca\/programs\/undergraduate\/[a-z0-9-]+\/?)\)$/gm)].map(match=>({name:match[1],url:canonicalCatalogUrl(match[2])}))
  if(rows.length!==expectedTotal||new Set(rows.map(row=>row.url)).size!==expectedTotal)throw new Error(`${schoolName}: official directory denominator changed (${rows.length}/${expectedTotal}).`)
  const degreeMap=new Map<string,Set<string>>()
  const outcomeFiles=(await import('node:fs/promises')).readdir(outcomeDirectory)
  for(const file of await outcomeFiles){
    if(!file.endsWith('.md'))continue
    const slug=file.slice(0,-3),degree=exactDegree(slug),text=await readFile(resolve(outcomeDirectory,file),'utf8')
    for(const match of text.matchAll(/https:\/\/brocku\.ca\/programs\/undergraduate\/[a-z0-9-]+\/?/g)){
      const url=canonicalCatalogUrl(match[0]),values=degreeMap.get(url)||new Set<string>();values.add(degree);degreeMap.set(url,values)
    }
  }
  degreeMap.set(canonicalCatalogUrl('https://brocku.ca/programs/undergraduate/kinesiology/'),new Set(['Bachelor of Kinesiology','Bachelor of Science in Kinesiology']))
  degreeMap.set(canonicalCatalogUrl('https://brocku.ca/programs/undergraduate/physical-education/'),new Set(['Bachelor of Physical Education']))
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const degrees=[...(degreeMap.get(row.url)||[])],bachelors=degrees.filter(degree=>degree.startsWith('Bachelor'))
    if(degrees.includes('Minor Only')){exclusions.push({officialName:row.name,url:row.url,reason:'Official outcome taxonomy classifies this listing as Minor only.'});continue}
    if(!bachelors.length)throw new Error(`${schoolName}: no official bachelor outcome mapped for ${row.name}.`)
    const flags=[/Adult Education|Early Childhood Education|Indigenous Educational Studies|Teacher Education – Consecutive|Technological Education/.test(row.name)?'Official directory marks this route as no entry from high school.':'',degrees.some(degree=>degree.startsWith('Master'))?'Official page also includes an accelerated master component; only bachelor award(s) are represented here.':''].filter(Boolean)
    records.push({id:`program-brock-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:bachelors.join(' | '),subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'Brock University official undergraduate directory and official degree/outcome taxonomy',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:`Official current undergraduate listing mapped to official outcome taxonomy: ${bachelors.join(' | ')}.${flags.length?` ${flags.join(' ')}`:''}`,canonicalProgramKey:new URL(row.url).pathname.replace(/\/$/,''),catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'St. Catharines, Ontario',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['brocku.ca'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'Official WordPress undergraduate directory, CPT sitemap, and degree/outcome taxonomy',sourceUrls:[catalogUrl,'https://brocku.ca/programs/wp-sitemap-posts-brocku-programs-1.xml','https://brocku.ca/programs/wp-sitemap-taxonomies-outcome-1.xml'],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Reconciled all 79 unique current undergraduate URLs shown by the official directory against the identical official custom-post-type sitemap denominator. Mapped each listing to Brock official degree/outcome taxonomy pages; the two taxonomy pages whose cards omit canonical links were resolved from their official page text. Retained every bachelor-bearing listing and explicitly excluded all minor-only listings.',note:`79 official undergraduate listings = ${records.length} verified bachelor-bearing identities + ${exclusions.length} explicit minor-only exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/brock-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 79 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
