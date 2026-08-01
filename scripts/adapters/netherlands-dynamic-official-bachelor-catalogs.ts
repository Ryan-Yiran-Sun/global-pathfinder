import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { assertCatalogReconciliation, canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialJsonPostOrEvidence, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

const clean=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#0?39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim()
const https=(value:string)=>{const url=new URL(value);url.protocol='https:';return canonicalCatalogUrl(url.toString())}
const record=(schoolId:string,schoolName:string,catalogUrl:string,name:string,url:string,degreeType:string,index:number,checkedAt:string,note:string):UndergraduateProgramIdentity=>({
  id:`program-${schoolId}-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:name,degreeType,subjectAreas:catalogSubjectAreas(name),programUrl:https(url),sourceUrl:https(catalogUrl),sourceName:`${schoolName} official Bachelor directory`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note,canonicalProgramKey:https(url),catalogAcademicYear:'2026 live official directory',catalogSourceUrl:https(catalogUrl),attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
})

export const parseUtrechtBachelorDirectory=(html:string)=>[...html.matchAll(/<a href="(\/bachelors\/[^"?#]+)" class="list-item__title"[^>]*>([\s\S]*?)<\/a>/g)].map(match=>({officialName:clean(match[2]),programUrl:https(`https://www.uu.nl${match[1]}`)}))

type VuSearchRow={Title:string;Url:string;Details?:string[];ItemType?:string[];SubTitle?:string|null}
export const reconcileVuRows=(rows:VuSearchRow[])=>{
  const exclusions:CatalogExclusion[]=[]
  const accepted:VuSearchRow[]=[]
  for(const row of rows){
    const url=https(`https://vu.nl${row.Url}`)
    if(/\/track\//.test(row.Url))exclusions.push({officialName:row.Title,url,reason:'Official directory result is a named track within a parent Bachelor award, not a separate award identity.'})
    else accepted.push({...row,Url:url})
  }
  return {accepted,exclusions}
}

export const buildUtrecht=(html:string,checkedAt=currentHongKongDate()):CatalogReconciliation=>{
  const schoolId='catalog-netherlands-3',schoolName='Utrecht University',catalogUrl='https://www.uu.nl/bachelors/bacheloropleidingen'
  const rows=[...new Map(parseUtrechtBachelorDirectory(html).map(row=>[row.programUrl,row])).values()]
  if(rows.length!==59)throw new Error(`${schoolId}: expected official denominator 59, received ${rows.length}.`)
  const records=rows.map((row,index)=>record(schoolId,schoolName,catalogUrl,row.officialName,row.programUrl,'Bachelor',index,checkedAt,'Exact award page retained from Utrecht University’s complete Dutch-language Bachelor directory; the English directory is a language-filtered subset and is not used as the institution-wide denominator.'))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uu.nl'],catalogAcademicYear:'2026 live official directory',platform:'Utrecht University Drupal Bachelor overview rendered in official HTML',sourceUrls:[catalogUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Parsed every list-item title and exact /bachelors/ award URL from Utrecht University’s complete Dutch-language Bachelor directory. The official page contained 59 unique award rows; navigation and English-language subset links were outside the denominator.',note:`59 official Bachelor rows = 59 verified + 0 excluded + 0 unresolved.`}
  assertCatalogReconciliation(result);return result
}

export const buildVu=(json:string,checkedAt=currentHongKongDate()):CatalogReconciliation=>{
  const schoolId='catalog-netherlands-8',schoolName='Vrije Universiteit Amsterdam',catalogUrl='https://vu.nl/en/education/bachelor/programmes'
  const payload=JSON.parse(json) as {'@odata.count':number;value:VuSearchRow[]}
  if(payload['@odata.count']!==29||payload.value.length!==29)throw new Error(`${schoolId}: expected official widget denominator 29, received ${payload['@odata.count']}/${payload.value.length}.`)
  const {accepted,exclusions}=reconcileVuRows(payload.value)
  const records=accepted.map((row,index)=>record(schoolId,schoolName,catalogUrl,clean(row.Title),row.Url,'Bachelor',index,checkedAt,'Exact Bachelor award page retained from the official VU programme-search result. Named /track/ results are reconciled separately and are not promoted to independent award identities.'))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['vu.nl'],catalogAcademicYear:'2026 live official directory',platform:'VU official widget-search backed by the university /api/search endpoint',sourceUrls:[catalogUrl,'https://vu.nl/api/search'],checkedAt,discoveredCount:payload.value.length,records,exclusions,unresolved:[],methodology:'Reproduced the fixed filters declared by VU’s official Bachelor widget (Language EN; ItemType Study and Bachelor) against the university’s own public search endpoint. Reconciled all 29 returned rows, retaining exact award pages and excluding only /track/ child routes from independent award identity.',note:`29 official widget rows = ${records.length} verified + ${exclusions.length} named-track exclusions + 0 unresolved.`}
  assertCatalogReconciliation(result);return result
}

const vuBody={search:'',count:true,skip:0,top:50,filter:"Language eq 'EN' and ItemType/any(c: c eq 'Study') and ItemType/any(c: c eq 'Bachelor')",orderby:'Title asc'}
const main=async()=>{
  const requested=new Set(process.argv.filter(item=>item.startsWith('--school=')).map(item=>item.slice('--school='.length)))
  const refresh=process.argv.includes('--refresh')
  if(!requested.size||requested.has('catalog-netherlands-3')){
    const html=await readOfficialOrEvidence('https://www.uu.nl/bachelors/bacheloropleidingen',resolve('docs/evidence/netherlands/utrecht-bacheloropleidingen.html'),refresh,{minLength:20_000})
    const result=buildUtrecht(html);await writeJsonAtomic(resolve('docs/staging/netherlands-catalog-batch',`${result.schoolId}.catalog-reconciliation.json`),result);await writeCatalogAudit(resolve('docs',`${result.schoolId}-undergraduate-catalog-audit.json`),result);process.stdout.write(`${result.schoolName}: ${result.records.length} verified, ${result.exclusions.length} excluded, 0 unresolved.\n`)
  }
  if(!requested.size||requested.has('catalog-netherlands-8')){
    const json=await readOfficialJsonPostOrEvidence('https://vu.nl/api/search',resolve('docs/evidence/netherlands/vu-bachelor-search.json'),vuBody,refresh,{headers:{index:'vuweb','api-version':'2020-06-30'},minLength:1_000})
    const result=buildVu(json);await writeJsonAtomic(resolve('docs/staging/netherlands-catalog-batch',`${result.schoolId}.catalog-reconciliation.json`),result);await writeCatalogAudit(resolve('docs',`${result.schoolId}-undergraduate-catalog-audit.json`),result);process.stdout.write(`${result.schoolName}: ${result.records.length} verified, ${result.exclusions.length} excluded, 0 unresolved.\n`)
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main()
