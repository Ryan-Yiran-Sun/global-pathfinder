import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type CoveoResult={title?:string;clickUri?:string;raw?:{commoncontenttype?:string[];usyd_courses_studylevel?:string[];usyd_courses_fieldofstudy?:string[];usyd_courses_location?:string;usyd_courses_courseduration?:string;usyd_courses_availability?:string[];usyd_courses_studymode?:string[]}}
type CoveoPayload={totalCount?:number;totalCountFiltered?:number;pipeline?:string;indexRegion?:string;results?:CoveoResult[]}

const schoolId='catalog-australia-1'
const schoolName='University of Sydney'
const catalogUrl='https://www.sydney.edu.au/courses/search.html'
const apiUrl='https://universityofsydneyproduction10somjans.org.coveo.com/rest/search/v2'
const evidencePath=resolve(process.cwd(),'docs/catalog-evidence/sydney/undergraduate-courses.coveo.json')
const expectedTotal=148

const main=async()=>{
  const payload=JSON.parse(await readFile(evidencePath,'utf8')) as CoveoPayload
  const rows=payload.results||[]
  if(payload.pipeline!=='Courses Search'||payload.indexRegion!=='ap-southeast-2')throw new Error(`${schoolName}: evidence is not the official Courses Search pipeline in its published index region.`)
  if(payload.totalCount!==expectedTotal||payload.totalCountFiltered!==expectedTotal||rows.length!==expectedTotal)throw new Error(`${schoolName}: expected official undergraduate denominator ${expectedTotal}; received total=${payload.totalCount??'missing'}, filtered=${payload.totalCountFiltered??'missing'}, rows=${rows.length}.`)
  if(rows.some(row=>!row.title||!row.clickUri||!row.raw?.commoncontenttype?.includes('Courses')||!row.raw?.usyd_courses_studylevel?.includes('uc')))throw new Error(`${schoolName}: one or more results falls outside the official Courses + Undergraduate boundary or lacks an exact identity.`)
  const urls=rows.map(row=>canonicalCatalogUrl(row.clickUri!))
  if(new Set(urls).size!==expectedTotal)throw new Error(`${schoolName}: official undergraduate result set contains duplicate exact URLs.`)

  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const officialName=row.title!.replace(/\s+/g,' ').trim()
    const programUrl=canonicalCatalogUrl(row.clickUri!)
    if(/^Diploma\b/i.test(officialName)){
      exclusions.push({officialName,url:programUrl,reason:'Official Undergraduate-filtered result awards a diploma rather than a bachelor degree'})
      continue
    }
    if(!/^Bachelor\b/i.test(officialName))throw new Error(`${schoolName}: unresolved undergraduate award type: ${officialName}`)
    const raw=row.raw!
    const fields=raw.usyd_courses_fieldofstudy||[]
    const subjectAreas=[...new Set([...catalogSubjectAreas(officialName),...fields.flatMap(catalogSubjectAreas)])]
    const duration=raw.usyd_courses_courseduration||'not printed in the search record'
    const location=raw.usyd_courses_location||'confirm on exact course page'
    const modes=raw.usyd_courses_studymode||[]
    records.push({
      id:`program-sydney-${String(index+1).padStart(3,'0')}-${catalogSlug(officialName)}`,
      schoolId,
      officialName,
      degreeType:/\bDoctor\b|\bMaster\b/i.test(officialName)?'Integrated bachelor and postgraduate pathway':/\band Bachelor\b/i.test(officialName)?'Combined bachelor degree':'Bachelor degree',
      subjectAreas:subjectAreas.length?subjectAreas:catalogSubjectAreas(officialName),
      programUrl,
      sourceUrl:catalogUrl,
      sourceName:'University of Sydney official Coveo Courses Search',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.99,
      note:`Exact identity retained from the complete official Courses + Undergraduate result set. The official search record publishes duration ${duration}, location ${location}, field grouping ${fields.join(', ')||'not stated'}, and study mode ${modes.join(', ')||'not stated'}. Separate URLs and explicitly labelled entry-year versions remain separate official catalogue identities. Fees and applicant-specific requirements are intentionally outside this catalogue reconciliation.`,
      canonicalProgramKey:programUrl,
      catalogAcademicYear:`Live official Courses Search checked ${checkedAt}; entry year is retained where printed in the official title`,
      catalogSourceUrl:catalogUrl,
      campus:location,
      teachingLanguage:['English'],
      attendanceMode:(raw.usyd_courses_availability||[]).some(value=>/part-time/i.test(value))?'both':'full-time',
      deliveryMode:modes.some(value=>/online/i.test(value))?(modes.some(value=>/face to face/i.test(value))?'hybrid':'online'):'on-campus',
      currentStatus:'current',
    })
  }
  if(records.length+exclusions.length!==expectedTotal)throw new Error(`${schoolName}: reconciliation invariant failed.`)
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['sydney.edu.au','universityofsydneyproduction10somjans.org.coveo.com'],catalogAcademicYear:`Live official Courses Search checked ${checkedAt}`,platform:'University of Sydney Coveo Atomic complete Courses Search',sourceUrls:[catalogUrl,apiUrl],checkedAt,discoveredCount:expectedTotal,records,exclusions,unresolved:[],methodology:'Reproduced the first-party Coveo Atomic query configured in the University of Sydney course finder, applied its indexed commoncontenttype=Courses and usyd_courses_studylevel=uc constraints, requested the complete result set in one deterministic response, asserted the official 148-result denominator and 148 unique exact URLs, retained every Bachelor-awarding identity, and explicitly excluded each diploma-only award.',note:`${expectedTotal} official Courses + Undergraduate results = ${records.length} verified bachelor or integrated bachelor identities + ${exclusions.length} diploma-only exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(process.cwd(),'docs/sydney-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${expectedTotal} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}

await main()
