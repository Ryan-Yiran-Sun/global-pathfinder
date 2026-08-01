import type { Currency, InstitutionIdentity, SchoolRecord } from '../types'
import institutionSnapshot from './institutions.verified.json'
import { catalogNames } from './catalog'

type Seed = [string, string, string, string, Currency, number, number, string[], string[], string]
const checkedAt = '2025-01-15'
const disclaimer = 'Indicative planning data only. Program requirements, fees and deadlines vary and must be confirmed on the linked official site.'

const seeds: Seed[] = [
  ['mit','Massachusetts Institute of Technology','United States','Cambridge, MA','USD',62000,84000,['engineering','computing','business'],['research','industry','entrepreneurship'],'https://mitadmissions.org/'],
  ['cmu','Carnegie Mellon University','United States','Pittsburgh, PA','USD',64000,86000,['computing','engineering','creative'],['research','industry'],'https://www.cmu.edu/admission/'],
  ['uiuc','University of Illinois Urbana-Champaign','United States','Champaign, IL','USD',39000,60000,['engineering','computing','business'],['research','industry'],'https://www.admissions.illinois.edu/'],
  ['purdue','Purdue University','United States','West Lafayette, IN','USD',31000,50000,['engineering','computing','business'],['research','industry'],'https://www.admissions.purdue.edu/'],
  ['northeastern','Northeastern University','United States','Boston, MA','USD',64000,88000,['computing','business','engineering'],['coop','industry','urban'],'https://admissions.northeastern.edu/'],
  ['case-western','Case Western Reserve University','United States','Cleveland, OH','USD',66000,85000,['engineering','lifescience','business'],['research','industry'],'https://case.edu/admission/'],
  ['asu','Arizona State University','United States','Tempe, AZ','USD',35000,55000,['engineering','computing','business'],['industry','urban'],'https://admission.asu.edu/'],
  ['oxford','University of Oxford','United Kingdom','Oxford','GBP',39000,59000,['humanities','social','lifescience','engineering'],['research','college'],'https://www.ox.ac.uk/admissions/undergraduate'],
  ['imperial','Imperial College London','United Kingdom','London','GBP',41000,63000,['engineering','computing','lifescience','business'],['research','industry','urban'],'https://www.imperial.ac.uk/study/apply/undergraduate/'],
  ['ucl','University College London','United Kingdom','London','GBP',34000,58000,['engineering','social','lifescience','creative'],['research','urban'],'https://www.ucl.ac.uk/prospective-students/undergraduate/'],
  ['warwick','University of Warwick','United Kingdom','Coventry','GBP',26000,46000,['business','computing','social','engineering'],['research','industry'],'https://warwick.ac.uk/study/undergraduate/'],
  ['bristol','University of Bristol','United Kingdom','Bristol','GBP',26000,47000,['engineering','social','lifescience'],['research','urban'],'https://www.bristol.ac.uk/study/undergraduate/'],
  ['leeds','University of Leeds','United Kingdom','Leeds','GBP',26000,45000,['business','engineering','creative'],['industry','urban'],'https://www.leeds.ac.uk/undergraduate'],
  ['sheffield','University of Sheffield','United Kingdom','Sheffield','GBP',25000,44000,['engineering','social','lifescience'],['research','urban'],'https://www.sheffield.ac.uk/undergraduate'],
  ['toronto','University of Toronto','Canada','Toronto','CAD',61000,85000,['computing','business','lifescience','engineering'],['research','urban','industry'],'https://future.utoronto.ca/'],
  ['waterloo','University of Waterloo','Canada','Waterloo, ON','CAD',55000,78000,['computing','engineering','business'],['coop','industry'],'https://uwaterloo.ca/future-students/'],
  ['ubc','University of British Columbia','Canada','Vancouver','CAD',47000,72000,['lifescience','engineering','business','social'],['research','urban'],'https://you.ubc.ca/'],
  ['mcgill','McGill University','Canada','Montreal','CAD',35000,58000,['lifescience','engineering','social'],['research','urban'],'https://www.mcgill.ca/undergraduate-admissions/'],
  ['sfu','Simon Fraser University','Canada','Burnaby, BC','CAD',36000,58000,['computing','business','social'],['coop','industry','urban'],'https://www.sfu.ca/students/admission.html'],
  ['alberta','University of Alberta','Canada','Edmonton','CAD',33000,52000,['engineering','lifescience','computing'],['research','coop'],'https://www.ualberta.ca/en/admissions.html'],
  ['melbourne','University of Melbourne','Australia','Melbourne','AUD',50000,78000,['business','lifescience','engineering','creative'],['research','urban'],'https://study.unimelb.edu.au/'],
  ['unsw','UNSW Sydney','Australia','Sydney','AUD',52000,82000,['engineering','computing','business'],['industry','urban','research'],'https://www.unsw.edu.au/study/undergraduate'],
  ['monash','Monash University','Australia','Melbourne','AUD',49000,75000,['lifescience','business','engineering'],['research','industry'],'https://www.monash.edu/study'],
  ['rmit','RMIT University','Australia','Melbourne','AUD',40000,65000,['creative','engineering','business'],['applied','industry','urban'],'https://www.rmit.edu.au/study-with-us'],
  ['qut','Queensland University of Technology','Australia','Brisbane','AUD',41600,66000,['creative','business','computing'],['applied','industry','urban'],'https://www.qut.edu.au/study'],
  ['uts','University of Technology Sydney','Australia','Sydney','AUD',45905,75000,['creative','computing','business'],['applied','industry','urban'],'https://www.uts.edu.au/courses'],
  ['deakin','Deakin University','Australia','Melbourne / Geelong','AUD',40800,64000,['creative','business','social'],['applied','industry','urban'],'https://www.deakin.edu.au/course'],
  ['macquarie','Macquarie University','Australia','Sydney','AUD',42000,72000,['creative','business','social'],['industry','internship','campus'],'https://www.mq.edu.au/study/find-a-course'],
  ['hku','The University of Hong Kong','Hong Kong','Hong Kong','HKD',198000,290000,['business','lifescience','engineering','social'],['research','urban','industry'],'https://admissions.hku.hk/'],
  ['hkust','Hong Kong University of Science and Technology','Hong Kong','Hong Kong','HKD',185000,275000,['engineering','computing','business'],['research','industry','entrepreneurship'],'https://join.hkust.edu.hk/'],
  ['cityu-hk','City University of Hong Kong','Hong Kong','Hong Kong','HKD',170000,255000,['computing','business','creative'],['industry','urban'],'https://www.cityu.edu.hk/admo/'],
  ['polyu','The Hong Kong Polytechnic University','Hong Kong','Hong Kong','HKD',175000,260000,['creative','engineering','business'],['applied','industry','urban'],'https://www.polyu.edu.hk/study/ug/'],
  ['nus','National University of Singapore','Singapore','Singapore','SGD',30000,52000,['computing','engineering','business','lifescience'],['research','industry','urban'],'https://nus.edu.sg/oam/admissions/'],
  ['ntu-sg','Nanyang Technological University','Singapore','Singapore','SGD',30000,50000,['engineering','computing','business'],['research','industry'],'https://www.ntu.edu.sg/admissions/undergraduate'],
  ['smu-sg','Singapore Management University','Singapore','Singapore','SGD',26000,47000,['business','computing','social'],['industry','urban','seminar'],'https://admissions.smu.edu.sg/'],
  ['tudelft','Delft University of Technology','Netherlands','Delft','EUR',17000,33000,['engineering','computing','creative'],['research','industry'],'https://www.tudelft.nl/en/education/admission-and-application'],
  ['eindhoven','Eindhoven University of Technology','Netherlands','Eindhoven','EUR',15000,31000,['engineering','computing'],['research','industry'],'https://www.tue.nl/en/education/become-a-tue-student'],
  ['trinity','Trinity College Dublin','Ireland','Dublin','EUR',22000,42000,['computing','business','humanities','lifescience'],['research','urban','industry'],'https://www.tcd.ie/study/international/'],
  ['ucd','University College Dublin','Ireland','Dublin','EUR',22000,42000,['business','lifescience','engineering'],['industry','urban'],'https://www.ucd.ie/global/'],
  ['tum','Technical University of Munich','Germany','Munich','EUR',6000,22000,['engineering','computing','business'],['research','industry'],'https://www.tum.de/en/studies/application'],
  ['constructor','Constructor University','Germany','Bremen','EUR',20000,35000,['engineering','computing','social'],['small','research'],'https://constructor.university/admission-aid'],
  ['sciences-po','Sciences Po','France','Paris','EUR',15000,32000,['social','business','humanities'],['urban','seminar'],'https://www.sciencespo.fr/admissions/en/'],
  ['bocconi','Bocconi University','Italy','Milan','EUR',17000,34000,['business','social','computing'],['industry','urban'],'https://www.unibocconi.eu/en/applying-bocconi'],
  ['eth','ETH Zurich','Switzerland','Zurich','EUR',2000,26000,['engineering','computing','lifescience'],['research','industry'],'https://ethz.ch/en/studies/bachelor/application.html'],
  ['aalto','Aalto University','Finland','Espoo','EUR',15000,30000,['engineering','computing','creative','business'],['research','industry','entrepreneurship'],'https://www.aalto.fi/en/study-at-aalto'],
]

