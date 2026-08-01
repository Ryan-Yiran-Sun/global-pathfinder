import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogReconciliation } from '../lib/catalog-reconciliation'
import type { UndergraduateProgramIdentity } from '../../src/types'

type Evidence={sourceUrl:string;checkedAt:string;renderedCount:number;records:Array<{name:string;href:string}>}
const schoolId='catalog-united-kingdom-29'
const schoolName='University of Dundee'
const catalogUrl='https://www.dundee.ac.uk/undergraduate/courses'
const evidence=JSON.parse(await readFile(resolve(process.cwd(),'docs/catalog-evidence/united-kingdom/dundee/undergraduate-courses.browser.json'),'utf8')) as Evidence
const postgraduateOnly=/\b(?:MSc|PGDE)\b|RIBA Part 2/i
const nonAward=/\bCertHE\b/i
const degreePattern=/\b(BAcc|BA|BArch|BDes|BDS|BEng|BFin|BIFin|BMSc|BSc|LLB|MA|MArch|MBChB|MEng|MMath|MSci)\b(?:\s*\(Hons\))?/

const exclusions=evidence.records.filter(row=>postgraduateOnly.test(row.name)||nonAward.test(row.name)).map(row=>({
  officialName:row.name,
  url:row.href,
  reason:nonAward.test(row.name)?'Foundation certificate rather than a bachelor or integrated first degree.':'Postgraduate-only route listed in the broad undergraduate directory.',
}))
const accepted=evidence.records.filter(row=>!postgraduateOnly.test(row.name)&&!nonAward.test(row.name))
const records:UndergraduateProgramIdentity[]=accepted.map((row,index)=>{
  const degree=row.name.match(degreePattern)?.[0]
  if(!degree)throw new Error(`${schoolId}: unresolved degree label for ${row.name}`)
  return {
    id:`program-${schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,
    schoolId,
    officialName:row.name,
    degreeType:degree,
    subjectAreas:catalogSubjectAreas(row.name),
    programUrl:row.href,
    sourceUrl:evidence.sourceUrl,
    sourceName:'University of Dundee official Undergraduate courses A-Z directory',
    checkedAt:evidence.checkedAt,
    status:'verified-identity',
    discoveryMethod:'official-course-catalog',
    confidence:0.995,
    note:'Exact current course row from the complete rendered official undergraduate A-Z directory.',
    canonicalProgramKey:row.href,
    catalogAcademicYear:'Current official catalog',
    catalogSourceUrl:catalogUrl,
    campus:'Dundee',
    attendanceMode:'full-time',
    deliveryMode:'on-campus',
    currentStatus:'current',
  }
})
if(evidence.renderedCount!==records.length+exclusions.length)throw new Error(`${schoolId}: browser denominator mismatch.`)
const result:CatalogReconciliation={
  schoolId,schoolName,catalogUrl,expectedDomains:['dundee.ac.uk'],catalogAcademicYear:'Current official catalog',
  platform:'University of Dundee official server-rendered Undergraduate A-Z course directory',
  sourceUrls:[catalogUrl,...evidence.records.map(row=>row.href)],checkedAt:evidence.checkedAt,
  discoveredCount:evidence.renderedCount,records,exclusions,unresolved:[],
  methodology:'Read every unique exact course link in the complete rendered official Undergraduate courses A-Z directory; retained bachelor, Scottish undergraduate MA and integrated first-degree awards and explicitly excluded postgraduate-only and certificate routes.',
  note:`${evidence.renderedCount} official directory rows = ${records.length} undergraduate or integrated first-degree identities + ${exclusions.length} explicit exclusions + 0 unresolved.`,
}
await importCatalogReconciliation(result)
process.stdout.write(`${schoolId}: ${result.discoveredCount} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
