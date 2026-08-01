import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, importCatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId='catalog-japan-5',schoolName='Kyushu University',checkedAt='2026-07-31'
const overviewUrl='https://www.kyushu-u.ac.jp/f/66624/R9_gaiyomatome.pdf'
const englishUrl='https://www.kyushu-u.ac.jp/en/admission/faculty/foreign/foreign10/'
const regular=[
  'School of Interdisciplinary Science and Innovation','School of Letters','School of Education','School of Law','Economics — Department of Economy and Business','Economics — Department of Economic Engineering',
  'Science — Department of Physics','Science — Department of Chemistry','Science — Department of Earth and Planetary Sciences','Science — Department of Mathematics','Science — Department of Biology',
  'Medicine — Department of Medicine','Medicine — Department of Biomedical Science','Medicine / Health Sciences — Nursing','Medicine / Health Sciences — Radiological Technology Science','Medicine / Health Sciences — Medical Technology',
  'School of Dentistry','Pharmaceutical Sciences — Department of Medicinal Sciences','Pharmaceutical Sciences — Department of Clinical Pharmacy',
  'Engineering — Department of Electrical Engineering and Computer Science','Engineering — Department of Materials','Engineering — Department of Applied Chemistry','Engineering — Department of Chemical Engineering','Engineering — Department of Integrated Engineering, Materials Course','Engineering — Department of Integrated Engineering, Mechanical and Electrical Course','Engineering — Department of Mechanical Engineering','Engineering — Department of Aeronautics and Astronautics','Engineering — Department of Applied Quantum Physics and Nuclear Engineering','Engineering — Department of Naval Architecture and Ocean Engineering','Engineering — Department of Earth Resources Engineering','Engineering — Department of Civil Engineering','Engineering — Department of Architecture','Engineering — Unified Department Admission Group',
  'Design — Environmental Design Course','Design — Industrial Design Course','Design — Design Futures Course','Design — Media Design Course','Design — Acoustic Design Course','Design — Unified Department Admission',
  'School of Agriculture',
] as const
const english=[
  'International Undergraduate Program — School of Interdisciplinary Science and Innovation','International Undergraduate Program — Electrical Engineering and Computer Science','International Undergraduate Program — Applied Chemistry','International Undergraduate Program — Mechanical Engineering','International Undergraduate Program — Civil Engineering','International Undergraduate Program — Bioresource and Bioenvironment',
] as const

const records:UndergraduateProgramIdentity[]=[...regular,...english].map((name,index)=>{
  const international=name.startsWith('International Undergraduate Program')
  const sourceUrl=international?englishUrl:overviewUrl
  return {id:`program-${schoolId}-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:name,degreeType:international?'Four-year English-taught bachelor admission path':'Undergraduate bachelor admission identity',subjectAreas:catalogSubjectAreas(name),programUrl:sourceUrl,sourceUrl,sourceName:international?'Kyushu University official 2027 English undergraduate admissions page':'Kyushu University official 2027 Undergraduate Selection Overview',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,note:international?'The university lists this as a distinct October 2027 English-taught undergraduate admission path. It is retained separately from the Japanese-language academic identity because teaching language, application route and requirements differ.':'Exact school, department, course or unified first-year admission identity printed in the official 2027 intake and selection table.',canonicalProgramKey:`${sourceUrl}::${catalogSlug(name)}`,catalogAcademicYear:'2027 admission cycle',catalogSourceUrl:sourceUrl,campus:'Confirm on exact school page',teachingLanguage:international?['English']:['Japanese'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'}
})

const result={schoolId,schoolName,catalogUrl:overviewUrl,expectedDomains:['kyushu-u.ac.jp'],catalogAcademicYear:'2027 admission cycle',platform:'Official 2027 selection overview plus international-program admissions page',sourceUrls:[overviewUrl,englishUrl],checkedAt,discoveredCount:records.length,records,exclusions:[],unresolved:[],methodology:'Transcribed every exact school, department, course and unified admission row from the official 2027 undergraduate selection overview (40 identities), then added the six separately advertised October 2027 English-taught admission paths. Route-distinct English programs are not collapsed into Japanese-language identities because their teaching language and application process differ.',note:'46/46 current undergraduate admission identities reconciled; 0 exclusions; 0 unresolved.'}
await writeCatalogAudit(resolve(process.cwd(),'docs/kyushu-undergraduate-catalog-audit.json'),result)
await importCatalogReconciliation(result)
process.stdout.write(`${schoolName}: ${records.length}/${records.length} current undergraduate admission identities complete.\n`)
