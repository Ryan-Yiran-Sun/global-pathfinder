import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  importCatalogReconciliation,
  normalizeCatalogText,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type DirectoryRow={href:string;rawText:string;schoolCode:string;title:string;titleZh:string}
type EvidenceSnapshot={
  schoolId:string
  schoolName:string
  catalogUrl:string
  catalogAcademicYear:string
  checkedAt:string
  accessMethod:string
  methodology:string
  discoveredCount:number
  pages:Array<{page:number;rows:DirectoryRow[]}>
}

const schoolId='cityu-hk'
const schoolName='City University of Hong Kong'
const catalogUrl='https://www.cityu.edu.hk/admo/programmes'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/hong-kong/cityu/2026-undergraduate-programmes.raw.json')
const auditPath=resolve(process.cwd(),'docs/cityu-undergraduate-catalog-audit.json')

const isExactAward=(title:string)=>/^(?:BA|BAS|BBA|BEng|BSc|BSocSc|Bachelor)\b/i.test(title)
const isAdvancedEntry=(schoolCode:string)=>/\b\d+A$/.test(schoolCode)
const exactAwardName=(title:string)=>title
  .replace(/\s*\(Double Degree;\s*Features:.*$/i,' (Double Degree)')
  .replace(/\s*(?:\(|\[)(?:Features|Streams):.*$/i,'')
  .trim()

const degreeType=(name:string)=>{
  if(/Double Degree/i.test(name)||/\band\s+(?:BA|BAS|BBA|BEng|BSc|BSocSc|Bachelor)\b/i.test(name))return 'Double bachelor degrees'
  const prefix=name.match(/^(BA|BAS|BBA|BEng|BSc|BSocSc)\b/i)?.[1]
  return prefix||(/^Bachelor of Laws\b/i.test(name)?'Bachelor of Laws':/^Bachelor of Veterinary Medicine\b/i.test(name)?'Bachelor of Veterinary Medicine':'Bachelor degree')
}

const main=async()=>{
  const evidence=JSON.parse(await readFile(evidencePath,'utf8')) as EvidenceSnapshot
  const school=allSchools.find(record=>record.id===schoolId)
  if(!school||school.name!==schoolName)throw new Error('CityUHK school identity mismatch.')
  if(evidence.schoolId!==schoolId||evidence.schoolName!==schoolName||evidence.catalogUrl!==catalogUrl)throw new Error('CityUHK evidence identity mismatch.')
  if(evidence.pages.length!==11)throw new Error(`CityUHK official directory must contain 11 enumerated pages; found ${evidence.pages.length}.`)
  const rows=evidence.pages.flatMap(page=>page.rows).map(row=>({...row,href:canonicalCatalogUrl(row.href)}))
  if(rows.length!==104||rows.length!==evidence.discoveredCount)throw new Error(`CityUHK official denominator mismatch: ${rows.length}/${evidence.discoveredCount}; expected 104.`)
  if(new Set(rows.map(row=>row.href)).size!==104)throw new Error('CityUHK directory evidence contains duplicate card URLs.')

  const directAwards=rows.filter(row=>!isAdvancedEntry(row.schoolCode)&&isExactAward(row.title))
  const directAwardNames=new Set(directAwards.map(row=>normalizeCatalogText(exactAwardName(row.title))))
  const uniqueAdvancedAwards=rows.filter(row=>isAdvancedEntry(row.schoolCode)&&!directAwardNames.has(normalizeCatalogText(exactAwardName(row.title))))
  const acceptedRows=[...directAwards,...uniqueAdvancedAwards]
  const acceptedUrls=new Set(acceptedRows.map(row=>row.href))
  const records=acceptedRows.map((row,index):UndergraduateProgramIdentity=>{
    const name=exactAwardName(row.title)
    return {
      id:`program-cityu-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName:name,
      degreeType:degreeType(name),
      subjectAreas:catalogSubjectAreas(name),
      programUrl:row.href,
      sourceUrl:catalogUrl,
      sourceName:'CityUHK official 2026/27 undergraduate programme directory',
      checkedAt:evidence.checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.99,
      note:`Exact bachelor award listed by the official directory under ${row.schoolCode}. ${isAdvancedEntry(row.schoolCode)?'This award is currently exposed through an advanced-entry programme page.':'The page exposes Year 1 and/or international admission routes; exact applicant eligibility remains field-level evidence.'}`,
      canonicalProgramKey:normalizeCatalogText(name),
      catalogAcademicYear:'2026/27',
      catalogSourceUrl:catalogUrl,
      campus:'CityUHK, Kowloon Tong; confirm any programme-specific teaching location on the exact page',
      teachingLanguage:['English'],
      attendanceMode:'full-time',
      deliveryMode:'on-campus',
      currentStatus:'current',
    }
  })
  const exclusions=rows.filter(row=>!acceptedUrls.has(row.href)).map(row=>{
    const name=exactAwardName(row.title)
    const duplicatedAward=isAdvancedEntry(row.schoolCode)&&directAwardNames.has(normalizeCatalogText(name))
    return {
      officialName:row.title,
      url:row.href,
      reason:duplicatedAward
        ?`Duplicate admission-route page for ${name}; the same formal award is retained once using its current Year 1/JUPAS directory page.`
        :'Official broad-entry, school-based enrichment or free-choice route that leads to listed bachelor majors; it is not itself a separate bachelor award.',
    }
  })
  if(records.length!==57||exclusions.length!==47)throw new Error(`CityUHK classification drift: expected 57 awards + 47 route exclusions; found ${records.length} + ${exclusions.length}.`)
  const result:CatalogReconciliation={
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains:['cityu.edu.hk'],
    catalogAcademicYear:'2026/27',
    platform:'CityUHK official paginated undergraduate programme directory',
    sourceUrls:[catalogUrl],
    checkedAt:evidence.checkedAt,
    discoveredCount:rows.length,
    records,
    exclusions,
    unresolved:[],
    methodology:'Enumerated all 11 official programme-directory pages. Each of 104 admission cards was classified as an exact formal bachelor award, a duplicate applicant/advanced-entry page for an already retained award, or a broad-entry/enrichment route. Formal awards are retained once; double degrees remain distinct; all non-award routes carry explicit exclusions.',
    note:`All 104 official directory cards are reconciled to ${records.length} distinct bachelor awards and ${exclusions.length} explicit route exclusions. No directory card remains unresolved. Evidence access: ${evidence.accessMethod}`,
  }
  await writeCatalogAudit(auditPath,result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`CityUHK catalog complete: ${records.length} exact bachelor awards; ${exclusions.length} explicit route exclusions; 0 unresolved.\n`)
}

await main()
