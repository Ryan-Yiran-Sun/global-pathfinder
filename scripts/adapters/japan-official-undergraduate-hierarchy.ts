import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type EvidenceRow={name:string;url:string;classification:'accepted-bachelor'|'excluded';degreeType?:string;reason?:string}
type EvidenceSnapshot={schoolId:string;schoolName:string;catalogUrl:string;catalogAcademicYear:string;checkedAt:string;accessMethod:string;methodology:string;discoveredCount:number;rows:EvidenceRow[]}

const configurations={
  utokyo:{
    schoolId:'catalog-japan-0',schoolName:'The University of Tokyo',
    evidencePath:'docs/catalog-evidence/japan/utokyo/2026-undergraduate-fields.json',
    auditPath:'docs/utokyo-undergraduate-catalog-audit.json',
    expectedDomains:['u-tokyo.ac.jp'],
  },
  kyoto:{
    schoolId:'catalog-japan-1',schoolName:'Kyoto University',
    evidencePath:'docs/catalog-evidence/japan/kyoto/2026-undergraduate-departments.json',
    auditPath:'docs/kyoto-undergraduate-catalog-audit.json',
    expectedDomains:['kyoto-u.ac.jp','h.kyoto-u.ac.jp','bun.kyoto-u.ac.jp','educ.kyoto-u.ac.jp','law.kyoto-u.ac.jp','econ.kyoto-u.ac.jp','sci.kyoto-u.ac.jp','med.kyoto-u.ac.jp','pharm.kyoto-u.ac.jp','t.kyoto-u.ac.jp','kais.kyoto-u.ac.jp','iup.kyoto-u.ac.jp'],
  },
  osaka:{
    schoolId:'catalog-japan-2',schoolName:'Osaka University',
    evidencePath:'docs/catalog-evidence/japan/osaka/2027-undergraduate-entry-directions.json',
    auditPath:'docs/osaka-undergraduate-catalog-audit.json',
    expectedDomains:['osaka-u.ac.jp','sfs.osaka-u.ac.jp'],
  },
  hitotsubashi:{
    schoolId:'catalog-japan-11',schoolName:'Hitotsubashi University',
    evidencePath:'docs/catalog-evidence/japan/hitotsubashi/2027-undergraduate-faculties.json',
    auditPath:'docs/hitotsubashi-undergraduate-catalog-audit.json',
    expectedDomains:['hit-u.ac.jp'],
  },
  ochanomizu:{
    schoolId:'catalog-japan-20',schoolName:'Ochanomizu University',
    evidencePath:'docs/catalog-evidence/japan/ochanomizu/2027-undergraduate-departments.json',
    auditPath:'docs/ochanomizu-undergraduate-catalog-audit.json',
    expectedDomains:['ocha.ac.jp'],
  },
  doshisha:{
    schoolId:'catalog-japan-27',schoolName:'Doshisha University',
    evidencePath:'docs/catalog-evidence/japan/doshisha/2026-undergraduate-departments.json',
    auditPath:'docs/doshisha-undergraduate-catalog-audit.json',
    expectedDomains:['doshisha.ac.jp'],
  },
  tohoku:{schoolId:'catalog-japan-3',schoolName:'Tohoku University',evidencePath:'docs/catalog-evidence/japan/tohoku/2026-undergraduate-departments.json',auditPath:'docs/tohoku-undergraduate-catalog-audit.json',expectedDomains:['tohoku.ac.jp']},
  tsukuba:{
    schoolId:'catalog-japan-8',schoolName:'University of Tsukuba',
    evidencePath:'docs/catalog-evidence/japan/tsukuba/2026-undergraduate-organizations.json',
    auditPath:'docs/tsukuba-undergraduate-catalog-audit.json',
    expectedDomains:['tsukuba.ac.jp','jinbun.tsukuba.ac.jp','hibun.tsukuba.ac.jp','japanese.tsukuba.ac.jp','shakai.tsukuba.ac.jp','kokusai.tsukuba.ac.jp','human.tsukuba.ac.jp','biol.tsukuba.ac.jp','bres.tsukuba.ac.jp','earth.tsukuba.ac.jp','math.tsukuba.ac.jp','butsuri.tsukuba.ac.jp','chemistry.tsukuba.ac.jp','oyoriko.tsukuba.ac.jp','esys.tsukuba.ac.jp','sk.tsukuba.ac.jp','ide.tsukuba.ac.jp','coins.tsukuba.ac.jp','mast.tsukuba.ac.jp','klis.tsukuba.ac.jp','md.tsukuba.ac.jp','taiiku.tsukuba.ac.jp','geijutsu.tsukuba.ac.jp','utmy.edu.my'],
  },
  icu:{
    schoolId:'catalog-japan-15',schoolName:'International Christian University',
    evidencePath:'docs/catalog-evidence/japan/icu/2026-undergraduate-majors.json',
    auditPath:'docs/icu-undergraduate-catalog-audit.json',
    expectedDomains:['icu.ac.jp'],
  },
  musabi:{
    schoolId:'catalog-japan-28',schoolName:'Musashino Art University',
    evidencePath:'docs/catalog-evidence/japan/musabi/2026-undergraduate-departments.json',
    auditPath:'docs/musabi-undergraduate-catalog-audit.json',
    expectedDomains:['musabi.ac.jp'],
  },
  tamabi:{
    schoolId:'catalog-japan-29',schoolName:'Tama Art University',
    evidencePath:'docs/catalog-evidence/japan/tamabi/2026-undergraduate-programs.json',
    auditPath:'docs/tamabi-undergraduate-catalog-audit.json',
    expectedDomains:['tamabi.ac.jp'],
  },
  sciencetokyo:{
    schoolId:'catalog-japan-7',schoolName:'Institute of Science Tokyo',
    evidencePath:'docs/catalog-evidence/japan/science-tokyo/2026-undergraduate-departments.json',
    auditPath:'docs/science-tokyo-undergraduate-catalog-audit.json',
    expectedDomains:['isct.ac.jp','titech.ac.jp','tmd.ac.jp'],
  },
  chiba:{
    schoolId:'catalog-japan-24',schoolName:'Chiba University',
    evidencePath:'docs/catalog-evidence/japan/chiba/2026-undergraduate-programs.json',
    auditPath:'docs/chiba-undergraduate-catalog-audit.json',
    expectedDomains:['chiba-u.ac.jp','chiba-u.jp'],
  },
  nagoya:{schoolId:'catalog-japan-4',schoolName:'Nagoya University',evidencePath:'docs/catalog-evidence/japan/nagoya/2026-undergraduate-schools-and-g30.json',auditPath:'docs/nagoya-undergraduate-catalog-audit.json',expectedDomains:['nagoya-u.ac.jp']},
  hokkaido:{schoolId:'catalog-japan-6',schoolName:'Hokkaido University',evidencePath:'docs/catalog-evidence/japan/hokkaido/2026-undergraduate-schools-and-programs.json',auditPath:'docs/hokkaido-undergraduate-catalog-audit.json',expectedDomains:['hokudai.ac.jp']},
  hiroshima:{schoolId:'catalog-japan-10',schoolName:'Hiroshima University',evidencePath:'docs/catalog-evidence/japan/hiroshima/2026-undergraduate-schools.json',auditPath:'docs/hiroshima-undergraduate-catalog-audit.json',expectedDomains:['hiroshima-u.ac.jp']},
  waseda:{schoolId:'catalog-japan-12',schoolName:'Waseda University',evidencePath:'docs/catalog-evidence/japan/waseda/2026-undergraduate-faculties.json',auditPath:'docs/waseda-undergraduate-catalog-audit.json',expectedDomains:['waseda.jp','waseda.ac.jp']},
  sophia:{schoolId:'catalog-japan-14',schoolName:'Sophia University',evidencePath:'docs/catalog-evidence/japan/sophia/2027-undergraduate-departments.json',auditPath:'docs/sophia-undergraduate-catalog-audit.json',expectedDomains:['sophia.ac.jp']},
} as const

