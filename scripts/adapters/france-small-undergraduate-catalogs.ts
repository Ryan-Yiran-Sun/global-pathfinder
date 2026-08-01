import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { assertCatalogReconciliation, canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, type CatalogExclusion, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'
import { writeJsonAtomic } from '../lib/atomic-json'

type Award={name:string;url:string;degreeType:string;note?:string}
type SchoolConfig={schoolId:string;schoolName:string;catalogUrl:string;expectedDomains:string[];platform:string;awards:Award[];exclusions:CatalogExclusion[];methodology:string;note:string}

export const franceSmallCatalogs:SchoolConfig[]=[
  {
    schoolId:'catalog-france-0',schoolName:'École Polytechnique',catalogUrl:'https://www.polytechnique.edu/en/education/programmes',expectedDomains:['polytechnique.edu','programmes.polytechnique.edu'],platform:'École Polytechnique official Programs directory',
    awards:[{name:'Bachelor of Science',url:'https://programmes.polytechnique.edu/en/bachelor/bachelor-of-science',degreeType:'Three-year undergraduate Bachelor of Science'}],
    exclusions:[
      {officialName:'Ingénieur polytechnicien program',url:'https://programmes.polytechnique.edu/en/ingenieur-polytechnicien-program/ingenieur-polytechnicien-program',reason:'The official directory presents this separately from the Bachelor and requires a prior selective/preparatory route; it is not a Bachelor award identity.'},
      {officialName:'Master of Science & Technology',url:'https://programmes.polytechnique.edu/en/master/master-of-science-technology',reason:'Graduate master programme, outside the undergraduate Bachelor denominator.'},
      {officialName:'PHD Program',url:'https://programmes.polytechnique.edu/en/phd-program',reason:'Doctoral programme, outside the undergraduate denominator.'},
      {officialName:'Executive Master',url:'https://programmes.polytechnique.edu/en/executive-master',reason:'Executive postgraduate programme, outside the undergraduate denominator.'},
      {officialName:'Executive Education',url:'https://exed.polytechnique.edu',reason:'Executive and professional education portfolio, not an undergraduate award.'},
    ],
    methodology:'Exhausted every one of the six top-level entries in the official Programs directory. Retained the single entry explicitly headed Bachelor of Science; assigned every other directory entry an explicit level/type exclusion.',
    note:'6 directory entries = 1 verified Bachelor award + 5 explicit non-Bachelor exclusions + 0 unresolved. The Bachelor is the same École Polytechnique-delivered award excluded from the separately modelled IP Paris alliance record.',
  },
  {
    schoolId:'catalog-france-8',schoolName:'EDHEC Business School',catalogUrl:'https://www.edhec.edu/en/programmes',expectedDomains:['edhec.edu'],platform:'EDHEC official Programmes portfolio',
    awards:[{name:'EDHEC International BBA',url:'https://www.edhec.edu/en/programmes/bba',degreeType:'Four-year undergraduate Bachelor of Business Administration',note:'Business Management and Global Business are tracks inside the same EDHEC International BBA award, not duplicate degrees.'}],
    exclusions:[],
    methodology:'Used the institution-wide official Programmes page as the denominator. It explicitly states that EDHEC offers “an undergraduate programme (BBA, four years)” and later names that award EDHEC International BBA. Master, MSc, MBA, executive, PhD, summer, certificate and professional online portfolios are separate level/audience sections and do not create additional initial-entry undergraduate award identities in this directory.',
    note:'The official institution-wide portfolio declares one initial-entry undergraduate programme. Its Business Management and Global Business tracks and double-degree options remain pathways within EDHEC International BBA.',
  },
  {
    schoolId:'catalog-france-3',schoolName:'ESCP Business School',catalogUrl:'https://escp.eu/programmes',expectedDomains:['escp.eu'],platform:'ESCP official Programmes & Training directory',
    awards:[
      {name:'Bachelor in Management (BSc)',url:'https://escp.eu/programmes/bachelor-in-management-BSc',degreeType:'Three-year Bachelor of Science'},
      {name:'Bachelor in Management, Science & Technology (BSc)',url:'https://escp.eu/programmes/bachelor-in-management-science-and-technology',degreeType:'Three-year Bachelor of Science'},
      {name:'Bachelor in Politics, Economics & Management',url:'https://escp.eu/programmes/bachelor-in-politics-economics-and-management',degreeType:'Four-year international dual Bachelor degree'},
    ],
    exclusions:[],
    methodology:'Scoped the official Programmes & Training directory to its “Bachelor Programmes (BSc)” navigation group and retained all three named entries exactly once. Master, MBA, executive, doctoral, extension and short-programme groups are outside the denominator.',
    note:'The official Bachelor navigation contains exactly three current award identities; 3 verified + 0 excluded + 0 unresolved.',
  },
  {
    schoolId:'catalog-france-11',schoolName:'Grenoble Ecole de Management',catalogUrl:'https://www.grenoble-em.com/en/portfolio/undergraduate-programs/',expectedDomains:['grenoble-em.com'],platform:'GEM official Undergraduate programs portfolio',
    awards:[
      {name:'Bachelor in Management',url:'https://www.grenoble-em.com/en/programs/bachelor-management/',degreeType:'Three-year undergraduate Bachelor in Management'},
      {name:'International BBA',url:'https://www.grenoble-em.com/en/programs/international-bba/',degreeType:'Four-year undergraduate Bachelor of Business Administration'},
    ],
    exclusions:[{officialName:'Undergraduate certificate',url:'https://www.grenoble-em.com/en/programs/undergraduate-certificate/',reason:'The exact official page identifies this as a short programme awarding a Certification (30 ECTS semester certificates), not a Bachelor degree.'}],
    methodology:'Exhausted the three entries displayed under GEM’s official Undergraduate programs group. Retained both degree awards and excluded the exact short certificate entry using its own Degree: Certification and Duration: Short program labels. The high-level-athlete Bachelor page is a delivery route of Bachelor in Management, not a second award identity.',
    note:'3 official undergraduate-group entries = 2 verified Bachelor/BBA awards + 1 explicit certificate exclusion + 0 unresolved.',
  },
  {
    schoolId:'catalog-france-12',schoolName:'KEDGE Business School',catalogUrl:'https://student.kedge.edu/programmes',expectedDomains:['student.kedge.edu'],platform:'KEDGE official Discover our programmes directory',
    awards:[
      {name:'KEDGE Bachelor',url:'https://student.kedge.edu/programmes/kedge-bachelor',degreeType:'Three-year Bachelor'},
      {name:'International BBA',url:'https://student.kedge.edu/programmes/international-bba',degreeType:'Four-year International Bachelor'},
      {name:'EBP International',url:'https://student.kedge.edu/programmes/ebp-international',degreeType:'Five-year post-baccalaureate international programme with International Bachelor and Master Grade'},
    ],
    exclusions:[],
    methodology:'Scoped the official programme navigation to the group explicitly labelled “Undergraduate programmes - Bachelor & Master”. Retained all three named post-baccalaureate programmes. Postgraduate MSc, short-term, MBA, executive and doctoral groups are outside this denominator.',
    note:'The official undergraduate group contains exactly KEDGE Bachelor, International BBA and EBP International; 3 verified + 0 excluded + 0 unresolved.',
  },
]

export const buildFranceSmallCatalog=(config:SchoolConfig,checkedAt=currentHongKongDate()):CatalogReconciliation=>{
  const records:UndergraduateProgramIdentity[]=config.awards.map((award,index)=>({
    id:`program-${config.schoolId}-${catalogSlug(award.name)}-${String(index+1).padStart(3,'0')}`,
    schoolId:config.schoolId,officialName:award.name,degreeType:award.degreeType,subjectAreas:catalogSubjectAreas(award.name),
    programUrl:canonicalCatalogUrl(award.url),sourceUrl:config.catalogUrl,sourceName:`${config.schoolName} official undergraduate directory`,checkedAt,
    status:'verified-identity',discoveryMethod:'official-course-catalog',confidence:.99,note:award.note||'Current award retained from the institution’s official undergraduate programme denominator.',
    canonicalProgramKey:canonicalCatalogUrl(award.url),catalogAcademicYear:'2026 live official directory',catalogSourceUrl:config.catalogUrl,attendanceMode:'full-time',deliveryMode:'on-campus',currentStatus:'current',
  }))
  const result:CatalogReconciliation={schoolId:config.schoolId,schoolName:config.schoolName,catalogUrl:config.catalogUrl,expectedDomains:config.expectedDomains,catalogAcademicYear:'2026 live official directory',platform:config.platform,sourceUrls:[config.catalogUrl,...config.awards.map(item=>item.url),...config.exclusions.map(item=>item.url)],checkedAt,discoveredCount:records.length+config.exclusions.length,records,exclusions:config.exclusions,unresolved:[],methodology:config.methodology,note:config.note}
  assertCatalogReconciliation(result)
  return result
}

const main=async()=>{
  const root=process.cwd()
  for(const config of franceSmallCatalogs){
    const result=buildFranceSmallCatalog(config)
    const stagingPath=resolve(root,'docs/staging/france-catalog-batch',`${config.schoolId}.catalog-reconciliation.json`)
    const auditPath=resolve(root,'docs',`${config.schoolId}-undergraduate-catalog-audit.json`)
    await writeJsonAtomic(stagingPath,result)
    await writeCatalogAudit(auditPath,result)
    process.stdout.write(`${config.schoolName}: ${result.discoveredCount} = ${result.records.length} verified + ${result.exclusions.length} excluded + 0 unresolved.\n`)
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await main()
