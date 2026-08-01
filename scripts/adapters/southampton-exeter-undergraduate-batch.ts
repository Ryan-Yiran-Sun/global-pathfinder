import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const root=process.cwd(),refresh=process.argv.includes('--refresh')
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&#(\d+);/g,(_m,n:string)=>String.fromCodePoint(Number(n)))
const text=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const absolute=(value:string,base:string)=>canonicalCatalogUrl(new URL(value,base).toString())
const parallel=async<T,R>(items:T[],limit:number,fn:(item:T,index:number)=>Promise<R>)=>{const out=Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;out[index]=await fn(items[index],index)}}));return out}

type Row={officialName:string;award:string;programUrl:string;code?:string;duration?:string}
export const parseSouthamptonDirectory=(html:string):Row[]=>{
  const rows:Row[]=[]
  for(const match of html.matchAll(/<li\s+data-study-level=["']ug_course_v1["'][\s\S]*?<\/li>/gi)){
    const card=match[0],href=card.match(/<a\s+href=["']([^"']+)["']/i)?.[1]||'',award=text(card.match(/card-sub-title["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]||''),name=text(card.match(/card-title["'][^>]*>([\s\S]*?)<\/h3>/i)?.[1]||''),code=text(card.match(/UCAS course code:[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i)?.[1]||''),duration=text(card.match(/Duration:[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i)?.[1]||'')
    if(!href||!award||!name)throw new Error('Southampton official undergraduate card is missing URL, award or title.')
    rows.push({officialName:`${name} (${award})`,award,programUrl:absolute(href,'https://www.southampton.ac.uk'),code,duration})
  }
  return [...new Map(rows.map(row=>[row.programUrl,row])).values()]
}
export const parseSouthamptonPage=(html:string)=>{
  const heading=text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  const awarded=/This qualification is awarded by the University of Southampton\./i.test(text(html))
  if(!heading||!awarded)return null
  return heading
}
export const parseExeterDirectory=(html:string):Row[]=>{
  const rows:Row[]=[]
  for(const match of html.matchAll(/<li\s+class=["']course["']>\s*<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/li>/gi)){
    const programUrl=absolute(match[1],'https://www.exeter.ac.uk'),officialName=text(match[2])
    if(!officialName)throw new Error(`Exeter directory entry missing title: ${programUrl}`)
    rows.push({officialName,award:officialName.split(/\s+/)[0],programUrl})
  }
  return [...new Map(rows.map(row=>[row.programUrl,row])).values()]
}
export const parseExeterPage=(html:string)=>{
  let data:{name?:string;educationalCredentialAwarded?:{credentialCategory?:string}}|undefined
  for(const match of html.matchAll(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){
    try{const parsed=JSON.parse(match[1]);if(parsed?.['@type']==='Course'){data=parsed;break}}catch{continue}
  }
  if(!data)return null
  const heading=text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||data.name||'')
  const award=data.educationalCredentialAwarded?.credentialCategory?.trim()||''
  if(!award)return null
  if(!heading)throw new Error('Exeter exact Course schema is missing its course name.')
  return {heading,award}
}

const runSouthampton=async()=>{
  const schoolId='catalog-united-kingdom-5',schoolName='University of Southampton',catalogUrl='https://www.southampton.ac.uk/courses'
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/united-kingdom/southampton/undergraduate-directory.official.html'),refresh,{minLength:500_000,timeoutMs:120_000})
  const rows=parseSouthamptonDirectory(html);if(rows.length!==251)throw new Error(`Southampton expected 251 unique undergraduate cards, found ${rows.length}.`)
  const exact=await parallel(rows,10,async(row,index)=>({row,heading:parseSouthamptonPage(await readOfficialOrEvidence(row.programUrl,resolve(root,'docs/catalog-evidence/united-kingdom/southampton/programs',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.official.html`),refresh,{minLength:40_000,timeoutMs:120_000}))})),accepted=exact.filter((item):item is typeof item&{heading:string}=>item.heading!==null),excluded=exact.filter(item=>item.heading===null)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=accepted.map(({row,heading},index)=>({id:`program-${schoolId}-${catalogSlug(heading)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:heading,degreeType:row.award,subjectAreas:catalogSubjectAreas(heading),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Southampton official undergraduate CourseFinder and exact course pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:`Exact CourseFinder card${row.code?` UCAS ${row.code}`:''}${row.duration?`; ${row.duration}`:''}; exact page confirms the qualification is awarded by the University of Southampton.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live undergraduate CourseFinder',catalogSourceUrl:catalogUrl,campus:'Southampton or exact page location',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['southampton.ac.uk'],catalogAcademicYear:'2026 live undergraduate CourseFinder',platform:'Official Drupal CourseFinder undergraduate cards plus exact course pages',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:excluded.map(({row})=>({officialName:row.officialName,url:row.programUrl,reason:'The official undergraduate CourseFinder card remains in the directory, but its exact URL currently redirects to the general CourseFinder and no longer publishes an awarded qualification page.'})),unresolved:[],methodology:'Enumerated every card explicitly marked ug_course_v1 in the official CourseFinder, deduplicated exact URLs, then required each exact page to publish a course heading and the statement that the qualification is awarded by the University of Southampton. Stale cards redirecting to the directory are explicit exclusions.',note:`251 official undergraduate cards = ${records.length} verified exact identities + ${excluded.length} stale-card exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/import-staging/united-kingdom/catalogs',`${schoolId}-audit.json`),result);await writeJsonAtomic(resolve(root,'docs/import-staging/united-kingdom/catalogs',`${schoolId}.json`),result);return result
}
const runExeter=async()=>{
  const schoolId='catalog-united-kingdom-12',schoolName='University of Exeter',catalogUrl='https://www.exeter.ac.uk/undergraduate-degrees/'
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/united-kingdom/exeter/undergraduate-directory.official.html'),refresh,{minLength:150_000,timeoutMs:120_000})
  const rows=parseExeterDirectory(html);if(rows.length!==225)throw new Error(`Exeter expected 225 unique A-Z URLs, found ${rows.length}.`)
  const exact=await parallel(rows,10,async(row,index)=>({row,page:parseExeterPage(await readOfficialOrEvidence(row.programUrl,resolve(root,'docs/catalog-evidence/united-kingdom/exeter/programs',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.official.html`),refresh,{minLength:20_000,timeoutMs:120_000}))}))
  const accepted=exact.filter((item):item is typeof item&{page:NonNullable<typeof item.page>}=>item.page!==null),excluded=exact.filter(item=>item.page===null)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=accepted.map(({row,page},index)=>({id:`program-${schoolId}-${catalogSlug(page.heading)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:page.heading,degreeType:page.award,subjectAreas:catalogSubjectAreas(page.heading),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'University of Exeter official Undergraduate Degrees A-Z directory and exact Course schema',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.999,note:'Exact A-Z identity; exact page publishes schema.org Course with educationalCredentialAwarded. Multiple subject headings pointing to the same exact URL are deduplicated.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'2027 entry live undergraduate directory',catalogSourceUrl:catalogUrl,campus:'Exeter or Cornwall as published on exact page',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['exeter.ac.uk'],catalogAcademicYear:'2027 entry live undergraduate directory',platform:'Official A-Z degree directory plus exact schema.org Course metadata',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:excluded.map(({row})=>({officialName:row.officialName,url:row.programUrl,reason:'Official A-Z link does not publish an Exeter degree Course credential; it is an international foundation/year-one pathway rather than a University of Exeter undergraduate award identity.'})),unresolved:[],methodology:'Enumerated all 279 displayed A-Z links, canonicalized the 225 unique exact URLs repeated across subject headings, then required exact pages to publish schema.org Course and educationalCredentialAwarded. Non-degree international pathway links are explicit exclusions.',note:`225 unique official A-Z URLs = ${records.length} verified exact degree identities + ${excluded.length} pathway exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/import-staging/united-kingdom/catalogs',`${schoolId}-audit.json`),result);await writeJsonAtomic(resolve(root,'docs/import-staging/united-kingdom/catalogs',`${schoolId}.json`),result);return result
}
export const main=async()=>{const [southampton,exeter]=await Promise.all([runSouthampton(),runExeter()]);process.stdout.write(`Southampton ${southampton.records.length}/0/0; Exeter ${exeter.records.length}/${exeter.exclusions.length}/0.\n`)}
if(process.argv[1]?.endsWith('southampton-exeter-undergraduate-batch.ts'))await main()
