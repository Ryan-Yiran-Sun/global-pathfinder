import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const root=process.cwd(),schoolId='catalog-germany-17',schoolName='Leipzig University',refresh=process.argv.includes('--refresh')
const catalogUrl='https://www.uni-leipzig.de/studium/vor-dem-studium/studienangebot'
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&nbsp;|&hellip;/gi,' ').replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
type Row={officialName:string;programUrl:string;undergraduate:boolean;degreeType:string}

export const parseLeipzigDirectory=(html:string):Row[]=>{
  const rows=[...html.matchAll(/<a[^>]+href=["']([^"']*\/studium\/vor-dem-studium\/studienangebot\/studiengang\/course\/show\/[^"']+)["'][^>]*>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>[\s\S]*?<\/a>/gi)].map(match=>{
    const officialName=text(match[2])
    const undergraduate=/(?:B\.\s*(?:A|Sc)\.|Bachelor|Staatsexamen|Diplom\s*\/\s*Kirchliches Examen)/i.test(officialName)&&!/M\.\s*(?:A|Sc)\.|Master/i.test(officialName)
    const degreeType=officialName.match(/(?:B\.\s*(?:A|Sc)\.|Staatsexamen|Diplom\s*\/\s*Kirchliches Examen)$/i)?.[0]||'Credential published in official directory'
    return {officialName,programUrl:canonicalCatalogUrl(new URL(match[1],catalogUrl).href),undergraduate,degreeType}
  })
  return [...new Map(rows.map(row=>[row.programUrl,row])).values()]
}

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/germany/leipzig/official-complete-directory.html'),refresh,{minLength:300_000,timeoutMs:90_000})
  const rows=parseLeipzigDirectory(html),undergraduate=rows.filter(row=>row.undergraduate),excluded=rows.filter(row=>!row.undergraduate)
  if(rows.length!==243||undergraduate.length!==59)throw new Error(`${schoolName}: expected 243 official routes / 59 undergraduate; found ${rows.length} / ${undergraduate.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=undergraduate.map((row,index)=>({id:`program-${schoolId}-${catalogSlug(`${row.officialName}-${new URL(row.programUrl).pathname}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:row.degreeType,subjectAreas:catalogSubjectAreas(row.officialName),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'Leipzig University official complete Courses of Study directory',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:'Exact current undergraduate-entry route from the complete German official directory. Graduate and advanced-study routes remain explicit exclusions. Fees and application requirements require separate evidence.',canonicalProgramKey:row.programUrl,catalogAcademicYear:'Current live directory checked 2026-07-31',catalogSourceUrl:catalogUrl,campus:'Leipzig',attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uni-leipzig.de'],catalogAcademicYear:'Current live directory checked 2026-07-31',platform:'Leipzig University official institution-wide Courses of Study directory',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions:excluded.map(row=>({officialName:row.officialName,url:row.programUrl,reason:'Official directory route is graduate or advanced study, not an undergraduate-entry award.'})),unresolved:[],methodology:'Enumerated every unique exact programme route in the complete German official degree directory, used the directory-published award suffix to identify undergraduate entry, and reconciled all routes before import.',note:`243 official routes = ${records.length} verified exact undergraduate identities + ${excluded.length} explicit non-undergraduate exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/catalog-evidence/germany/leipzig/catalog-audit.json'),result)
  await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 243 = ${records.length} verified + ${excluded.length} excluded + 0 unresolved.\n`)
}

await main()
