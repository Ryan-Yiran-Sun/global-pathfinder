import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type TmuItem={page:string;title:string;metaDescription?:string;modified?:string;tags?:Array<{tagId:string;tagTitle:string}>}
type TmuResponse={hitsPerPage:number;totalMatches:number;originalOffset:number;data:TmuItem[]}
const schoolId='catalog-canada-11'
const schoolName='Toronto Metropolitan University'
const catalogUrl='https://www.torontomu.ca/programs/undergraduate/'
const dataUrl='https://www.torontomu.ca/content/ryerson/programs/undergraduate/jcr:content/content/respagestack_copy.data.1.json'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/next-batch/tmu-undergraduate-directory.json')
const decode=(value:string)=>value.replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/\s+/g,' ').trim()

export const classifyTmuDirectory=(payload:TmuResponse)=>{
  if(payload.totalMatches!==payload.data.length)throw new Error(`TMU: totalMatches ${payload.totalMatches} does not equal returned ${payload.data.length}.`)
  const degree=(row:TmuItem)=>row.tags?.find(tag=>tag.tagId.startsWith('TMU:Undergraduate/Degrees/'))?.tagTitle||''
  const verified=payload.data.filter(row=>/^Bachelor\b/i.test(degree(row)))
  const excluded=payload.data.filter(row=>!verified.includes(row))
  return {verified,excluded,degree}
}

const main=async()=>{
  const raw=await readOfficialJsonOrEvidence(dataUrl,evidencePath,process.argv.includes('--refresh'),{minLength:30_000,timeoutMs:90_000})
  const payload=JSON.parse(raw) as TmuResponse
  const {verified,excluded,degree}=classifyTmuDirectory(payload)
  if(payload.totalMatches!==70||verified.length<60)throw new Error(`TMU: expected 70 official directory rows and at least 60 bachelor programs, found ${payload.totalMatches}/${verified.length}.`)
  if(new Set(payload.data.map(row=>row.page)).size!==payload.data.length)throw new Error('TMU: duplicate official program paths in directory denominator.')
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=verified.map((row,index)=>{
    const officialName=decode(row.title)
    const programUrl=new URL(`${row.page.replace(/^\/content\/ryerson/,'')}/`,'https://www.torontomu.ca').toString()
    const tags=(row.tags||[]).map(tag=>tag.tagTitle.trim())
    const delivery=tags.includes('Full Time')?'full-time':tags.includes('Part Time')?'part-time':'unknown'
    return {id:`program-${schoolId}-${catalogSlug(officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName,degreeType:degree(row),subjectAreas:[...new Set([...catalogSubjectAreas(officialName),...tags.filter(tag=>!/Bachelor|Full Time|Part Time|Grades-/i.test(tag))])],programUrl,sourceUrl:dataUrl,sourceName:`${schoolName} official undergraduate directory JSON`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact bachelor program from all ${payload.totalMatches} rows returned by the official undergraduate directory component. ${row.metaDescription?`Official summary: ${decode(row.metaDescription)}`:''} Published tags: ${tags.join(', ')}. Fees and detailed application fields require separate official evidence.`,canonicalProgramKey:programUrl,catalogAcademicYear:'2026 live undergraduate directory',catalogSourceUrl:catalogUrl,campus:'Toronto',teachingLanguage:['English'],attendanceMode:delivery,deliveryMode:'on-campus',currentStatus:'current'}
  })
  const exclusions:CatalogExclusion[]=excluded.map(row=>({officialName:decode(row.title),url:new URL(`${row.page.replace(/^\/content\/ryerson/,'')}/`,'https://www.torontomu.ca').toString(),reason:'Official undergraduate directory row does not carry a Bachelor degree tag; it is a certificate or other non-bachelor route.'}))
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['torontomu.ca'],catalogAcademicYear:'2026 live undergraduate directory',platform:'AEM responsive page stack official JSON',sourceUrls:[catalogUrl,dataUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:payload.totalMatches,records,exclusions,unresolved:[],methodology:'Used the same public AEM JSON endpoint called by the official undergraduate directory component. Asserted the published totalMatches denominator, unique program paths, and retained only rows with an explicit structured Bachelor degree tag; all remaining rows carry an explicit non-bachelor exclusion.',note:`${payload.totalMatches} official directory rows = ${records.length} bachelor identities + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/tmu-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${payload.totalMatches} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

if(process.argv[1]?.endsWith('tmu-undergraduate-catalog.ts'))await main()
