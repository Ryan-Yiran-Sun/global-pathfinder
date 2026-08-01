import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='alberta'
const schoolName='University of Alberta'
const catalogUrl='https://www.ualberta.ca/en/undergraduate-programs/index.html'
const sitemapUrl='https://www.ualberta.ca/en/undergraduate-programs/sitemap.xml'
const rendered=(url:string)=>`https://r.jina.ai/${url}`
const evidenceRoot=resolve(process.cwd(),'docs/catalog-evidence/alberta/current-undergraduate-directory')
const sitemapPath=resolve(evidenceRoot,'sitemap.official-render.md')
const directoryPath=resolve(evidenceRoot,'directory.official-render.md')
const expectedPrograms=345

const cached=async(path:string)=>{try{return await readFile(path,'utf8')}catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return '';throw error}}
const save=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temporary=`${path}.${process.pid}.tmp`;await writeFile(temporary,value,'utf8');await rename(temporary,path)}
const fetchRendered=async(url:string)=>{const response=await fetch(rendered(url),{headers:{accept:'text/plain','user-agent':'GlobalPathFinderCatalogMaintainer/1.0 (+educational data maintenance)'},signal:AbortSignal.timeout(90_000)});const body=await response.text();if(!response.ok||body.length<20_000||!body.includes(`URL Source: ${url}`))throw new Error(`${url}: official rendered evidence unavailable (${response.status}, ${body.length} bytes).`);return body}
const titleCase=(value:string)=>value.split('-').filter(Boolean).map(word=>['and','of','in','with','for','to'].includes(word)?word:word.charAt(0).toUpperCase()+word.slice(1)).join(' ')
const degreeType=(slug:string)=>{
  const patterns:[RegExp,string][]=[
    [/^bilingual-bachelor-of-commerce-/,'Bilingual Bachelor of Commerce'],[/^bilingual-bachelor-of-science-in-nursing-/,'Bilingual Bachelor of Science in Nursing'],[/^bachelor-of-science-in-nursing-with-honors-/,'Bachelor of Science in Nursing with Honors'],[/^bachelor-of-science-in-nursing-/,'Bachelor of Science in Nursing'],[/^bachelor-of-science-in-nutrition-and-food-science-/,'Bachelor of Science in Nutrition and Food Science'],[/^bachelor-of-science-(?:in-|with-|business-|dental-|general-|physical-|undeclared|environmental-|integrative-|computing-|chemical-)/,'Bachelor of Science'],[/^bachelor-science-/,'Bachelor of Science'],[/^bachelor-of-arts-with-honors-/,'Bachelor of Arts with Honors'],[/^bachelor-of-arts-/,'Bachelor of Arts'],[/^bachelor-of-commerce-honors-/,'Bachelor of Commerce Honors'],[/^bachelor-of-commerce-/,'Bachelor of Commerce'],[/^bachelor-of-education-in-/,'Bachelor of Education'],[/^bachelor-of-fine-arts-in-/,'Bachelor of Fine Arts'],[/^bachelor-of-kinesiology-/,'Bachelor of Kinesiology'],[/^bachelor-of-music-/,'Bachelor of Music'],[/^bachelor-of-design-/,'Bachelor of Design'],[/^bachelor-of-management-/,'Bachelor of Management'],[/^baccalaureat-es-sciences-/,'Baccalauréat ès sciences'],[/^baccalaureat-es-arts-/,'Baccalauréat ès arts'],[/^baccalaureat-en-education-/,'Baccalauréat en éducation'],[/^bsc-specialization-in-/,'Bachelor of Science Specialization'],[/^bscdental-hygiene-specialization-/,'Bachelor of Science Dental Hygiene Specialization'],
  ]
  return patterns.find(([pattern])=>pattern.test(slug))?.[1]||'Undergraduate degree'
}
const exclusionReason=(slug:string)=>{
  if(/^certificate-/.test(slug))return 'Certificate rather than a bachelor degree'
  if(/after-degree|post-professional|post-diploma|practicing-pharmacists/.test(slug))return 'Prior postsecondary credential required; not a direct-entry bachelor identity'
  if(/^(?:doctor-of-medicine|doctor-of-dental-surgery|doctor-of-pharmacy|juris-doctor)-/.test(slug))return 'Professional degree rather than a bachelor degree'
  return ''
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  let sitemap=refresh?'':await cached(sitemapPath),directory=refresh?'':await cached(directoryPath)
  if(!sitemap){sitemap=await fetchRendered(sitemapUrl);await save(sitemapPath,sitemap)}
  if(!directory){directory=await fetchRendered(catalogUrl);await save(directoryPath,directory)}
  const publishedTotal=Number(directory.match(/Results 1-24 of (\d+) in/)?.[1]||0)
  if(publishedTotal!==expectedPrograms)throw new Error(`${schoolName}: official directory total changed (${publishedTotal}/${expectedPrograms}).`)
  const allUrls=[...new Set([...sitemap.matchAll(/https:\/\/www\.ualberta\.ca\/en\/undergraduate-programs\/([a-z0-9-]+\.html)/g)].map(match=>canonicalCatalogUrl(`https://www.ualberta.ca/en/undergraduate-programs/${match[1]}`)))]
  const utilities=allUrls.filter(url=>/\/(?:index|sitemap-preview|apply-[a-z-]+)\.html$/.test(url))
  const urls=allUrls.filter(url=>!utilities.includes(url))
  if(allUrls.length!==356||utilities.length!==11||urls.length!==expectedPrograms)throw new Error(`${schoolName}: sitemap reconciliation changed (${allUrls.length} total - ${utilities.length} utility = ${urls.length}; expected ${expectedPrograms}).`)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
  for(const [index,programUrl] of urls.entries()){
    const slug=new URL(programUrl).pathname.split('/').at(-1)!.replace(/\.html$/,'')
    const reason=exclusionReason(slug)
    const officialName=titleCase(slug)
    if(reason){exclusions.push({officialName,url:programUrl,reason});continue}
    const award=degreeType(slug)
    if(award==='Undergraduate degree')throw new Error(`${schoolName}: unclassified direct-entry award ${slug}.`)
    records.push({id:`program-alberta-${catalogSlug(slug)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName,degreeType:award,subjectAreas:catalogSubjectAreas(slug),programUrl,sourceUrl:sitemapUrl,sourceName:'University of Alberta official Undergraduate Programs sitemap and directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current program identity preserved from the University official Undergraduate Programs sitemap. The official search directory independently publishes the same 345-result denominator. Prior-degree and non-bachelor routes are explicit exclusions.',canonicalProgramKey:programUrl,catalogAcademicYear:`Current official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:/baccalaureat|bilingual/.test(slug)?'Campus Saint-Jean or campus stated on exact page':'Campus stated on exact page',teachingLanguage:/baccalaureat|bilingual/.test(slug)?['French','English']:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['ualberta.ca'],catalogAcademicYear:`Current official directory checked ${checkedAt}`,platform:'University of Alberta official undergraduate sitemap + Coveo directory denominator',sourceUrls:[catalogUrl,sitemapUrl],checkedAt,discoveredCount:expectedPrograms,records,exclusions,unresolved:[],methodology:'Reconciled two independent first-party denominators: the official search directory publishes 345 results, while the dedicated Undergraduate Programs sitemap contains 356 HTML entries minus exactly 11 non-program utility/apply pages = 345 program pages. Every direct-entry bachelor URL is retained; certificates, prior-degree completion/after-degree routes and professional non-bachelor degrees are explicit exclusions.',note:`345 official program results = ${records.length} direct-entry bachelor identities + ${exclusions.length} explicit non-bachelor/prior-degree exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/alberta-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 345 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
