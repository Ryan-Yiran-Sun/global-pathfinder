import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type DirectoryRow={directoryName:string;programUrl:string;slug:string}
type ProgramDetail={officialName:string;degree:string;programOption:string;campus:string;duration:string}

const schoolId='catalog-canada-8'
const schoolName='Concordia University'
const catalogUrl='https://www.concordia.ca/admissions/undergraduate/programs.html'
const evidenceRoot=resolve(process.cwd(),'docs/catalog-evidence/canada/concordia')
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&apos;|&#0*39;/gi,"'").replace(/&quot;/gi,'"').replace(/&ndash;/gi,'–').replace(/&nbsp;/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const atomicWrite=async(path:string,value:string)=>{await mkdir(dirname(path),{recursive:true});const temporary=`${path}.${process.pid}.${Date.now()}.tmp`;await writeFile(temporary,value,'utf8');await rename(temporary,path)}

export const parseConcordiaDirectory=(html:string):DirectoryRow[]=>{
  const rows:DirectoryRow[]=[]
  const pattern=/<a class="btn btn-burgundy-arrow view-program-details" href="([^"]+)" title="([^"]+)">/gi
  for(const match of html.matchAll(pattern)){
    const programUrl=new URL(match[1],catalogUrl).toString()
    rows.push({directoryName:decode(match[2]),programUrl,slug:new URL(programUrl).pathname.split('/').pop()!.replace(/\.html$/,'')})
  }
  const unique=[...new Map(rows.map(row=>[row.programUrl,row])).values()]
  if(unique.length!==164)throw new Error(`Concordia: official undergraduate directory changed (${unique.length}; expected 164 cards).`)
  return unique
}

const labelledValue=(html:string,label:string)=>{
  const escaped=label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  return decode(html.match(new RegExp(`<div class="heading-offset-box">${escaped}<\\/div>\\s*<div class="text-offset-box">([\\s\\S]*?)<\\/div>`,'i'))?.[1]||html.match(new RegExp(`<div class="heading-program-info">${escaped}<\\/div><div class="text-program-info">([\\s\\S]*?)<\\/div>`,'i'))?.[1]||'')
}

export const parseConcordiaDetail=(html:string):ProgramDetail=>{
  const officialName=decode(html.match(/<h1[^>]*class="hero-title[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  if(!officialName)throw new Error('Concordia: exact page has no official h1 identity.')
  return {officialName,degree:labelledValue(html,'Degree'),programOption:labelledValue(html,'Program options')||labelledValue(html,'Program option'),campus:labelledValue(html,'Primary campus'),duration:labelledValue(html,'Duration')}
}

const isBachelor=(detail:ProgramDetail)=>/\bBachelor\b|\bB(?:A|Sc|FA|Ed|Eng|Comm|CompSc)\b/i.test(detail.degree)
const exclusionReason=(detail:ProgramDetail)=>{
  const context=`${detail.officialName} ${detail.degree} ${detail.programOption}`
  if(/Microprogram/i.test(context))return 'Official undergraduate directory card is a microprogram, not a bachelor identity.'
  if(/\bCert(?:ificate)?\b/i.test(context))return 'Official undergraduate directory card is a certificate, not a bachelor identity.'
  if(/\bMinor\b/i.test(context))return 'Official undergraduate directory card is a minor available within a degree, not a distinct bachelor identity.'
  return 'Exact official page does not publish a bachelor degree award.'
}

export const buildConcordiaCatalog=(rows:DirectoryRow[],details:Map<string,ProgramDetail>,checkedAt=currentHongKongDate()):CatalogReconciliation=>{
  if(rows.length!==164||details.size!==164)throw new Error(`Concordia: exact-page closure failed (${details.size}/164).`)
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{
    const detail=details.get(row.programUrl)
    if(!detail)throw new Error(`Concordia: missing exact page ${row.programUrl}`)
    if(!isBachelor(detail)){exclusions.push({officialName:detail.officialName,url:row.programUrl,reason:exclusionReason(detail)});return}
    records.push({id:`program-${schoolId}-${catalogSlug(detail.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:detail.officialName,degreeType:detail.degree,subjectAreas:catalogSubjectAreas(detail.officialName),programUrl:row.programUrl,sourceUrl:row.programUrl,sourceName:'Concordia University exact official undergraduate program page',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,note:`Exact official page confirms degree: ${detail.degree}. Program option: ${detail.programOption||'not separately published'}. Duration: ${detail.duration||'not separately published'}.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:detail.campus||'Montréal, Quebec',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  })
  return {schoolId,schoolName,catalogUrl,expectedDomains:['concordia.ca'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'Concordia Adobe Experience Manager complete undergraduate program directory',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Enumerated every unique card in Concordia’s official undergraduate program directory. Required every card’s exact official page to publish a Degree field containing a bachelor award. Certificates, microprograms, minors and other cards without a bachelor Degree field are explicit exclusions.',note:`164 official cards = ${records.length} exact-page-verified bachelor identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
}

const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const directory=await readOfficialOrEvidence(catalogUrl,resolve(evidenceRoot,'undergraduate-directory.official.html'),refresh,{minLength:500_000})
  const rows=parseConcordiaDirectory(directory),details=new Map<string,ProgramDetail>(),cursor={value:0}
  await Promise.all(Array.from({length:8},async()=>{while(cursor.value<rows.length){const row=rows[cursor.value++];const html=await readOfficialOrEvidence(row.programUrl,resolve(evidenceRoot,'programs',`${row.slug}.official.html`),refresh,{minLength:50_000});details.set(row.programUrl,parseConcordiaDetail(html))}}))
  const catalog=buildConcordiaCatalog(rows,details)
  const stagePath=resolve(process.cwd(),`docs/import-staging/canada/catalogs/${schoolId}.json`)
  await atomicWrite(stagePath,`${JSON.stringify(catalog,null,2)}\n`)
  await writeCatalogAudit(resolve(process.cwd(),`docs/import-staging/canada/catalogs/${schoolId}.audit.json`),catalog)
  process.stdout.write(`${schoolName}: ${catalog.discoveredCount} = ${catalog.records.length} verified + ${catalog.exclusions.length} excluded + 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('concordia-official-undergraduate-catalog.ts'))await main()
