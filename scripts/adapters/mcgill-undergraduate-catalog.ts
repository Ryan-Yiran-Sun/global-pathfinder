import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const root=process.cwd(),schoolId='mcgill',schoolName='McGill University',catalogUrl='https://coursecatalogue.mcgill.ca/en/undergraduate/'
const evidencePath=resolve(root,'docs/catalog-evidence/mcgill/undergraduate-course-catalogue.rendered.official.txt')
const clean=(value:string)=>value.replace(/[\u200b\u200c]/g,'').replace(/\s+/g,' ').trim()
const isExactCredential=(name:string,url:string)=>{
  const segments=new URL(url).pathname.split('/').filter(Boolean)
  if(segments.length<6)return false
  return /\((?:B\.?[A-Z]|D\.M\.D|M\.D|LL|BCL|L\.Mus|Dip\.|Cert)/i.test(name)||/Major|Honours|Specialization|Concentration|Minor|Certificate|Diploma|Foundation Program/i.test(name)||/Doctor of Medicine|Medicine Preparatory Program/.test(name)
}
const exclusionReason=(name:string)=>{
  if(/Minor|Supplementary/i.test(name))return 'Official catalogue identity is a minor or supplementary concentration embedded within a primary degree, not a standalone school-leaver degree pathway.'
  if(/Certificate|\bCert\.|Diploma|\bDip\./i.test(name))return 'Official catalogue identity is a certificate or diploma rather than a bachelor/first-degree programme or primary major pathway.'
  if(/Medicine Preparatory Program/i.test(name))return 'Official preparatory route feeds the medical degree and is not itself a separately awarded undergraduate degree identity.'
  return ''
}
const credential=(name:string)=>/B\.Eng|Bachelor of Engineering/i.test(name)?'Bachelor of Engineering':/B\.Sc|Bachelor of Science/i.test(name)?'Bachelor of Science':/B\.A|Bachelor of Arts/i.test(name)?'Bachelor of Arts':/B\.Com|Bachelor of Commerce/i.test(name)?'Bachelor of Commerce':/B\.Ed|Bachelor of Education/i.test(name)?'Bachelor of Education':/BCL|LL\.B|J\.D|Law/i.test(name)?'Bachelor of Civil Law / Juris Doctor':/M\.D|Doctor of Medicine/i.test(name)?'Doctor of Medicine and Master of Surgery':/D\.M\.D|Dental/i.test(name)?'Doctor of Dental Medicine':/L\.Mus/i.test(name)?'Licentiate in Music':/Major|Honours|Specialization|Concentration/i.test(name)?'Undergraduate major, honours, specialization, or concentration':'Undergraduate degree pathway'

const main=async()=>{
  const text=await readFile(evidencePath,'utf8')
  if(!text.includes('Undergraduate and Professional Studies')||!text.includes('Search Programs'))throw new Error('McGill: official catalogue scope markers changed.')
  const parsed=[...text.matchAll(/^\s*\*\s+\[([^\]]+)\]\((https:\/\/coursecatalogue\.mcgill\.ca\/en\/undergraduate\/[^)#?]+\/?)[^)]*\)/gm)].map(match=>({name:clean(match[1]),url:match[2]}))
  const unique=[...new Map(parsed.map(row=>[row.url,row])).values()]
  if(parsed.length!==2162||unique.length!==1074)throw new Error(`McGill: expected renderer navigation denominator 2162 links / 1074 exact unique URLs; found ${parsed.length}/${unique.length}.`)
  const rows=unique.filter(row=>isExactCredential(row.name,row.url))
  if(rows.length!==595)throw new Error(`McGill: expected 595 exact credential/program leaves; found ${rows.length}.`)
  const checkedAt=currentHongKongDate(),records:UndergraduateProgramIdentity[]=[],exclusions:CatalogExclusion[]=[]
  rows.forEach((row,index)=>{const reason=exclusionReason(row.name);if(reason){exclusions.push({officialName:row.name,url:row.url,reason});return}records.push({id:`program-mcgill-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:credential(row.name),subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:catalogUrl,sourceName:'McGill official Course Catalogue — Undergraduate and Professional Studies',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,note:'Exact current programme/primary pathway identity retained from McGill\'s complete official Undergraduate and Professional Studies catalogue navigation. Major concentrations, honours, joint-honours components and specializations are retained because McGill publishes them as named curricular pathways with exact catalogue pages. Minors, certificates, diplomas and the non-award Medicine preparatory route are explicitly excluded. Fees and admissions fields require separate official evidence.',canonicalProgramKey:row.url,catalogAcademicYear:`Live Course Catalogue checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'Downtown or Macdonald Campus; see exact catalogue page',teachingLanguage:['English'],attendanceMode:'unknown',deliveryMode:'unknown',currentStatus:'current'})})
  if(records.length!==386||exclusions.length!==209)throw new Error(`McGill: expected 386 retained + 209 excluded; found ${records.length}+${exclusions.length}.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['coursecatalogue.mcgill.ca'],catalogAcademicYear:`Live Course Catalogue checked ${checkedAt}`,platform:'McGill complete CourseLeaf Undergraduate and Professional Studies navigation',sourceUrls:[catalogUrl,...rows.map(row=>row.url)],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:'Parsed the complete official catalogue navigation rendered by McGill Course Catalogue, asserted its 2,162 responsive links and 1,074 unique undergraduate URLs, then selected all 595 exact programme/credential leaves using their published credential/pathway labels and path depth. Retained degree, major, honours, joint-honours, specialization and concentration identities; explicitly classified minors, certificates, diplomas and the Medicine preparatory route.',note:'595 official exact programme/credential leaves = 386 verified degree/primary-pathway identities + 209 explicit exclusions + 0 unresolved.'}
  await writeCatalogAudit(resolve(root,'docs/mcgill-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write('McGill: 595 = 386 verified + 209 excluded + 0 unresolved.\n')
}
await main()
