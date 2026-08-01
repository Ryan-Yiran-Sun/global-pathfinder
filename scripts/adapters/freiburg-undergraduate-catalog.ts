import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, readOfficialJsonOrEvidence, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Study={id:number;nameen:string|null;namede:string;abschlussid:number;abschlussnameen:string|null;abschlussnamede:string;fachnameen:string|null;fachnamede:string|null;studiendauer:number|null;studienbeginnnameen:string|null;studienbeginnnamede:string|null;spracheen:string|null;sprachede:string|null;zulerstnameen:string|null;zulerstnamede:string|null;zulbederstarten:string|null;zulbederstartde:string|null;status:number;faechergruppenameen:string|null;faechergruppenamede:string|null}
type Payload={information:unknown;data:Study[]}
const schoolId='catalog-germany-6',schoolName='University of Freiburg',root=process.cwd()
const catalogUrl='https://uni-freiburg.de/en/studies/degree-programmes/'
const dataUrl='https://uni-freiburg.de/wp-json/study-search/v1/studies'
const undergraduateAwardIds=new Set([2,3,4,7,8,14,15,17,18,19])
const name=(row:Study)=>row.nameen||row.namede,award=(row:Study)=>row.abschlussnameen||row.abschlussnamede,component=(row:Study)=>row.fachnameen||row.fachnamede||''
export const classifyFreiburgStudies=(payload:Payload)=>{
  const verified=payload.data.filter(row=>undergraduateAwardIds.has(row.abschlussid)&&row.status!==-1)
  const exclusions=payload.data.filter(row=>!verified.includes(row))
  return {verified,exclusions}
}
const programUrl=(row:Study)=>`https://uni-freiburg.de/en/studies/degree-programmes/degree-programme/${row.id}/`

const main=async()=>{
  const raw=await readOfficialJsonOrEvidence(dataUrl,resolve(root,'docs/catalog-evidence/freiburg/studies.official.json'),process.argv.includes('--refresh'),{minLength:200_000,timeoutMs:90_000})
  const payload=JSON.parse(raw) as Payload,{verified,exclusions}=classifyFreiburgStudies(payload)
  if(payload.data.length!==348||verified.length!==110||new Set(payload.data.map(row=>row.id)).size!==348)throw new Error(`${schoolName}: expected 348 unique official API rows and 110 current undergraduate routes; found ${payload.data.length}/${verified.length}.`)
  const checkedAt=currentHongKongDate()
  const records:UndergraduateProgramIdentity[]=verified.map((row,index)=>{const url=programUrl(row),displayName=[name(row),component(row)].filter(Boolean).join(' — '),language=row.spracheen||row.sprachede;return {id:`program-${schoolId}-${catalogSlug(`${displayName}-${row.id}`)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:displayName,degreeType:award(row),subjectAreas:catalogSubjectAreas(`${displayName} ${row.faechergruppenameen||row.faechergruppenamede||''}`),programUrl:url,sourceUrl:dataUrl,sourceName:'University of Freiburg official Study Search API',checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:`Exact structured route ID ${row.id}. Official API status ${row.status}; first-semester admission: ${row.zulerstnameen||row.zulerstnamede||'not published'}. Award/component variants remain separate because the official finder publishes unique route IDs.`,canonicalProgramKey:url,catalogAcademicYear:'2026-2027 live official Study Search',catalogSourceUrl:catalogUrl,campus:'Freiburg',teachingLanguage:language?[language]:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:row.status===0?'teach-out':'current'}})
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['uni-freiburg.de'],catalogAcademicYear:'2026-2027 live official Study Search',platform:'University of Freiburg official WordPress Study Search JSON API',sourceUrls:[catalogUrl,dataUrl,...records.map(record=>record.programUrl)],checkedAt,discoveredCount:payload.data.length,records,exclusions:exclusions.map(row=>({officialName:[name(row),award(row),component(row)].filter(Boolean).join(' — '),url:programUrl(row),reason:row.status===-1?'Official API marks the route abolished/expired (status -1).':row.abschlussid===13?'Official award is a postgraduate Legum Magister (LL.M.), not an undergraduate entry route.':`Official award is ${award(row)}, outside the undergraduate/state-examination scope.`})),unresolved:[],methodology:'Used the same official same-domain JSON API consumed by Freiburg’s Study Search interface. Accounted for all 348 unique structured IDs; accepted current/status-closing Bachelor, polyvalent teacher-education, state-examination, ecclesiastical-examination and Magister Theologiae routes; explicitly excluded every master/postgraduate or status -1 expired row.',note:`348 official API rows = ${records.length} exact current/closing undergraduate routes + ${exclusions.length} explicit level/status exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/catalog-evidence/freiburg/catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result);process.stdout.write(`${schoolName}: 348 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
if(process.argv[1]?.endsWith('freiburg-undergraduate-catalog.ts'))await main()
