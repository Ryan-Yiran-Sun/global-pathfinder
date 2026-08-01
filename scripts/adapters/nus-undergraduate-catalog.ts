import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type Row = { name: string; url: string; source: string }
const root=process.cwd(), schoolId='nus', schoolName='National University of Singapore'
const catalogUrl='https://www.nus.edu.sg/oam/undergraduate-programmes'
const oamPath=resolve(root,'docs/catalog-evidence/nus/undergraduate-programmes.rendered.official.txt')
const chsPath=resolve(root,'docs/catalog-evidence/nus/chs-programmes.rendered.official.txt')
const cdeApiPath=resolve(root,'docs/catalog-evidence/nus/cde-programmes.wp-api.rendered.official.txt')

const cdeRows:Row[]=[
  ['Biomedical Engineering','https://cde.nus.edu.sg/bme/undergraduate/'],
  ['Chemical Engineering','https://cde.nus.edu.sg/chbe/undergraduate/beng-che/overview-of-the-bachelor-of-engineering-chemical-engineering-programme/'],
  ['Civil Engineering','https://cde.nus.edu.sg/cee/undergraduate/beng-civil/'],
  ['Electrical Engineering','https://cde.nus.edu.sg/ece/undergraduate/electrical-engineering/ee-curriculum/'],
  ['Engineering Science','https://cde.nus.edu.sg/esp/'],
  ['Environmental and Sustainability Engineering','https://cde.nus.edu.sg/cee/undergraduate/beng-env/'],
  ['Industrial and Systems Engineering','https://cde.nus.edu.sg/isem/undergraduate/beng/overview/'],
  ['Infrastructure and Project Management','https://cde.nus.edu.sg/dbe/introduction-1-1/'],
  ['Materials Science and Engineering','https://cde.nus.edu.sg/mse/undergraduates/admissions/'],
  ['Mechanical Engineering','https://cde.nus.edu.sg/me/undergraduate/beng-me/overview/'],
  ['Robotics and Machine Intelligence','https://cde.nus.edu.sg/me/undergraduate/beng-rmi/overview/'],
].map(([name,url])=>({name,url,source:'NUS College of Design and Engineering official Bachelor\'s Degree Programmes directory'}))

const chsNames=[
  'Chinese Languages and Cultures','Communications and New Media','English Language and Linguistics','History','Malay Studies','Philosophy','Political Science','Social Work','Southeast Asian Studies','Anthropology','Chinese Studies (Bilingual)','Data Science and Analytics','English Literature','Geography','Japanese Studies','Mathematics','Psychology','Sociology','Statistics','Chemistry','Economics','Global Studies','Life Sciences','Physics','Quantitative Finance','South Asian Studies','Theatre and Performance Studies',
]
const chsRows:Row[]=chsNames.map(name=>({name,url:'https://chs.nus.edu.sg/programmes/#prog-majors',source:'NUS College of Humanities and Sciences official Programmes directory'}))

const exclusionsByName:Record<string,string>={
  'Engineering Scholars Programme (E-Scholars)':'Official enrichment/scholar programme layered onto an NUS degree, not a separate degree identity.',
  'Innovation and Design Programme (iDP)':'Official second-major/enrichment pathway, not a standalone primary undergraduate degree identity.',
  'NUS College':'Official Honours College curriculum accompanies a degree-bearing faculty programme and awards a certificate rather than a separate degree.',
  'NUS Engineering and Medicine Track':'Official conditional pre-MD pathway layered onto Engineering, not a separately awarded undergraduate degree.',
  'Special Programme in Science (SPS)':'Official enrichment programme within a primary science degree, not a standalone degree identity.',
  'Undergraduate Research Opportunities Programme (UROP)':'Official undergraduate research opportunity, not a degree programme.',
}
const degree=(name:string)=>/Medicine/.test(name)?'Bachelor of Medicine and Bachelor of Surgery':/Dentistry/.test(name)?'Bachelor of Dental Surgery':/Law/.test(name)?'Bachelor of Laws':/Music/.test(name)?'Bachelor of Music':/Pharmacy$/.test(name)?'Bachelor of Pharmacy':/Architecture|Industrial Design/.test(name)?'Bachelor degree in design or architecture':/Business|Comput|Information|Engineering|Artificial Intelligence/.test(name)?'Bachelor degree':/Nursing/.test(name)?'Bachelor of Science (Nursing)':/Humanities|Studies|Languages|History|Philosophy|Theatre|Social|Political|Economics|Geography|Psychology|Sociology|Anthropology/.test(name)?'Bachelor of Arts, Social Sciences, or Science (Honours)':'Bachelor of Science (Honours)'

