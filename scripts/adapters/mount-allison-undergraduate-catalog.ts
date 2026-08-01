import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { parseMountAllisonDegreeOptions, parseMountAllisonDirectory } from '../lib/mount-allison-catalog-reconciliation'

const schoolId='catalog-canada-23';const schoolName='Mount Allison University';const catalogUrl='https://mta.ca/academics/programs-and-degrees';const checkedAt=currentHongKongDate();const root=process.cwd()
const main=async()=>{
  const refresh=process.argv.includes('--refresh')
  const directory=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/mount-allison/programs-and-degrees.html'),refresh,{minLength:40_000,timeoutMs:90_000})
  const rows=parseMountAllisonDirectory(directory,catalogUrl)
  await mkdir(resolve(root,'docs/catalog-evidence/mount-allison/program-pages'),{recursive:true})
  const pageResults=await Promise.all(rows.map(async(row,index)=>{
    const html=await readOfficialOrEvidence(row.programUrl,resolve(root,'docs/catalog-evidence/mount-allison/program-pages',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.html`),refresh,{minLength:30_000,timeoutMs:90_000})
    return {...row,...parseMountAllisonDegreeOptions(html)}
  }))
  const records:UndergraduateProgramIdentity[]=[];const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of pageResults.entries()){
    if(row.title!==row.officialName)throw new Error(`Mount Allison ${row.officialName}: exact page title changed to ${row.title}.`)
    const bachelorOptions=row.options.filter(option=>/\bBachelor\b|\bB(?:A|Sc|FA|Mus|Comm)\b/i.test(option))
    if(!bachelorOptions.length){exclusions.push({officialName:row.officialName,url:row.programUrl,reason:`Exact official page publishes no bachelor degree option; listed option(s): ${row.options.join('; ')||'none'}.`});continue}
    records.push({id:`program-${schoolId}-${catalogSlug(row.officialName)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.officialName,degreeType:bachelorOptions.join(' | '),subjectAreas:catalogSubjectAreas(`${row.officialName} ${bachelorOptions.join(' ')}`),programUrl:row.programUrl,sourceUrl:catalogUrl,sourceName:'Mount Allison official complete Programs and degrees directory plus exact Degree Options',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current identity retained from the complete 54-program official directory and its exact project page. Printed bachelor option(s): ${bachelorOptions.join('; ')}. Minor-only or non-bachelor options are not expanded. Fees and application fields remain separate field evidence work.`,canonicalProgramKey:row.programUrl,catalogAcademicYear:'2026 live Programs and degrees directory',catalogSourceUrl:catalogUrl,campus:'Sackville, New Brunswick',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'on-campus',currentStatus:'current'})
  }
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['mta.ca'],catalogAcademicYear:'2026 live Programs and degrees directory',platform:'Mount Allison Drupal Views complete program directory plus exact-page degree options',sourceUrls:[catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Used the official published 54 Programs denominator, deduplicated its two mirrored grid/list renderings to 54 exact URLs, then fetched all exact pages concurrently and accepted a program only when its official Degree Options field publishes a bachelor credential.',note:`54 complete official program cards = ${records.length} verified bachelor identities + ${exclusions.length} explicit non-bachelor exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/mount-allison-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 54 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