const countryRegion: Record<string,string> = { 'United States':'North America', Canada:'North America', 'United Kingdom':'United Kingdom', Australia:'Australia', 'Hong Kong':'Hong Kong', Singapore:'Singapore', Japan:'East Asia', Netherlands:'Continental Europe', Ireland:'Continental Europe', Germany:'Continental Europe', France:'Continental Europe', Italy:'Continental Europe', Switzerland:'Continental Europe', Finland:'Continental Europe' }
const strongAcademic = new Set(['mit','cmu','oxford','imperial','ucl','toronto','waterloo','ubc','melbourne','unsw','hku','hkust','nus','ntu-sg','tudelft','eth'])
const recommendationGradeProgramSchools = new Set(['melbourne','qut','uts','rmit','deakin','macquarie'])

export const reviewedSchools: SchoolRecord[] = seeds.map(([id,name,country,city,currency,tuition,total,strengths,tags,url]) => ({
  id, name, aliases: [], country, region: countryRegion[country], city, type: tags.includes('applied') ? 'applied' : 'research', strengths,
  curricula: ['IB','A-Level','AP / US High School','Canadian High School','Australian High School','DSE','Mainland Gaokao','Other'],
  academicThreshold: strongAcademic.has(id) ? 'Highly competitive; strong results in rigorous courses and subject prerequisites expected.' : 'Competitive results in a recognized secondary curriculum; program prerequisites apply.',
  languageThreshold: 'Program-specific English evidence usually required; common planning reference IELTS 6.5–7.0 or equivalent.',
  tuition: { min: tuition, max: tuition, currency, academicYear: '2025–26 estimate' },
  living: { min: Math.max(total - tuition - Math.round(total * .08), 8000), max: total - tuition, currency, academicYear: '2025–26 estimate' },
  tags, deadlines: 'Varies by program and applicant route; verify on official admissions page.',
  source: { label: `${name} official admissions`, url, checkedAt, scope: 'Admissions route and institutional offering; cost ranges are planning estimates.' },
  verification: 'estimate', programDataStatus: recommendationGradeProgramSchools.has(id)?'verified':'not-verified', disclaimer,
}))

