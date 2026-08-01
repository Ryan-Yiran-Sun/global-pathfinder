import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { allSchools } from '../../src/data/schools'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-canada-5', schoolName='York University', catalogUrl='https://futurestudents.yorku.ca/program-search'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/york/program-search.html'), auditPath=resolve(process.cwd(),'docs/york-undergraduate-catalog-audit.json'), expectedTotal=188
const clean=(value:string)=>value.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#0?39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim()

const main=async()=>{
  const html=await readOfficialOrEvidence(catalogUrl,evidencePath,process.argv.includes('--refresh'),{minLength:250_000,timeoutMs:90_000})
  const matches=[...html.matchAll(/<div class="program ([^"]*)"[^>]*>[\s\S]*?<p class="program__type">([\s\S]*?)<\/p>[\s\S]*?<h3><a href="([^"]+)">([\s\S]*?)<\/a><\/h3>[\s\S]*?<p class="program__degree">([\s\S]*?)<\/p>/g)]
  if(matches.length!==expectedTotal)throw new Error(`${schoolName}: official directory yielded ${matches.length} rows; expected ${expectedTotal}.`)
  const checkedAt=currentHongKongDate(), school=allSchools.find(row=>row.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error(`${schoolName}: application school identity mismatch.`)
  const records:UndergraduateProgramIdentity[]=[], exclusions:CatalogExclusion[]=[], seen=new Set<string>()
  for(const [index,match] of matches.entries()){
    const type=clean(match[2]), path=match[3], officialName=clean(match[4]), degreeText=clean(match[5]), programUrl=canonicalCatalogUrl(new URL(path,catalogUrl).toString()), key=`${programUrl}::${officialName}`
    if(seen.has(key))throw new Error(`${schoolName}: duplicate official row ${key}.`); seen.add(key)
    if(type==='Undergraduate Certificate'){exclusions.push({officialName,url:programUrl,reason:'Official undergraduate certificate; not a bachelor degree identity.'});continue}
    if(type!=='Undergraduate Program'||!officialName||path==='/'){exclusions.push({officialName:officialName||'Empty directory navigation row',url:programUrl,reason:'Official directory row is not a named undergraduate bachelor program.'});continue}
    const degreeType=degreeText.match(/^(BA|BSc|BBA|BCom|BEd|BEng|BFA|BHRM|BPA|BSW|BDEM|BES|BHS|BASc|iBA|iBSc)\b/i)?.[1]||'Undergraduate bachelor degree'
    records.push({id:`program-${schoolId}-${catalogSlug(officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName,degreeType,subjectAreas:catalogSubjectAreas(`${officialName} ${degreeText}`),programUrl,sourceUrl:catalogUrl,sourceName:'York University official undergraduate program search',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current undergraduate program identity retained from York's institution-wide official directory. Published degree/faculty text: ${degreeText||'not displayed'}. Fees and application fields require separate exact-page evidence.`,canonicalProgramKey:programUrl,catalogAcademicYear:`Live official directory checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:match[1].includes('campus-glendon')?'Glendon campus':match[1].includes('campus-keele')?'Keele campus':'Confirm on exact program page',teachingLanguage:match[1].includes('lang-french')?['French']:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  }
  if(records.length+exclusions.length!==expectedTotal)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['yorku.ca'],catalogAcademicYear:`Live official directory checked ${checkedAt}`,platform:'York Drupal complete undergraduate program search',sourceUrls:[catalogUrl,...records.map(row=>row.programUrl)],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Read the complete server-rendered official program-search result set, retained every Undergraduate Program row as an exact application identity, explicitly excluded every Undergraduate Certificate and the empty navigation row, and asserted the full published page denominator.',note:`${expectedTotal} official rows = ${records.length} verified undergraduate programs + ${exclusions.length} explicit exclusions + 0 unresolved.`}
  await writeCatalogAudit(auditPath,result); if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
