import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const schoolId='catalog-germany-11',schoolName='University of Münster',catalogUrl='https://www.uni-muenster.de/ZSB/studienfuehrer/',root=process.cwd(),refresh=process.argv.includes('--refresh')
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ').replace(/&auml;/gi,'ä').replace(/&ouml;/gi,'ö').replace(/&uuml;/gi,'ü').replace(/&szlig;/gi,'ß').replace(/&#(\d+);/g,(_m,n:string)=>String.fromCodePoint(Number(n)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
type Row={officialName:string;programUrl:string;degreeCode:string;degreeTitle:string}
export const parseMuensterDirectory=(html:string):Row[]=>{
  const rows:Row[]=[]
  for(const match of html.matchAll(/<tr[^>]*>\s*<td[^>]*class=["'][^"']*tab4[^"']*["'][^>]*>([\s\S]*?)<\/td>([\s\S]*?)<\/tr>/gi)){
    const officialName=text(match[1]);if(!officialName)continue
    for(const link of match[2].matchAll(/<a[^>]+href=["']([^"']*zeigefach\.php\?nr=\d+)["'][^>]*title=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi))rows.push({officialName,programUrl:canonicalCatalogUrl(new URL(decode(link[1]),catalogUrl).href),degreeCode:text(link[3]),degreeTitle:decode(link[2])})
  }
  return [...new Map(rows.map(row=>[row.programUrl,row])).values()]
}
const isUndergraduate=(row:Row)=>/^(?:ZFB|BSc|BA(?:\(|$)|LL\.B\.|MTheol|LIZ|KPR|STEX|BM$)/i.test(row.degreeCode)||/Bachelor|Staatsexamen|Magister Theologiae|Kirchliche Prüfung/i.test(row.degreeTitle)
const mapConcurrent=async<T,R>(items:T[],concurrency:number,mapper:(item:T,index:number)=>Promise<R>)=>{const out=Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{while(cursor<items.length){const index=cursor++;out[index]=await mapper(items[index],index)}}));return out}
export const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/germany/muenster/current-studienfuehrer.html'),refresh,{minLength:80_000})
  const all=parseMuensterDirectory(html);if(all.length!==297)throw new Error(`Münster official current directory expected 297 exact routes, found ${all.length}.`)
  const undergraduate=all.filter(isUndergraduate),excluded=all.filter(row=>!isUndergraduate(row))
  const pages=await mapConcurrent(undergraduate,4,async(row,index)=>{const exact=await readOfficialOrEvidence(row.programUrl,resolve(root,'docs/catalog-evidence/germany/muenster/programs',`${String(index+1).padStart(3,'0')}-${catalogSlug(`${row.officialName}-${row.degreeCode}`)}.html`),refresh,{minLength:18_000});const plain=text(exact);const degree=plain.match(/Abschluss:\s*(.+?)\s+Studieninformationen/i)?.[1]?.trim()||row.degreeTitle;if(!/Bachelor|Staatsexamen|Magister|Kirchliche|Lizentiat/i.test(degree))throw new Error(`${row.officialName}: exact page missing undergraduate credential (${degree}).`);return {...row,degree}})
  const checkedAt=currentHongKongDate();const records:UndergraduateProgramIdentity[]=pages.map((page,index)=>({id:`program-${schoolId}-${catalogSlug(`${page.officialName}-${page.degreeCode}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:page.officialName,degreeType:page.degree,subjectAreas:catalogSubjectAreas(page.officialName),programUrl:page.programUrl,sourceUrl:catalogUrl,sourceName:'University of Münster official current Studienführer and exact programme pages',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current route ${page.degreeCode}. The current directory is the denominator; graduate routes are explicit exclusions. Fees and application fields remain separate evidence.`,canonicalProgramKey:page.programUrl,catalogAcademicYear:'Current 2026-2027 Studienführer',catalogSourceUrl:catalogUrl,campus:'Münster',teachingLanguage:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uni-muenster.de'],catalogAcademicYear:'Current 2026-2027 Studienführer',platform:'Official ZSB Studienführer current complete table and exact PHP programme pages',sourceUrls:[catalogUrl,...undergraduate.map(row=>row.programUrl)],checkedAt,discoveredCount:all.length,records,exclusions:excluded.map(row=>({officialName:`${row.officialName} (${row.degreeCode})`,url:row.programUrl,reason:`Official current directory credential ${row.degreeTitle} is a graduate/certificate route, not undergraduate entry.`})),unresolved:[],methodology:'Enumerated all 297 unique exact routes from the official current Studienführer table, classified the official credential code/title, cached every undergraduate-entry exact page and required its published degree to confirm undergraduate entry.',note:`297 official current routes = ${records.length} verified undergraduate-entry identities + ${excluded.length} explicit non-undergraduate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/import-staging/germany/catalogs',`${schoolId}-audit.json`),result);await writeJsonAtomic(resolve(root,'docs/import-staging/germany/catalogs',`${schoolId}.json`),result);process.stdout.write(`${schoolName}: 297 = ${records.length} verified + ${excluded.length} excluded + 0 unresolved.\n`)
}
if(process.argv[1]?.endsWith('muenster-undergraduate-catalog.ts'))await main()
