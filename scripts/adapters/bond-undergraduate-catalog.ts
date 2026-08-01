import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  readOfficialJsonPostOrEvidence,
  readOfficialOrEvidence,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type SearchSource={
  url?:string[]
  title?:string[]
  copy?:string[]
  breadcrumb?:string[]
  category?:string[]
  program_category?:string[]
  study_area?:string[]
  intake?:string[]
  delivery_mode?:string[]
  student_type?:string[]
  nid?:string[]
}
type SearchPayload={hits?:{total?:{value?:number};hits?:Array<{_source?:SearchSource}>}}

const schoolId='catalog-australia-21'
const schoolName='Bond University'
const catalogUrl='https://bond.edu.au/study/program-finder'
const apiUrl='https://bond.edu.au/api/v1/elasticsearch/bond_prod_default/_search'
const root=process.cwd()
const fields=['url','title','copy','breadcrumb','category','program_category','study_area','intake','delivery_mode','student_type','nid']
const requestBody={
  _source:fields,
  from:0,
  query:{bool:{should:[{rank_feature:{field:'rank',linear:{},boost:.25}}],filter:[{terms:{top_filter:['Program','Microcredential']}},{terms:{program_category:['Undergraduate']}}]}},
  size:500,
}
const cleanName=(value:string)=>value.replace(/\s+-\s+[A-Z]{2}-\d+\s*$/,'').replace(/\s+/g,' ').trim()
const first=(values:string[]|undefined)=>values?.[0]?.trim()||''

const main=async()=>{
  const checkedAt=currentHongKongDate()
  const refresh=process.argv.includes('--refresh')
  const html=await readOfficialOrEvidence(catalogUrl,resolve(root,'docs/catalog-evidence/bond/program-finder.html'),refresh)
  if(!html.includes('data-program-finder')||!html.includes('/api/v1/elasticsearch/bond_prod_default/_search'))throw new Error('Bond: official Program Finder no longer exposes the expected first-party search endpoint.')
  const json=await readOfficialJsonPostOrEvidence(apiUrl,resolve(root,'docs/catalog-evidence/bond/undergraduate-search.json'),requestBody,refresh)
  const payload=JSON.parse(json) as SearchPayload
  const total=payload.hits?.total?.value
  const rows=(payload.hits?.hits||[]).map(hit=>hit._source).filter((source):source is SearchSource=>Boolean(source))
  if(total!==76||rows.length!==76)throw new Error(`Bond: expected 76 official Undergraduate-filtered rows, received total=${total??'missing'} and rows=${rows.length}.`)
  if(rows.some(row=>first(row.category)!=='Program'||!row.program_category?.includes('Undergraduate')))throw new Error('Bond: API returned a row outside the official Program + Undergraduate boundary.')
  if(rows.some(row=>!first(row.url)||!first(row.title)))throw new Error('Bond: one or more official undergraduate rows is missing its exact title or URL.')
  const uniqueUrls=new Set(rows.map(row=>canonicalCatalogUrl(new URL(first(row.url),catalogUrl).toString())))
  if(uniqueUrls.size!==rows.length)throw new Error(`Bond: expected ${rows.length} unique exact program URLs, received ${uniqueUrls.size}.`)

  const records:UndergraduateProgramIdentity[]=[]
  const exclusions:CatalogExclusion[]=[]
  for(const [index,row] of rows.entries()){
    const name=cleanName(first(row.title))
    const programUrl=canonicalCatalogUrl(new URL(first(row.url),catalogUrl).toString())
    if(!/\bBachelor\b/i.test(name)){
      exclusions.push({officialName:name,url:programUrl,reason:/\bDiploma\b/i.test(name)?'Diploma pathway without a bachelor award':'Official Undergraduate-filtered row does not identify a bachelor award'})
      continue
    }
    const categories=row.program_category||[]
    const subjectAreas=[...new Set((row.study_area||[]).flatMap(area=>catalogSubjectAreas(area)))]
    records.push({
      id:`program-${schoolId}-${catalogSlug(name)}-${String(index+1).padStart(3,'0')}`,
      schoolId,
      officialName:name,
      degreeType:/\bDoctor\b|\bMaster\b/i.test(name)?'Integrated bachelor and postgraduate pathway':name.includes('/')?'Combined bachelor degree':'Bachelor degree',
      subjectAreas:subjectAreas.length?subjectAreas:catalogSubjectAreas(name),
      programUrl,
      sourceUrl:catalogUrl,
      sourceName:'Bond University official Program Finder Elasticsearch index',
      checkedAt,
      status:'verified-identity',
      discoveryMethod:'official-course-catalog',
      confidence:.99,
      note:`Exact current identity retained from the official Undergraduate-filtered Program Finder. Published study areas: ${(row.study_area||[]).join(', ')||'not stated'}. Published categories: ${categories.join(', ')}. Intake values: ${(row.intake||[]).join(', ')||'not stated in the directory record'}. Fees and application fields remain separate field-level evidence work.`,
      canonicalProgramKey:programUrl,
      catalogAcademicYear:'2026 live Program Finder',
      catalogSourceUrl:catalogUrl,
      campus:'Gold Coast campus unless the exact program page states otherwise',
      teachingLanguage:['English'],
      attendanceMode:'full-time',
      deliveryMode:(row.delivery_mode||[]).some(value=>/On-Campus|In-person/i.test(value))?'on-campus':'unknown',
      currentStatus:'current',
    })
  }
  const result:CatalogReconciliation={
    schoolId,schoolName,catalogUrl,expectedDomains:['bond.edu.au'],catalogAcademicYear:'2026 live Program Finder',platform:'Bond first-party Elasticsearch Program Finder',sourceUrls:[catalogUrl,apiUrl],checkedAt,discoveredCount:rows.length,records,exclusions,unresolved:[],
    methodology:'Reproduced the request schema published by Bond University\'s own Program Finder component, requested every record with its explicit program_category=Undergraduate filter in one deterministic response, retained every row whose official title awards a Bachelor degree (including combined and integrated routes), and assigned an explicit exclusion reason to each diploma-only pathway.',
    note:`${rows.length} official Undergraduate-filtered Program Finder rows reconciled as ${records.length} exact bachelor or integrated bachelor identities plus ${exclusions.length} diploma-only exclusions and zero unresolved. The raw first-party API response is cached for offline replay.`,
  }
  await writeCatalogAudit(resolve(root,'docs/bond-undergraduate-catalog-audit.json'),result)
  if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: ${rows.length} = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved\n`)
}

await main()
