import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'
import { parseGermanDirectDirectory, parseGermanDirectProgram, type GermanDirectInstitution } from '../lib/german-direct-undergraduate-catalog'

type Configuration={schoolId:string;schoolName:string;catalogUrl:string;expectedDomains:string[];expectedCount:number;academicYear:string;campus:string}
const configurations:Record<GermanDirectInstitution,Configuration>={
  kit:{schoolId:'catalog-germany-5',schoolName:'Karlsruhe Institute of Technology',catalogUrl:'https://www.sle.kit.edu/vorstudium/studiengaenge.php',expectedDomains:['kit.edu'],expectedCount:40,academicYear:'Live official catalogue checked 2026-07-30',campus:'Karlsruhe'},
  potsdam:{schoolId:'catalog-germany-18',schoolName:'University of Potsdam',catalogUrl:'https://www.uni-potsdam.de/de/studium/studienangebot/bachelor',expectedDomains:['uni-potsdam.de'],expectedCount:92,academicYear:'Live official catalogue checked 2026-07-30',campus:'Potsdam'},
}
const institution=process.argv.find(value=>value.startsWith('--institution='))?.slice(14) as GermanDirectInstitution|undefined
if(!institution||!configurations[institution])throw new Error('Usage: tsx scripts/adapters/german-direct-undergraduate-catalog.ts --institution=kit|potsdam')
const configuration=configurations[institution];const root=process.cwd();const refresh=process.argv.includes('--refresh')
const mapConcurrent=async<T,R>(items:T[],concurrency:number,mapper:(item:T,index:number)=>Promise<R>)=>{const results=Array<R>(items.length);let cursor=0;await Promise.all(Array.from({length:Math.min(concurrency,items.length)},async()=>{while(cursor<items.length){const index=cursor++;results[index]=await mapper(items[index],index)}}));return results}

const main=async()=>{
  const directoryPath=resolve(root,'docs/catalog-evidence/germany',institution,'undergraduate-directory.html')
  const directory=await readOfficialOrEvidence(configuration.catalogUrl,directoryPath,refresh,{minLength:30_000,timeoutMs:90_000})
  const rows=parseGermanDirectDirectory(institution,directory,configuration.catalogUrl)
  if(rows.length!==configuration.expectedCount)throw new Error(`${configuration.schoolName}: expected ${configuration.expectedCount} exact undergraduate directory rows, found ${rows.length}.`)
  const pages=await mapConcurrent(rows,4,async(row,index)=>{
    const evidencePath=resolve(root,'docs/catalog-evidence/germany',institution,'program-pages',`${String(index+1).padStart(3,'0')}-${catalogSlug(row.officialName)}.html`)
    const html=await readOfficialOrEvidence(row.programUrl,evidencePath,refresh,{minLength:25_000,timeoutMs:90_000})
    return {...row,...parseGermanDirectProgram(html)}
  })
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=pages.map((page,index)=>({id:`program-${configuration.schoolId}-${catalogSlug(`${page.officialName}-${page.routeType}`)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,officialName:page.officialName,degreeType:page.degree,subjectAreas:catalogSubjectAreas(page.officialName),programUrl:page.programUrl,sourceUrl:configuration.catalogUrl,sourceName:`${configuration.schoolName} official complete undergraduate directory and exact degree pages`,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact current undergraduate identity. Official page publishes ${page.duration||'a current study structure'}${page.specialAccess?`; special access evidence: ${page.specialAccess}`:''}. Teaching language is retained as programme context only and is not treated as an applicant language threshold. Tuition publication state (${page.tuitionStatement||'not stated on exact page'}) remains evidence, never an inferred numeric institutional average.`,canonicalProgramKey:page.programUrl,catalogAcademicYear:configuration.academicYear,catalogSourceUrl:configuration.catalogUrl,campus:configuration.campus,teachingLanguage:page.teachingLanguage?[page.teachingLanguage]:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}))
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:configuration.catalogUrl,expectedDomains:configuration.expectedDomains,catalogAcademicYear:configuration.academicYear,platform:institution==='kit'?'KIT SLE complete bachelor directory':'University of Potsdam TYPO3 complete bachelor route directory',sourceUrls:[configuration.catalogUrl,...rows.map(row=>row.programUrl)],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:`Enumerated all ${rows.length} unique exact undergraduate links from the official institution-wide bachelor directory, cached every exact page with four controlled workers, and required each accepted page to publish an undergraduate credential.`,note:`${records.length} official directory entries = ${records.length} verified exact undergraduate identities + 0 excluded + 0 unresolved.`}
  const auditPath=resolve(root,'docs/import-staging/germany/catalogs',`${configuration.schoolId}-audit.json`);await mkdir(dirname(auditPath),{recursive:true});await writeCatalogAudit(auditPath,result)
  await writeJsonAtomic(resolve(root,'docs/import-staging/germany/catalogs',`${configuration.schoolId}.json`),result)
  if(process.argv.includes('--import'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName}: ${records.length} verified, 0 excluded, 0 unresolved.\n`)
}
await main()