const main=async()=>{
  const [oam,chs,cde]=await Promise.all([readFile(oamPath,'utf8'),readFile(chsPath,'utf8'),readFile(cdeApiPath,'utf8')])
  const start=oam.indexOf('[* ALL]'),end=oam.indexOf('[![Image 49]',start)
  if(start<0||end<0)throw new Error('NUS: official A-Z boundary changed.')
  const parsed=[...oam.slice(start,end).matchAll(/^\*\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gm)].map(match=>({name:match[1],url:match[2].replace(/^http:/,'https:')}))
  const base=[...new Map(parsed.map(row=>[row.name,row])).values()]
  if(parsed.length!==56||base.length!==28)throw new Error(`NUS: expected duplicated responsive A-Z denominator 56 / 28 unique; found ${parsed.length} / ${base.length}.`)
  const normalisedCde=cde.replaceAll('\\/','/').replaceAll('//','/')
  for(const row of cdeRows){const officialPath=new URL(row.url).pathname;if(!normalisedCde.includes(row.name)||!normalisedCde.includes(officialPath.replace(/\/$/,'/')))throw new Error(`NUS CDE evidence changed: ${row.name}`)}
  const publishedChs=[...new Set([...chs.matchAll(/^\*\s+(Bachelor of (?:Arts|Science|Social Sciences)[^\n]+)$/gm)].map(match=>match[1].replace(/\*\*/g,'').trim()))]
  if(publishedChs.length!==30)throw new Error(`NUS CHS: expected 30 published primary Bachelor identities; found ${publishedChs.length}.`)
  for(const name of chsNames)if(!publishedChs.some(title=>title.includes(name)))throw new Error(`NUS CHS evidence changed: ${name}`)

  const direct=base.filter(row=>!['Engineering','Humanities & Sciences','Common Computer Science Programmes'].includes(row.name))
  const computing:Row[]=[
    {name:'Artificial Intelligence',url:'https://www.comp.nus.edu.sg/programmes/ug/ai/',source:'NUS School of Computing official undergraduate directory'},
    {name:'Computer Science',url:'https://www.comp.nus.edu.sg/programmes/ug/cs/',source:'NUS School of Computing official undergraduate directory'},
  ]
  const expanded:Row[]=[...direct.map(row=>({...row,source:'NUS Office of Admissions official Undergraduate Programmes A-Z'})),...cdeRows,...chsRows,...computing]
  const deduped=[...new Map(expanded.map(row=>[`${row.name}::${row.url}`,row])).values()]
  if(deduped.length!==65)throw new Error(`NUS: expected 65 reconciled leaf rows after expanding three aggregate A-Z entries and removing direct-entry overlaps; found ${deduped.length}.`)
  const checkedAt=currentHongKongDate(), records:UndergraduateProgramIdentity[]=[], exclusions:CatalogExclusion[]=[]
  deduped.forEach((row,index)=>{const reason=exclusionsByName[row.name];if(reason){exclusions.push({officialName:row.name,url:row.url,reason});return}records.push({id:`program-nus-${catalogSlug(row.name)}-${String(index+1).padStart(3,'0')}`,schoolId,officialName:row.name,degreeType:degree(row.name),subjectAreas:catalogSubjectAreas(row.name),programUrl:row.url,sourceUrl:row.source.includes('Humanities')?'https://chs.nus.edu.sg/programmes/#prog-majors':row.source.includes('Design')?'https://cde.nus.edu.sg/undergraduate/programmes/':catalogUrl,sourceName:row.source,checkedAt,status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.995,note:'Exact current undergraduate identity retained from NUS official admissions or the official degree-bearing college directory. The three aggregate OAM entries for Engineering, Humanities & Sciences and Common Computer Science Programmes were expanded into their published primary degree/major identities; overlapping A-Z entries were not duplicated. Fees and admissions fields remain separate official evidence.',canonicalProgramKey:`${row.url}::${catalogSlug(row.name)}`,catalogAcademicYear:`Live official directories checked ${checkedAt}`,catalogSourceUrl:catalogUrl,campus:'NUS Kent Ridge, Bukit Timah, or programme-stated campus',teachingLanguage:['English'],attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current'})})
  const result:CatalogReconciliation={schoolId,schoolName,catalogUrl,expectedDomains:['nus.edu.sg','comp.nus.edu.sg','cde.nus.edu.sg','chs.nus.edu.sg','bba.nus.edu.sg','dentistry.nus.edu.sg','law.nus.edu.sg','medicine.nus.edu.sg','ystmusic.nus.edu.sg','pharmacy.nus.edu.sg','stat.nus.edu.sg','fass.nus.edu.sg','fst.nus.edu.sg','duke-nus.edu.sg','sps.nus.edu.sg','nuscollege.nus.edu.sg','nus.edu'],catalogAcademicYear:`Live official directories checked ${checkedAt}`,platform:'NUS OAM complete A-Z plus official college leaf directories',sourceUrls:[catalogUrl,'https://cde.nus.edu.sg/undergraduate/programmes/','https://cde.nus.edu.sg/wp-json/wp/v2/pages?slug=programmes','https://chs.nus.edu.sg/programmes/#prog-majors','https://www.comp.nus.edu.sg/programmes/#ug',...deduped.map(row=>row.url)],checkedAt,discoveredCount:deduped.length,records,exclusions,unresolved:[],methodology:'Reconciled all 28 unique rows in the official OAM Undergraduate Programmes A-Z (rendered twice responsively). Expanded its three aggregate entries through NUS official college directories: CDE published 15 bachelor programmes, CHS published 30 primary bachelor identities, and Computing published exact AI/CS identities. Removed only overlaps already represented as direct OAM entries. Classified six explicitly non-degree enrichment/research pathways instead of silently dropping them.',note:`65 reconciled leaf rows = ${records.length} verified degree/primary-major identities + ${exclusions.length} explicit non-degree exclusions + 0 unresolved.`}
  await writeCatalogAudit(resolve(root,'docs/nus-undergraduate-catalog-audit.json'),result);if(!process.argv.includes('--audit-only'))await importCatalogReconciliation(result)
  process.stdout.write(`NUS: 65 = ${records.length} verified + ${exclusions.length} excluded + 0 unresolved.\n`)
}
await main()
