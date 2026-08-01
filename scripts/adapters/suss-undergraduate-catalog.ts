import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-singapore-2',schoolName='Singapore University of Social Sciences',catalogUrl='https://www.suss.edu.sg/courses/programme-finder'
const root=resolve(process.cwd(),'docs/catalog-evidence/suss/current-undergraduate-programs'),pages=resolve(root,'pages'),expectedTotal=46
const degreeFromTitle=(title:string)=>title.replace(/\s*\(Part-Time\)\s*/i,'').replace(/^BA\s+/,'Bachelor of Arts in ').replace(/^BSc\s+/,'Bachelor of Science in ').replace(/^BEng\s+/,'Bachelor of Engineering in ').trim()
const main=async()=>{
  const sitemap=await readFile(resolve(root,'sitemap.official.md'),'utf8')
  const discovered=[...sitemap.matchAll(/https:\/\/www\.suss\.edu\.sg\/(?:courses\/programme-finder|programmes)\/detail\/([A-Za-z0-9%_.-]+)/gi)].map(match=>`https://www.suss.edu.sg/programmes/detail/${match[1]}`).filter(url=>/\/detail\/(?:ba-|bachelor-|beng-|bsc-|ft-bachelor-|pt-bachelor-|pt-bsc-)/i.test(url))
  const canonicalByIdentity=new Map(discovered.map(url=>[url.toLowerCase().replace('/detail/bachelor-of-arts-in-chinese-studies','/detail/ba-chinese-studies'),url.toLowerCase().replace('/detail/bachelor-of-arts-in-chinese-studies','/detail/ba-chinese-studies')]))
  const urls=[...canonicalByIdentity.values()].sort()
  if(urls.length!==expectedTotal)throw new Error(`${schoolName}: official sitemap undergraduate denominator changed (${urls.length}/${expectedTotal}).`)
  const files=new Set(await readdir(pages)),checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[]
  for(const [index,url] of urls.entries()){
    const slug=url.split('/').at(-1)!,file=`${slug}.md`;if(!files.has(file))throw new Error(`${schoolName}: missing official exact-page evidence ${slug}.`)
    const text=await readFile(resolve(pages,file),'utf8');if(text.length<500||/RateLimitTriggeredError/.test(text))throw new Error(`${schoolName}: invalid exact-page evidence ${slug}.`)
    const title=text.match(/^Title:\s*(.+)$/m)?.[1]?.trim();if(!title)throw new Error(`${schoolName}: exact page title missing ${slug}.`)
    const officialName=degreeFromTitle(title),mode=/^ft-/i.test(slug)?'full-time':/^pt-/i.test(slug)||!/^ft-/i.test(slug)?'part-time':'unknown'
    records.push({id:`program-suss-${catalogSlug(slug)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName,degreeType:officialName,subjectAreas:catalogSubjectAreas(officialName),programUrl:canonicalCatalogUrl(url),sourceUrl:catalogUrl,sourceName:'SUSS official sitemap and exact Programme Finder pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:`Exact current official SUSS programme page. Published title: ${title}; study mode represented by the official programme identity: ${mode}.`,canonicalProgramKey:new URL(url).pathname.toLowerCase(),catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Singapore',teachingLanguage:['English'],attendanceMode:mode,deliveryMode:'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['suss.edu.sg'],catalogAcademicYear:`Live official catalogue checked ${checkedAt}`,platform:'Official Sitefinity sitemap plus exact Programme Finder pages',sourceUrls:[catalogUrl,'https://www.suss.edu.sg/sitemap.xml'],checkedAt,discoveredCount:expectedTotal,records,exclusions:[],unresolved:[],methodology:'Extracted every bachelor-pattern Programme Finder identity from the complete official SUSS sitemap, canonicalised legacy/current programme routes, then required a valid exact official page and published title for every identity. Full-time and part-time variants remain separate because SUSS publishes them as distinct programmes with separate URLs and curricula.',note:`46 official bachelor programme identities = 46 verified exact pages + 0 exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/suss-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 46 = 46 verified + 0 excluded + 0 unresolved.\n`)
}
await main()