type InstitutionSnapshot = {
  checkedAt: string
  source: string
  sourceUrl: string
  records: Array<{
    name: string; country: string; matchedName: string; aliases: string[]; officialHomepage: string; finalUrl: string
    city: string; administrativeRegion: string; countryCode: string; rorId: string; openAlexId: string; registryUrl: string
    checkedAt: string; websiteStatus: InstitutionIdentity['websiteStatus']; httpStatus?: number; accessEvidence?: InstitutionIdentity['accessEvidence']; confidence: number; note: string
  }>
}

const verifiedInstitutions = institutionSnapshot as InstitutionSnapshot
const normalizeSchoolName = (value:string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'')
const identityBySchool = new Map(verifiedInstitutions.records.flatMap(record=>[record.name,record.matchedName,...record.aliases].map(name=>[`${record.country}::${normalizeSchoolName(name)}`,record] as const)))
const toInstitutionIdentity=(record:InstitutionSnapshot['records'][number]):InstitutionIdentity=>({
  status:'verified', registryName:verifiedInstitutions.source, registryUrl:record.registryUrl || verifiedInstitutions.sourceUrl,
  officialHomepage:record.finalUrl?.startsWith('https://')?record.finalUrl:record.officialHomepage.replace(/^http:/,'https:'), finalUrl:record.finalUrl,
  city:record.city, administrativeRegion:record.administrativeRegion, countryCode:record.countryCode, rorId:record.rorId, openAlexId:record.openAlexId,
  checkedAt:record.checkedAt, websiteStatus:record.websiteStatus, httpStatus:record.httpStatus, accessEvidence:record.accessEvidence,
  confidence:record.confidence, note:record.note,
})
const reviewedWithIdentities=reviewedSchools.map(school=>{
  const identity=identityBySchool.get(`${school.country}::${normalizeSchoolName(school.name)}`)||school.aliases.map(alias=>identityBySchool.get(`${school.country}::${normalizeSchoolName(alias)}`)).find(Boolean)
  return identity?{...school,institutionIdentity:toInstitutionIdentity(identity)}:school
})
const reviewedNames = new Set(reviewedWithIdentities.flatMap(school=>[school.name,...school.aliases].map(normalizeSchoolName)))

