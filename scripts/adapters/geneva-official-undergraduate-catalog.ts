import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialJsonOrEvidence, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const root=process.cwd(),schoolId='catalog-switzerland-3',schoolName='University of Geneva',refresh=process.argv.includes('--refresh')
const catalogUrl='https://www.unige.ch/bachelor-master/'
const apiUrl='https://www.unige.ch/bachelor-master/api/unige_filter_cards/get_page_categories/119/fr_FR/btUnigeFilterCards'
const decode=(value:string)=>value.replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&eacute;/gi,'é').replace(/&egrave;/gi,'è').replace(/&agrave;/gi,'à').replace(/&ocirc;/gi,'ô').replace(/&icirc;/gi,'î').replace(/&uuml;/gi,'ü').replace(/&#(\d+);/g,(_m,n:string)=>String.fromCodePoint(Number(n)))
const text=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
type ApiRow={id:number;name:string;description:string;categories:number[];path:string;image:string}
type BachelorRow={id:number;officialName:string;programUrl:string}
export const parseGenevaApi=(json:string):BachelorRow[]=>{
  const rows=JSON.parse(json) as ApiRow[]
  if(!Array.isArray(rows))throw new Error('UNIGE official page-category API did not return an array.')
  const bachelors=rows.filter(row=>row.categories?.includes(272)).map(row=>({id:row.id,officialName:row.name.trim(),programUrl:canonicalCatalogUrl(row.path)}))
  if(bachelors.some(row=>!row.officialName||!row.programUrl.includes('/bachelor-master/bachelors/')))throw new Error('UNIGE Bachelor category contains an invalid exact page identity.')
  return [...new Map(bachelors.map(row=>[row.id,row])).values()]
}
export const parseGenevaPage=(html:string)=>{
  const heading=text(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  const headerValues=html.match(/page-card__header--values[\s\S]*?<\/ul>/i)?.[0]||''
  const credential=/<span>\s*Bachelor\s*<\/span>/i.test(headerValues)?'Bachelor':''
  const duration=text(html.match(/Durée des études[\s\S]*?page-card__attributes--value[^>]*>([\s\S]*?)<\/div>/i)?.[1]||'')
  const teachingLanguage=text(html.match(/Langue d['’]enseignement[\s\S]*?page-card__attributes--value[^>]*>([\s\S]*?)<\/div>/i)?.[1]||'')
  if(!heading||credential!=='Bachelor')throw new Error(`UNIGE exact Bachelor page failed credential validation: ${heading||'missing heading'}`)
  return {heading,credential,duration,teachingLanguage}
}
const mapConcurrent=async<T,R>(items:T[],limit:number,fn:(item:T,index:number)=>Promise<R>)=>{const out=Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(cursor<items.length){const index=cursor++;out[index]=await fn(items[index],index)}}));return out}
export const main=async()=>{
  const apiJson=await readOfficialJsonOrEvidence(apiUrl,resolve(root,'docs/catalog-evidence/switzerland/geneva/page-categories.official.json'),refresh,{minLength:10_000,timeoutMs:90_000})
  const rows=parseGenevaApi(apiJson)
  if(rows.length!==58)throw new Error(`UNIGE official Bachelor category expected 58 exact pages, found ${rows.length}.`)
  const pages=await mapConcurrent(rows,6,async(row,index)=>{const html=await readOfficialOrEvidence(row.programUrl,resolve(root,'docs/catalog-evidence/switzerland/geneva/programs',`${String(index+1).padStart(2,'0')}-${row.id}-${catalogSlug(row.officialName)}.html`),refresh,{minLength:35_000,timeoutMs:90_000});return {...row,...parseGenevaPage(html)}})
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=pages.map(page=>({id:`program-${schoolId}-${catalogSlug(page.heading)}-${page.id}`,schoolId,officialName:page.heading,degreeType:page.credential,subjectAreas:catalogSubjectAreas(page.heading),programUrl:page.programUrl,sourceUrl:apiUrl,sourceName:'University of Geneva official Bachelor/Master Concrete CMS page-category API and exact Bachelor pages',checkedAt,status:'verified-identity',discoveryMethod:'official-api',confidence:.999,note:`Official Concrete CMS page id ${page.id}; exact page publishes the Bachelor badge${page.duration?`; ${page.duration}`:''}. Teaching language is programme context only, not an applicant-language threshold. Fees and application evidence remain separate.`,canonicalProgramKey:`unige-page:${page.id}`,catalogAcademicYear:'2026-2027 live Bachelor directory',catalogSourceUrl:catalogUrl,campus:'Geneva',teachingLanguage:page.teachingLanguage?[page.teachingLanguage]:[],attendanceMode:'full-time',deliveryMode:/distance|distance/i.test(page.heading)?'online':'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['unige.ch'],catalogAcademicYear:'2026-2027 live Bachelor directory',platform:'Official Concrete CMS page-category API with exact Bachelor pages',sourceUrls:[apiUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Read the official page-category association endpoint used by the UNIGE Bachelor/Master directory, selected category 272 (Bachelor), deduplicated exact Concrete CMS page ids, then cached and required every exact page to publish its Bachelor badge.',note:`${records.length} official Bachelor-category pages = ${records.length} verified exact identities + 0 excluded + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/import-staging/switzerland/catalogs',`${schoolId}-audit.json`),result)
  await writeJsonAtomic(resolve(root,'docs/import-staging/switzerland/catalogs',`${schoolId}.json`),result)
  process.stdout.write(`University of Geneva: ${records.length} verified + 0 excluded + 0 unresolved.\n`)
}
if(process.argv[1]?.endsWith('geneva-official-undergraduate-catalog.ts'))await main()