const key=process.argv.find(argument=>argument.startsWith('--institution='))?.slice('--institution='.length) as keyof typeof configurations|undefined
if(!key||!configurations[key])throw new Error(`Usage: tsx scripts/adapters/japan-official-undergraduate-hierarchy.ts --institution=${Object.keys(configurations).join('|')}`)
const configuration=configurations[key]

const httpsOfficialUrl=(value:string)=>{
  const url=new URL(value)
  if(url.protocol==='http:')url.protocol='https:'
  return canonicalCatalogUrl(url.toString())
}

const main=async()=>{
  const evidence=JSON.parse(await readFile(resolve(process.cwd(),configuration.evidencePath),'utf8')) as EvidenceSnapshot
  const school=allSchools.find(record=>record.id===configuration.schoolId)
  if(!school||school.name!==configuration.schoolName||evidence.schoolId!==configuration.schoolId||evidence.schoolName!==configuration.schoolName)throw new Error(`${key}: institution identity mismatch.`)
  const rows=[...new Map(evidence.rows.map(row=>[`${httpsOfficialUrl(row.url)}::${row.name}`,{...row,url:httpsOfficialUrl(row.url)}])).values()]
  if(rows.length!==evidence.discoveredCount)throw new Error(`${key}: ${rows.length} unique rows != ${evidence.discoveredCount} official entries.`)
  const exclusions=rows.filter(row=>row.classification==='excluded').map(row=>({officialName:row.name,url:row.url,reason:row.reason||'Official non-award undergraduate route.'}))
  const records=rows.filter(row=>row.classification==='accepted-bachelor').map((row,index):UndergraduateProgramIdentity=>({
    id:`program-${configuration.schoolId}-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId:configuration.schoolId,
    officialName:row.name,degreeType:row.degreeType||'Undergraduate bachelor programme',subjectAreas:catalogSubjectAreas(`${row.name} ${row.degreeType||''}`),programUrl:row.url,
    sourceUrl:evidence.catalogUrl,sourceName:`${configuration.schoolName} official bachelor organisation list`,checkedAt:evidence.checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,
    note:'Exact bachelor-level academic unit or degree programme is explicitly listed on the university official bachelor-organisation page. Teaching language, applicant route, fees and requirements require separate field-level evidence; an English webpage does not imply English-medium delivery.',
    canonicalProgramKey:`${row.url}::${catalogSlug(row.name)||encodeURIComponent(row.name)}`,catalogAcademicYear:evidence.catalogAcademicYear,catalogSourceUrl:evidence.catalogUrl,campus:row.name.includes('マレーシア')?'Malaysia campus':'Confirm on exact programme page',teachingLanguage:[],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'
  }))
  const result:CatalogReconciliation={schoolId:configuration.schoolId,schoolName:configuration.schoolName,catalogUrl:evidence.catalogUrl,expectedDomains:[...configuration.expectedDomains],catalogAcademicYear:evidence.catalogAcademicYear,platform:'Official Japanese bachelor organisation hierarchy',sourceUrls:[evidence.catalogUrl],checkedAt:evidence.checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],methodology:evidence.methodology,note:`All ${rows.length} entries on the official bachelor-organisation list were reconciled to ${records.length} exact bachelor programme identities and ${exclusions.length} explicit non-award route exclusion. ${evidence.accessMethod}`}
  await writeCatalogAudit(resolve(process.cwd(),configuration.auditPath),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${configuration.schoolName} catalog complete: ${records.length} exact bachelor identities; ${exclusions.length} explicit exclusion.\n`)
}

await main()