export const catalogSchools: SchoolRecord[] = Object.entries(catalogNames).flatMap(([country,names]) => names.map((name,index) => ({country,name,index})))
  .filter(({name})=>!reviewedNames.has(normalizeSchoolName(name)))
  .map(({country,name,index}) => {
    const identity=identityBySchool.get(`${country}::${normalizeSchoolName(name)}`)
    const currency:Currency=country==='United States'?'USD':country==='United Kingdom'?'GBP':country==='Canada'?'CAD':country==='Australia'?'AUD':country==='Hong Kong'?'HKD':country==='Singapore'?'SGD':country==='Japan'?'JPY':'EUR'
    return {
      id: `catalog-${country}-${index}`.toLowerCase().replace(/[^a-z0-9]+/g,'-'), name,
      aliases: identity?.aliases || [], country,
      region: ['Netherlands','Ireland','Germany','France','Switzerland','Italy','Nordic Europe'].includes(country) ? 'Continental Europe' : countryRegion[country] || country,
      city: identity?.city || identity?.administrativeRegion || 'Location confirmed in institutional registry', type: 'comprehensive' as const,
      strengths: [], curricula: [],
      academicThreshold: 'Institution identity verified; academic requirements must be checked for the exact program and applicant curriculum.',
      languageThreshold: 'Institution identity verified; language requirements must be checked for the exact program and intake.',
      tuition: { min: 0, max: 0, currency, academicYear: 'Program-specific data not yet added' },
      living: { min: 0, max: 0, currency, academicYear: 'Program-specific data not yet added' },
      tags: ['institution identity verified'], deadlines: 'Program-specific application dates are not asserted by this institution-level record.',
      source: { label: `${identity?.matchedName || name} institutional identity`, url: identity?.finalUrl?.startsWith('https://')?identity.finalUrl:identity?.officialHomepage?.replace(/^http:/,'https:') || '', checkedAt: identity?.checkedAt || verifiedInstitutions.checkedAt, scope: 'Institution identity, country, city and official homepage only. Does not verify programs, admissions requirements, fees or deadlines.' },
      verification: identity ? 'estimate' as const : 'needs-review' as const,
      institutionIdentity: identity ? toInstitutionIdentity(identity) : undefined,
      programDataStatus: 'not-verified' as const, disclaimer,
    }
  })

export const allSchools = [...reviewedWithIdentities, ...catalogSchools]
