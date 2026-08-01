import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { questions } from '../src/data/questions'
import { catalogNames } from '../src/data/catalog'
import { applicationWorkbackTiming, LocalPlanningEngine, officialMilestonesFromEvidence } from '../src/services/engine'
import { frankfurterRatesUrl } from '../src/services/exchange'
import { clarificationFor, clarificationQuestionFor, parseAnswer, parseSubjectResults, parseSupportingEvidence } from '../src/services/parser'
import { createProfile, hydrateProfile, profileCoverage, reportReadiness, updateProfileField } from '../src/services/profile'
import { curriculumLabel, schoolLocationLabel } from '../src/services/display'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'
import { costEvidenceForProgramIdentity, costEvidenceForProgramUrl, programCostCoverageForSchool } from '../src/data/programCosts'
import { institutionRankingEvidence, rankingCoverageForSchool, rankingsForSchool } from '../src/data/rankings'
import { programRequirementCoverageForSchool, requirementEvidenceForProgramIdentity, requirementEvidenceForProgramUrl } from '../src/data/programRequirements'
import { allSchools } from '../src/data/schools'
import { evidenceSchoolIdsForProfile } from '../src/data/programSearch'
import { classifyCatalogPlatform } from '../scripts/lib/catalog-platform-identification'
import { isRetryableOfficialStatus } from '../scripts/lib/catalog-reconciliation'
import { canonicalSwinburneProgramUrl, reconcileSwinburneCourseQueries } from '../scripts/lib/swinburne-catalog-reconciliation'
import { canonicalUnswProgramName, canonicalUnswProgramUrl, reconcileUnswBrowserCatalog } from '../scripts/lib/unsw-catalog-reconciliation'
import { canonicalFlindersProgramUrl, flindersUndergraduateIdentityType, reconcileFlindersCourseGroups } from '../scripts/lib/flinders-catalog-reconciliation'
import { parseUnbcProgramDirectory, reconcileUnbcDirectoryViews } from '../scripts/lib/unbc-catalog-reconciliation'
import { parseHarvardConcentrations } from '../scripts/lib/harvard-concentration-reconciliation'
import { parseAudenciaUndergraduateCards } from '../scripts/lib/audencia-catalog-reconciliation'
import { reportPortfolioCounts, verifiedProgramsForDestination } from '../src/features/report/reportPortfolio'
import { auditPlanningReport } from '../src/services/reportQuality'
import type { Currency, ProfileField, StudentProfile } from '../src/types'

const engine = new LocalPlanningEngine()
const cnyRate: Record<Currency, number> = { CNY: 1, USD: 7.2, GBP: 9.3, CAD: 5.2, AUD: 4.8, HKD: .92, SGD: 5.35, EUR: 7.8, CHF: 8.35, SEK:.69, NOK:.7, DKK:1.05, BRL:1.22, JPY:.048 }
const convert = (amount: number, from: Currency, to: Currency) => amount * cnyRate[from] / cnyRate[to]

test('platform identification requires strong reusable-adapter evidence',()=>{
  const courseleaf=classifyCatalogPlatform('https://catalog.example.edu/programs/computer-science-bs/','<link href="/css/courseleaf.css"><script src="/js/lfjs.js"></script>')
  assert.equal(courseleaf.family,'courseleaf')
  assert.equal(courseleaf.status,'adapter-ready')
  assert.equal(courseleaf.reusableAdapter,'courseleaf-programs-catalog')
  const generic=classifyCatalogPlatform('https://www.example.edu/programs/computer-science','<html><h1>Computer Science</h1></html>')
  assert.equal(generic.status,'review-required')
  assert.equal(generic.reusableAdapter,null)
  const drupalExact=classifyCatalogPlatform('https://www.example.edu/undergraduate-programs/economics','<html><script type="application/json" data-drupal-selector="drupal-settings-json"></script><img src="/sites/default/files/photo.jpg"><form class="views-exposed-form">Program search</form></html>')
  assert.equal(drupalExact.family,'drupal-study-finder')
  assert.equal(drupalExact.status,'review-required')
  assert.equal(drupalExact.reusableAdapter,null)
  const drupalDirectory=classifyCatalogPlatform('https://www.example.edu/education/bachelors/overview','<html><script type="application/json" data-drupal-selector="drupal-settings-json"></script><img src="/sites/default/files/photo.jpg"><form class="views-exposed-form">Search for a programme</form><h2>28 results</h2></html>')
  assert.equal(drupalDirectory.status,'adapter-ready')
  assert.equal(drupalDirectory.reusableAdapter,'drupal-study-finder')
})

test('official data retries only transient HTTP failures',()=>{
  for(const status of [408,425,429,500,502,503,504])assert.equal(isRetryableOfficialStatus(status),true)
  for(const status of [400,401,403,404,409,422])assert.equal(isRetryableOfficialStatus(status),false)
})

test('parallel catalog facets still reconcile overlapping exact program URLs once',()=>{
  const current=(courseType:string)=>({AccreditationStatus:['current'],CourseTypes:[courseType]})
  const result=reconcileSwinburneCourseQueries([
    {courseType:'bachelor degree',total:2,rows:[
      {title:'Bachelor of Arts',liveUrl:'https://www.swinburne.edu.au/course/bachelor-of-arts/',listMetadata:current('bachelor degree')},
      {title:'Bachelor of Design',liveUrl:'https://www.swinburne.edu.au/course/bachelor-of-design/',listMetadata:current('bachelor degree')},
    ]},
    {courseType:'double degree',total:1,rows:[
      {title:'Bachelor of Arts',liveUrl:'https://www.swinburne.edu.au/course/bachelor-of-arts/',listMetadata:current('double degree')},
    ]},
  ])
  assert.equal(result.rows.length,2)
  assert.deepEqual(result.queryCounts,{'bachelor degree':2,'double degree':1})
  assert.deepEqual(result.rows.find(([url])=>url.endsWith('/bachelor-of-arts'))?.[1].listMetadata?.CourseTypes,['bachelor degree','double degree'])
})

test('Swinburne local and international audience mirrors share one exact project identity',()=>{
  assert.equal(canonicalSwinburneProgramUrl('https://www.swinburne.edu.au/course/undergraduate/bachelor-of-media-and-communication/social-media/?student_type=international'),'https://www.swinburne.edu.au/course/undergraduate/bachelor-of-media-and-communication/social-media')
})

test('UNSW browser evidence requires every official row and preserves campus-distinct URLs',()=>{
  const sourceUrl='https://www.unsw.edu.au/study/find-a-degree-or-course/degree-search-results?undergraduate=true'
  const records=Array.from({length:11},(_,index)=>({officialName:index===0?'Bachelor of Data Science and Decisions':index===1?'Bachelor of Data Science and Decisions':'Bachelor of Example '+index,programUrl:`https://www.unsw.edu.au/study/undergraduate/${index===0?'bachelor-of-data-science-and-decisions':index===1?'bachelor-of-data-science-and-decisions-bengaluru':`bachelor-of-example-${index}`}?undergraduate=true`,page:index<10?1:2}))
  const rows=reconcileUnswBrowserCatalog({sourceUrl,endpoint:'https://unsw-search.funnelback.squiz.cloud/s/search.html',query:{},officialTotal:11,checkedAt:'2026-07-29',pages:2,records})
  assert.equal(rows.length,11)
  assert.notEqual(rows[0].programUrl,rows[1].programUrl)
  assert.equal(canonicalUnswProgramUrl('https://www.unsw.edu.au/study/undergraduate/test?undergraduate=true'),'https://www.unsw.edu.au/study/undergraduate/test')
  assert.equal(canonicalUnswProgramName('Bachelor of Advanced Computer Science (Honours) | UNSW Sydney'),'Bachelor of Advanced Computer Science (Honours)')
})

test('Flinders official group reconciliation preserves online and on-campus course identities',()=>{
  const headings=['Undergraduate','Majors','Honours','Graduate','Postgraduate','Higher degree by research']
  const groups=headings.map((heading,index)=>({heading,items:Array.from({length:index===0?395:1},(_,item)=>({title:`${heading} ${item}`,url:`https://${item===0&&index===0?'flinders.edu.au':'www.flinders.edu.au'}/study/courses/${heading.toLowerCase().replace(/ /g,'-')}-${item}`}))}))
  const result=reconcileFlindersCourseGroups({sourceUrl:'https://www.flinders.edu.au/study/courses',checkedAt:'2026-07-29',groups})
  assert.equal(result.discoveredCount,400)
  assert.equal(canonicalFlindersProgramUrl('https://flinders.edu.au/study/courses/test/'),'https://www.flinders.edu.au/study/courses/test')
  assert.equal(flindersUndergraduateIdentityType('Major in Film and Television'),'Undergraduate major')
  assert.equal(flindersUndergraduateIdentityType('TESOL (Teaching English to Speakers of Other Languages)'),'Undergraduate major')
  assert.equal(flindersUndergraduateIdentityType('Bachelor of Media and Communication'),'Bachelor degree')
  assert.equal(flindersUndergraduateIdentityType('Diploma in Arts'),null)
})

test('UNBC dual official directory views must agree on degree, program, campus and URL',()=>{
  const html=`<div class="view-program-landing-pages"><span class="grid-table--row"><span class="program"><a href="/programs-and-admissions/undergraduate/programs/media-studies">Media Studies</a></span><span class="degree">Bachelor of Arts (BA)</span><span class="campus">Prince George campus</span></span></div>`
  const rows=parseUnbcProgramDirectory(html,'https://www.unbc.ca/programs-and-admissions/undergraduate/programs')
  assert.deepEqual(rows,[{officialName:'Media Studies',degreeType:'Bachelor of Arts (BA)',campus:'Prince George campus',programUrl:'https://www.unbc.ca/programs-and-admissions/undergraduate/programs/media-studies'}])
  const expanded=Array.from({length:40},(_,index)=>({...rows[0],officialName:`Media Studies ${index}`}))
  assert.equal(reconcileUnbcDirectoryViews(expanded,[...expanded].reverse()).length,40)
  assert.throws(()=>reconcileUnbcDirectoryViews(expanded,expanded.slice(1)),/collapsed|disagree/)
})

test('Harvard concentration parser requires the live result denominator and exact accordion targets',()=>{
  const row=(index:number)=>`<li class="c-accordion-item views-row"><button data-targetid="${index}"><span class="title"><span>Concentration ${index}</span></span><span class="degrees"><span class="degree-1">B.A.</span>${index===1?'<span class="degree-2">B.S.</span>':''}</span></button><div id="${index}"><span class="division">Sciences</span></div></li>`
  const html=`<span class="results"><strong>49</strong> Results Based on Your Selection</span>${Array.from({length:49},(_,index)=>row(index+1)).join('')}`
  const rows=parseHarvardConcentrations(html,'https://college.harvard.edu/academics/liberal-arts-sciences/concentrations')
  assert.equal(rows.length,49)
  assert.equal(rows[0].degreeType,'B.A. / B.S.')
  assert.equal(rows[0].programUrl,'https://college.harvard.edu/academics/liberal-arts-sciences/concentrations#1')
  assert.throws(()=>parseHarvardConcentrations(html.replace('<strong>49</strong>','<strong>50</strong>'),'https://college.harvard.edu/academics/liberal-arts-sciences/concentrations'),/denominator changed/)
})

test('Audencia parser is scoped to every card in the official Bachelor Programs section',()=>{
  const card=(name:string,path:string)=>`<div class="Card -columnImage"><div class="Card-inner"><div class="Card-content"><h3 class="Card-title">${name}</h3><div class="Card-actions"><a href="${path}"><span>Discover</span></a></div></div></div></div>`
  const html=`<div class="TitleBlock-title">Our <mark>Bachelor Programs</mark></div><div class="ColumnTextImageBlock">${card('Bachelor In Management','/en/our-programs/bachelor-in-management/overview')}${card('Global BBA','/en/our-programs/global-bba/overview')}</div><div class="SectionBlock">After</div>`
  assert.deepEqual(parseAudenciaUndergraduateCards(html,'https://www.audencia.com/en/our-programs/undergraduate'),[
    {officialName:'Bachelor In Management',programUrl:'https://www.audencia.com/en/our-programs/bachelor-in-management/overview'},
    {officialName:'Global BBA',programUrl:'https://www.audencia.com/en/our-programs/global-bba/overview'},
  ])
})

test('Gaokao uses a natural Chinese label while preserving its canonical internal value', () => {
  const curriculumQuestion = questions.find(question => question.field === 'curriculum')!
  const gaokao = curriculumQuestion.choices.find(choice => choice.value === 'Mainland Gaokao')!
  assert.equal(gaokao.label['zh-CN'], '高考')
  assert.equal(gaokao.label['zh-TW'], '高考')
  assert.equal(curriculumLabel(gaokao.value, 'zh-CN'), '高考')
  assert.doesNotMatch(curriculumLabel(gaokao.value, 'zh-CN'), /Gaokao|Mainland/i)
})

test('an activity mentioning a Hong Kong school does not change destination intent',()=>{
  const profile=updateProfileField(createProfile(),'countries',['United States','United Kingdom','Japan'])
  const question=questions.find(item=>item.field==='activityEvidence')!
  const result=parseAnswer(profile,question,'香港国际学校赛艇校队，持续 2 年，参加校际四人艇比赛并进入决赛。',[],'zh-CN')
  assert.deepEqual(result.profile.countries.value,['United States','United Kingdom','Japan'])
  assert.equal(result.profile.activityEvidence.value?.some(item=>/\u8d5b\u8247/.test(item.rawEvidence)),true)
})

test('dentistry free text preserves the exact professional direction',()=>{
  const profile=createProfile()
  const question={id:'major-confirm-test',stage:'major' as const,field:'proposedMajors' as const,kind:'multi' as const,priority:100,prompt:{'zh-CN':'','zh-TW':'',en:''},choices:[]}
  const result=parseAnswer(profile,question,'想学牙医，优先 Dentistry / Dental Surgery；美国则考虑 pre-dental 后申请 DDS/DMD。',[],'zh-CN')
  assert.deepEqual(result.profile.proposedMajors.value,['Dentistry / Dental Surgery'])
  assert.equal(result.profile.majorInterests.value?.includes('lifescience'),true)
})

test('unlisted exact majors are preserved generically instead of depending on a hard-coded subject dictionary',()=>{
  const question=questions.find(item=>item.field==='majorInterests')!
  const quantum=parseAnswer(createProfile(),question,'我想学量子工程专业',[],'zh-CN')
  const actuarial=parseAnswer(createProfile(),question,'我想学精算',[],'zh-CN')
  assert.deepEqual(quantum.profile.proposedMajors.value,['量子工程'])
  assert.deepEqual(actuarial.profile.proposedMajors.value,['精算'])
})

test('rowing and fencing evidence is recognized as sport rather than a destination or generic competition',()=>{
  const profile=updateProfileField(createProfile(),'countries',['United States','United Kingdom','Japan','Hong Kong'])
  const question=questions.find(item=>item.field==='activityEvidence')!
  const result=parseAnswer(profile,question,'赛艇校队持续 2 年并进入四人艇决赛；击剑训练持续 3 年，参加香港青少年地区赛。',[],'zh-CN')
  assert.equal(result.profile.activityEvidence.value?.length,2)
  assert.equal(result.profile.activityEvidence.value?.every(item=>item.type==='sport'),true)
  assert.deepEqual(result.profile.countries.value,['United States','United Kingdom','Japan','Hong Kong'])
})

test('program search bounds full evidence loading to relevant dentistry schools in every selected destination',()=>{
  let profile=createProfile()
  profile=updateProfileField(profile,'countries',['United States','United Kingdom','Japan','Hong Kong'])
  profile=updateProfileField(profile,'majorInterests',['lifescience'])
  profile=updateProfileField(profile,'proposedMajors',['Dentistry / Dental Surgery'])
  const ids=evidenceSchoolIdsForProfile(profile)
  assert.equal(ids.length<=48,true)
  assert.equal(ids.length>=36,true)
  assert.equal(ids.length<allSchools.filter(school=>['United States','United Kingdom','Japan','Hong Kong'].includes(school.country)).length,true)
  for(const country of ['United States','United Kingdom','Japan','Hong Kong'])assert.equal(ids.some(id=>allSchools.find(school=>school.id===id)?.country===country),true)
})

test('an untaken subject and the number of allowed HL courses do not become a subject score',()=>{
  const results=parseSubjectResults('数学 92；物理 90；心理学尚未正式修读。学校最终只允许选择 3 门 HL。')
  assert.equal(results.some(item=>item.subject==='Psychology'),false)
})

test('teacher assessment mentioning research ability does not create activity evidence',()=>{
  const profile=createProfile()
  const question=questions.find(item=>item.field==='teacherAssessment')!
  const result=parseAnswer(profile,question,'老师认为学生的研究能力较强，但需要提升长篇分析写作。',[],'zh-CN')
  assert.equal(result.profile.activityEvidence.status,'unknown')
  assert.deepEqual(result.profile.activityEvidence.value,null)
})

test('Hong Kong institutions show China context without changing the canonical application region', () => {
  const hku=allSchools.find(school=>school.id==='hku')!
  const lingnan=allSchools.find(school=>school.name==='Lingnan University')!
  const cityu=allSchools.find(school=>school.country==='Hong Kong'&&school.city==='Hong Kong')!
  assert.equal(hku.country,'Hong Kong')
  assert.equal(schoolLocationLabel(hku,'zh-CN'),'香港 · 中国')
  assert.equal(schoolLocationLabel(lingnan,'zh-TW'),'屯門 · 香港 · 中國')
  assert.equal(schoolLocationLabel(lingnan,'en'),'Tuen Mun · Hong Kong · China')
  assert.equal(schoolLocationLabel(cityu,'en'),'Hong Kong · China')
  assert.doesNotMatch(schoolLocationLabel(cityu,'en'),/Hong Kong · Hong Kong/)
})

test('every Hong Kong institution location includes China exactly once in all locales',()=>{
  for(const school of allSchools.filter(item=>item.country==='Hong Kong')){
    assert.equal((schoolLocationLabel(school,'zh-CN').match(/中国/g)||[]).length,1)
    assert.equal((schoolLocationLabel(school,'zh-TW').match(/中國/g)||[]).length,1)
    assert.equal((schoolLocationLabel(school,'en').match(/China/g)||[]).length,1)
    assert.doesNotMatch(schoolLocationLabel(school,'en'),/Hong Kong · Hong Kong/)
  }
})

test('exchange-rate refresh uses the current versioned Frankfurter endpoint', () => {
  assert.equal(frankfurterRatesUrl, 'https://api.frankfurter.dev/v1/latest?from=EUR&to=USD,GBP,CAD,AUD,CNY,HKD,SGD,CHF,SEK,NOK,DKK,BRL,JPY,AED')
})

const set = (profile: StudentProfile, field: ProfileField, value: unknown, evidence = String(value)) => updateProfileField(profile, field, value as never, 'confirmed', { rawEvidence: evidence, confidence: .92, source: 'free-text' })

const completeProfile = (countries: string[], excludedCountries: string[] = ['none'], subject: 'computing' | 'media' = 'computing') => {
  let profile = createProfile()
  const values: Partial<Record<ProfileField, unknown>> = {
    grade: 'Grade 11', entryYear: 2027, curriculum: 'IB', academicScore: 'IB predicted 37',
    subjects: ['math', 'physics', 'cs'], academicTrend: 'up', courseRigor: ['advanced-math', 'advanced-science', 'cs-course'],
    subjectPerformance: 'all-strong', subjectResults:[{subject:'Mathematics',result:'6',scale:'IB 1–7',level:'HL',status:'predicted',rawEvidence:'Mathematics AA HL 6 predicted',confidence:.94},{subject:'Physics',result:'6',scale:'IB 1–7',level:'HL',status:'predicted',rawEvidence:'Physics HL 6 predicted',confidence:.94},{subject:'Computer Science',result:'6',scale:'IB 1–7',level:'HL',status:'predicted',rawEvidence:'Computer Science HL 6 predicted',confidence:.94}], assessmentConfidence: 'predicted', englishTest: { name: 'IELTS', overall: 7 },
    academicEvidence: ['transcript', 'predicted', 'teacher-comment'], teacherAssessment: 'Teacher reports strong quantitative reasoning, reliable independent work and a sustainable current course load.', counselorAssessment:'none',
    englishDetails: 'writing', highlights: ['research', 'leadership'], activityDetails: 'sustained-output',
    activityEvidence: [{ id:'media-evidence', type:'portfolio', officialName:'Student media campaign', scope:'school', duration:'9 months', role:'producer', outputs:['audience-impact'], subjectTags:[subject==='media'?'media':'computing'], rawEvidence:'Student media campaign, producer, 9 months', confidence:.9 }],
    residency: 'eastasia', residencyStatus: 'international', budget: { amount: 700000, currency: 'CNY', period: 'year', includesLiving: true },
    budgetScope: 'all-in', budgetFlexibility: 'hard', fundingPlan: ['family'], scholarshipNeed: 'bonus', postStudyGoal: 'work',
    priorities: ['majorfit', 'employment', 'cost'], priorityTradeoffs: 'fit', majorStatus: 'options',
    majorInterests: subject === 'media' ? ['creative'] : ['engineering', 'computing'], proposedMajors: subject === 'media' ? ['Communication / Media'] : ['Computer Science'], careerInterests: subject === 'media' ? ['creative-industry'] : ['technology', 'engineering-industry'], majorConstraints: ['none'],
    workStyle: subject === 'media' ? 'people' : 'systems', skillComfort: subject === 'media' ? ['writing', 'presentation', 'team'] : ['math', 'coding', 'team'], learningStyle: ['project', 'coop'], learningConstraints: ['none'],
    environment: ['metro', 'industry', 'diverse'], countries, countryReasons: ['academic', 'employment'], excludedCountries,
    locationConstraints: ['none'], schoolPreferences: ['research', 'coop', 'career'], targetInstitutions:['none'], riskLevel: 'balanced', alternatePathways: ['none'],
    timeline: 'testing', applicationReadiness: ['transcript', 'activities'], decisionConcerns: ['cost', 'employment'],
  }
  for (const [field, value] of Object.entries(values)) profile = set(profile, field as ProfileField, value)
  return profile
}

const earlyYearsProfile = (curriculum: 'IB' | 'A-Level' = 'IB') => {
  let profile = completeProfile(['United Kingdom', 'United States', 'Japan', 'Singapore'], ['none'], 'computing')
  profile = set(profile, 'grade', 'Grade 10')
  profile = set(profile, 'entryYear', 2029)
  profile = set(profile, 'curriculum', curriculum)
  profile = set(profile, 'nextCurriculum', curriculum)
  profile = set(profile, 'nextYearCourseOptions', curriculum === 'IB'
    ? ['math-aa-hl', 'physics', 'computer-science', 'economics', 'literature']
    : ['alevel-math', 'alevel-further-math', 'physics', 'computer-science'])
  profile = set(profile, 'nextYearCourseEvidence', curriculum === 'IB'
    ? 'Mathematics 92; teacher supports HL. Physics 88; school placement threshold is 85.'
    : 'Mathematics A; teacher supports Further Mathematics if the current workload remains stable.')
  profile = set(profile, 'courseWorkloadPreference', 'balanced-rigor')
  profile = set(profile, 'subjectResults', curriculum === 'IB'
    ? [{subject:'Mathematics',result:'6',scale:'IB 1–7',level:'HL',status:'predicted',rawEvidence:'Mathematics AA HL 6 predicted',confidence:.94},{subject:'Physics',result:'6',scale:'IB 1–7',level:'HL',status:'official',rawEvidence:'Physics HL 6 official',confidence:.94}]
    : [{subject:'Mathematics',result:'A',scale:'letter-grade',level:'AS',status:'official',rawEvidence:'Mathematics AS A official',confidence:.94}])
  profile = set(profile, 'activityCapacity', 'moderate')
  profile = set(profile, 'activityAccess', ['school-mentor', 'team-access', 'online-only'])
  profile = set(profile, 'standardizedTests', [{ name: 'SAT', estimated: true }])
  profile = set(profile, 'testPlan', 'planning')
  return profile
}

const dentistryProfile = (grade = 'Grade 9') => {
  let profile = completeProfile(['United States', 'United Kingdom', 'Hong Kong', 'Japan'], ['Canada', 'Australia', 'Singapore', 'Europe'], 'computing')
  profile = set(profile, 'grade', grade)
  profile = set(profile, 'entryYear', grade === 'Grade 9' ? 2030 : 2027)
  profile = set(profile, 'curriculum', 'IB')
  profile = set(profile, 'academicScore', grade === 'Grade 9' ? 'Current school average 89-92; no IB prediction yet' : 'IB predicted 37')
  profile = set(profile, 'subjects', ['math', 'biology', 'chemistry'])
  profile = set(profile, 'courseRigor', ['advanced-math', 'advanced-science'])
  profile = set(profile, 'subjectResults', [
    {subject:'Biology',result:'93',scale:'percentage',level:'school',status:'official',rawEvidence:'Biology 93 official',confidence:.94},
    {subject:'Chemistry',result:'91',scale:'percentage',level:'school',status:'official',rawEvidence:'Chemistry 91 official',confidence:.94},
    {subject:'Mathematics',result:'90',scale:'percentage',level:'school',status:'official',rawEvidence:'Mathematics 90 official',confidence:.94},
  ])
  profile = set(profile, 'assessmentConfidence', 'official')
  profile = set(profile, 'majorInterests', ['lifescience'])
  profile = set(profile, 'proposedMajors', ['Dentistry / Dental Surgery'])
  profile = set(profile, 'careerInterests', ['healthcare'])
  profile = set(profile, 'majorConstraints', ['accreditation'])
  profile = set(profile, 'budget', { amount: 800000, currency: 'CNY', period: 'year', includesLiving: true })
  profile = set(profile, 'budgetFlexibility', 'ten')
  profile = set(profile, 'riskLevel', 'balanced')
  profile = set(profile, 'standardizedTests', [{ name: 'SAT', estimated: true }])
  profile = set(profile, 'testPlan', 'planning')
  if(['Grade 9','Grade 10'].includes(grade)){
    profile = set(profile, 'nextCurriculum', 'IB')
    profile = set(profile, 'nextYearCourseOptions', ['math-aa-hl', 'ib-biology-hl', 'ib-chemistry-hl'])
    profile = set(profile, 'nextYearCourseEvidence', 'Biology 93, Chemistry 91, Mathematics 90; teachers support Biology and Chemistry HL.')
    profile = set(profile, 'courseWorkloadPreference', 'balanced-rigor')
    profile = set(profile, 'activityCapacity', 'moderate')
    profile = set(profile, 'activityAccess', ['school-mentor', 'community-partner', 'team-access'])
  }
  return profile
}

const qualityPersonas = () => {
  const strongStem = set(set(set(set(set(completeProfile(['United States','Canada','Singapore'],['none'],'computing'),'academicScore','IB predicted 40'),'proposedMajors',['Computer Science and Artificial Intelligence']),'priorityTradeoffs','brand'),'standardizedTests',[{name:'SAT',overall:1510,estimated:false}]),'testPlan','completed')

  let earlyExplorer=earlyYearsProfile('A-Level')
  earlyExplorer=set(earlyExplorer,'majorStatus','options')
  earlyExplorer=set(earlyExplorer,'proposedMajors',['Computer Science','Engineering'])
  earlyExplorer=set(earlyExplorer,'assessmentConfidence','estimate')

  let costBound=completeProfile(['Australia'],['United Kingdom'],'media')
  costBound=set(costBound,'academicScore','al3')
  costBound=set(costBound,'curriculum','A-Level')
  costBound=set(costBound,'assessmentConfidence','rough')
  costBound=set(costBound,'budget',{amount:450000,currency:'CNY',period:'total',includesLiving:true})
  costBound=set(costBound,'budgetFlexibility','hard')
  costBound=set(costBound,'scholarshipNeed','required')
  costBound=set(costBound,'riskLevel','conservative')
  costBound=set(costBound,'proposedMajors',['Digital and Social Media'])

  let professional=dentistryProfile('Grade 11')
  professional=set(professional,'scholarshipNeed','required')
  professional=set(professional,'riskLevel','balanced')

  let noOfficialEnglish=completeProfile(['Australia'],['none'],'media')
  noOfficialEnglish=set(noOfficialEnglish,'englishTest',{name:'English test',estimated:true})
  noOfficialEnglish=set(noOfficialEnglish,'proposedMajors',['Communication / Media'])

  let otherCurriculum=completeProfile(['Canada','Europe'],['none'],'computing')
  otherCurriculum=set(otherCurriculum,'curriculum','Mainland Gaokao')
  otherCurriculum=set(otherCurriculum,'academicScore','Top 15%')
  otherCurriculum=set(otherCurriculum,'assessmentConfidence','official')
  otherCurriculum=set(otherCurriculum,'priorityTradeoffs','cost')
  otherCurriculum=set(otherCurriculum,'proposedMajors',['Computer Science'])

  return [strongStem,earlyExplorer,costBound,professional,noOfficialEnglish,otherCurriculum]
}

test('diverse student personas pass the report truth and consistency gate',()=>{
  for(const [personaIndex,profile] of qualityPersonas().entries()){
    assert.equal(reportReadiness(profile).ready,true,`${profile.curriculum.value} / ${profile.grade.value}`)
    const report=engine.generateReport(profile,'en','CNY',convert)
    assert.deepEqual(auditPlanningReport(report),[])
    assert.ok(report.diagnosis.summary.length>80)
    assert.ok(report.timeline.length>0)
    assert.equal(report.countryStrategy.length,new Set(profile.countries.value).size)
    assert.equal(report.markdown.includes('[object Object]'),false)
    assert.equal(report.markdown.includes('undefined'),false,`persona ${personaIndex}: ${report.markdown.match(/.{0,80}undefined.{0,80}/g)?.join(' || ')}`)
  }
})

test('counselor workflow and application materials mention only selected destinations',()=>{
  let profile=qualityPersonas()[0]
  profile=set(profile,'excludedCountries',['United Kingdom','Japan','Australia','Hong Kong','Europe'])
  const report=engine.generateReport(profile,'zh-CN','CNY',convert)
  const workflowText=[...report.gradeSpecificPlan.counselorChecks,...report.timeline.flatMap(item=>[item.title,item.action,...(item.deliverables||[])])].join(' ')
  assert.match(workflowText,/美国|加拿大|新加坡/)
  assert.doesNotMatch(workflowText,/英国|日本|UCAS|EJU/)
  assert.deepEqual(auditPlanningReport(report),[])
})

test('provisional results never create a reassuring academic or English claim',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'curriculum','A-Level')
  profile=set(profile,'academicScore','al3')
  profile=set(profile,'assessmentConfidence','rough')
  profile=set(profile,'englishTest',{name:'English test',estimated:true})
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.recommendations.length>0)
  assert.ok(report.recommendations.every(item=>item.eligibility.academic!=='comfortable'))
  assert.ok(report.recommendations.every(item=>item.eligibility.english==='unverified'))
})

test('English eligibility requires the matching official test and every published component',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'proposedMajors',['Digital and Social Media'])
  profile=set(profile,'englishTest',{name:'IELTS Academic',overall:7,reading:7,writing:5.5,listening:7,speaking:7})
  const componentGap=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(componentGap.recommendations.length>0)
  assert.ok(componentGap.recommendations.every(item=>item.eligibility.english==='gap'))

  profile=set(profile,'englishTest',{name:'IELTS Academic',overall:7,reading:6.5,writing:6,listening:7,speaking:6.5})
  const complete=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(complete.recommendations.every(item=>item.eligibility.english==='met'))

  profile=set(profile,'englishTest',{name:'TOEFL',overall:100,reading:25,writing:25,listening:25,speaking:25})
  const wrongTest=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(wrongTest.recommendations.every(item=>item.eligibility.english==='unverified'))
})

test('unverified prerequisites cannot produce safer or academically comfortable claims',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'proposedMajors',['Digital and Social Media'])
  profile=set(profile,'englishTest',{name:'IELTS Academic',overall:7,reading:7,writing:7,listening:7,speaking:7})
  profile=set(profile,'subjects',['arts','media'])
  profile=set(profile,'subjectResults',[{subject:'Visual Arts',result:'7',scale:'IB 1–7',level:'HL',status:'predicted',rawEvidence:'Visual Arts HL 7 predicted',confidence:.94}])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const qut=report.recommendations.find(item=>item.programRecord?.id==='qut-communication-media-industries')
  assert.ok(qut)
  assert.notEqual(qut.tier,'safety')
  assert.equal(qut.eligibility.academic,'uncertain')
  assert.ok(qut.risks.some(risk=>/Prerequisites to verify/.test(risk)))
})

test('scholarship-only flexibility does not relabel an otherwise unaffordable program',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'proposedMajors',['Digital and Social Media'])
  profile=set(profile,'budget',{amount:100000,currency:'CNY',period:'year',includesLiving:true})
  profile=set(profile,'budgetFlexibility','scholarship-only')
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.recommendations.length>0)
  assert.ok(report.recommendations.every(item=>item.budgetStatus==='over'))
})

test('total-program family budgets are annualized before feasibility labels',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'budget',{amount:450000,currency:'CNY',period:'total',includesLiving:true})
  profile=set(profile,'budgetFlexibility','hard')
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.recommendations.length>0)
  assert.ok(report.recommendations.every(item=>item.budgetStatus==='over'))
})

test('stored A-Level choice ids retain their real academic band',()=>{
  let strong=completeProfile(['Australia'],['none'],'media')
  strong=set(strong,'curriculum','A-Level')
  strong=set(strong,'academicScore','al1')
  const strongReport=engine.generateReport(strong,'en','CNY',convert)
  const developing=set(strong,'academicScore','al4')
  const developingReport=engine.generateReport(developing,'en','CNY',convert)
  assert.ok(strongReport.recommendations.some(item=>item.tier!=='reach'))
  assert.ok(developingReport.recommendations.filter(item=>item.tier==='reach').length>strongReport.recommendations.filter(item=>item.tier==='reach').length)
  assert.match(strongReport.diagnosis.summary,/A\*A\*A/)
  assert.match(developingReport.diagnosis.summary,/BBB/)
})

test('free text extracts target and excluded countries even when answering another question', () => {
  const gradeQuestion = questions.find(question => question.field === 'grade')!
  const result = parseAnswer(createProfile(), gradeQuestion, '我现在高二，只考虑澳洲，不考虑英国', [], 'zh-CN')
  assert.deepEqual(result.profile.countries.value, ['Australia'])
  assert.deepEqual(result.profile.excludedCountries.value, ['United Kingdom'])
  assert.equal(result.profile.grade.status, 'confirmed')
})

test('Chinese grade names and country-grouped target schools are normalized for planning',()=>{
  const gradeQuestion=questions.find(question=>question.field==='grade')!
  const grade=parseAnswer(createProfile(),gradeQuestion,'我现在高二',[],'zh-CN')
  assert.equal(grade.profile.grade.value,'Grade 11')
  const targetQuestion=questions.find(question=>question.field==='targetInstitutions')!
  const targets=parseAnswer(createProfile(),targetQuestion,'美国：Harvard University\n英国：University of Oxford\n新加坡：National University of Singapore\n日本：The University of Tokyo',[],'zh-CN')
  assert.deepEqual(targets.profile.targetInstitutions.value,['Harvard University','University of Oxford','National University of Singapore','The University of Tokyo'])
})

test('Japan is selectable and parsed as a first-class destination', () => {
  const gradeQuestion = questions.find(question => question.field === 'grade')!
  const result = parseAnswer(createProfile(), gradeQuestion, '我希望重点考虑日本，也可以看看新加坡。', [], 'zh-CN')
  assert.deepEqual(result.profile.countries.value, ['Japan', 'Singapore'])
  const destinationQuestion = questions.find(question => question.field === 'countries')!
  assert.ok(destinationQuestion.choices.some(choice => choice.value === 'Japan' && choice.label['zh-CN'] === '日本'))
  assert.ok(catalogNames.Japan.includes('The University of Tokyo'))
  assert.ok(catalogNames.Japan.includes('Tokyo University of the Arts'))
})

test('traditional Chinese and English negation keep excluded destinations out of targets', () => {
  const gradeQuestion = questions.find(question => question.field === 'grade')!
  const traditional = parseAnswer(createProfile(), gradeQuestion, '我現在高二，只考慮澳洲，不考慮英國，想學工程或計算機', [], 'zh-TW')
  assert.deepEqual(traditional.profile.countries.value, ['Australia'])
  assert.deepEqual(traditional.profile.excludedCountries.value, ['United Kingdom'])
  assert.deepEqual(traditional.profile.majorInterests.value, ['engineering', 'computing'])
  const english = parseAnswer(createProfile(), gradeQuestion, 'Grade 11. Australia is my first choice; do not consider the UK.', [], 'en')
  assert.deepEqual(english.profile.countries.value, ['Australia'])
  assert.deepEqual(english.profile.excludedCountries.value, ['United Kingdom'])
})

test('budget parsing preserves currency and scope without inventing defaults', () => {
  const budgetQuestion = questions.find(question => question.field === 'budget')!
  const parsed = parseAnswer(createProfile(), budgetQuestion, '每年预算 30 万澳元，不包含住宿', [], 'zh-CN')
  assert.deepEqual(parsed.profile.budget.value, { amount: 300000, currency: 'AUD', period: 'year', includesLiving: false })
  const unknown = parseAnswer(createProfile(), budgetQuestion, '还没想好', [], 'zh-CN')
  assert.equal(unknown.profile.budget.value, null)
  assert.equal(unknown.profile.budget.status, 'unknown')
})

test('bare budget amounts are never assigned a locale currency and trigger a budget clarification', () => {
  const budgetQuestion = questions.find(question => question.field === 'budget')!
  const parsed = parseAnswer(createProfile(), budgetQuestion, '一年40万', [], 'zh-CN')
  assert.equal(parsed.profile.budget.value, null)
  assert.ok(parsed.unresolved.includes('budget_currency'))
  assert.equal(clarificationQuestionFor(parsed.unresolved, 'zh-CN')?.field, 'budget')
  assert.match(clarificationFor(parsed.unresolved, 'zh-CN') || '', /币种/)
})

test('an existing confirmed currency may be reused only when the user edits the same budget', () => {
  const budgetQuestion = questions.find(question => question.field === 'budget')!
  let profile = updateProfileField(createProfile(), 'budget', { amount: 300000, currency: 'HKD', period: 'year', includesLiving: true }, 'confirmed')
  profile = parseAnswer(profile, budgetQuestion, '改成每年40万，包含生活费', [], 'zh-CN').profile
  assert.deepEqual(profile.budget.value, { amount: 400000, currency: 'HKD', period: 'year', includesLiving: true })

  const gradeQuestion = questions.find(question => question.field === 'grade')!
  const crossIntent = parseAnswer(profile, gradeQuestion, 'Grade 11；每年预算50万，包含学费和生活费', [], 'zh-CN')
  assert.deepEqual(crossIntent.profile.budget.value, profile.budget.value)
  assert.ok(crossIntent.unresolved.includes('budget_currency'))
})

test('a clarification answer completes the ambiguous budget before the interview advances', () => {
  const budgetQuestion = questions.find(question => question.field === 'budget')!
  const first = parseAnswer(createProfile(), budgetQuestion, '40万', [], 'zh-CN')
  const clarification = clarificationQuestionFor(first.unresolved, 'zh-CN')!
  const resolved = parseAnswer(first.profile, clarification, '每年40万港币，包含学费、住宿和生活费', [], 'zh-CN')
  assert.deepEqual(resolved.profile.budget.value, { amount: 400000, currency: 'HKD', period: 'year', includesLiving: true })
  assert.deepEqual(resolved.unresolved, [])
})

test('cross-intent budgets require currency period and scope before storage', () => {
  const gradeQuestion = questions.find(question => question.field === 'grade')!
  const parsed = parseAnswer(createProfile(), gradeQuestion, '我读 Grade 10，预算40万美元', [], 'zh-CN')
  assert.equal(parsed.profile.grade.value, 'Grade 10')
  assert.equal(parsed.profile.budget.value, null)
  assert.ok(parsed.unresolved.includes('budget_period'))
  assert.ok(parsed.unresolved.includes('budget_scope'))
})

test('ambiguous score, relative year, percentage and duration are blocked instead of guessed', () => {
  const scoreQuestion = questions.find(question => question.field === 'academicScore')!
  const score = parseAnswer(createProfile(), scoreQuestion, '40分', [], 'zh-CN')
  assert.equal(score.profile.academicScore.value, null)
  assert.ok(score.unresolved.includes('score_scale'))
  assert.ok(score.unresolved.includes('score_status'))

  const yearQuestion = questions.find(question => question.field === 'entryYear')!
  const year = parseAnswer(createProfile(), yearQuestion, '明年申请', [], 'zh-CN')
  assert.equal(year.profile.entryYear.value, null)
  assert.ok(year.unresolved.includes('year_context'))

  const gradeQuestion = questions.find(question => question.field === 'grade')!
  assert.ok(parseAnswer(createProfile(), gradeQuestion, '我提高了10%', [], 'zh-CN').unresolved.includes('percentage_basis'))

  const activityQuestion = questions.find(question => question.field === 'activityEvidence')!
  const duration = parseAnswer(createProfile(), activityQuestion, '我参加机器人社团做了6', [], 'zh-CN')
  assert.equal(duration.profile.activityEvidence.value, null)
  assert.ok(duration.unresolved.includes('duration_unit'))
})

test('relative years are resolved when the active question explicitly asks university entry year',()=>{
  const question=questions.find(item=>item.field==='entryYear')!
  const nextYear=new Date().getFullYear()+1
  const direct=parseAnswer(createProfile(),question,'明年开始',[],'zh-CN')
  assert.equal(direct.profile.entryYear.value,nextYear)
  assert.deepEqual(direct.unresolved,[])
  const correction=parseAnswer(createProfile(),question,'我说了我计划明年开始本科',[],'zh-CN')
  assert.equal(correction.profile.entryYear.value,nextYear)
})

test('country mentions in activity context do not become destination intent', () => {
  const activityQuestion = questions.find(question => question.field === 'activityEvidence')!
  const parsed = parseAnswer(createProfile(), activityQuestion, '我在澳洲参加过一次机器人比赛，持续3周。', [], 'zh-CN')
  assert.equal(parsed.profile.countries.value, null)
  assert.equal(parsed.profile.activityEvidence.value?.length, 1)
})

test('ranges and conditional scholarship budgets are not collapsed into an invented midpoint', () => {
  const budgetQuestion = questions.find(question => question.field === 'budget')!
  const range = parseAnswer(createProfile(), budgetQuestion, '每年40万到60万人民币，包含全部生活费', [], 'zh-CN')
  assert.equal(range.profile.budget.value, null)
  assert.ok(range.unresolved.includes('budget_range'))
  const conditional = parseAnswer(createProfile(), budgetQuestion, '没有奖学金每年40万人民币，有奖学金可以到60万，包含学费和生活费', [], 'zh-CN')
  assert.equal(conditional.profile.budget.value, null)
  assert.ok(conditional.unresolved.includes('budget_condition'))
})

test('spoken Chinese budget amounts and conditional flexibility are normalized', () => {
  const gradeQuestion = questions.find(question => question.field === 'grade')!
  const parsed = parseAnswer(createProfile(), gradeQuestion, '我现在初三读 IB，喜欢生物和物理；美国英国都可以，一年最好控制在四十万人民币以内，包含学费、住宿和生活费，最多可以上浮 10%。', [], 'zh-CN')
  assert.equal(parsed.profile.grade.value, 'Grade 9')
  assert.equal(parsed.profile.curriculum.value, 'IB')
  assert.deepEqual(parsed.profile.countries.value, ['United States', 'United Kingdom'])
  assert.deepEqual(parsed.profile.majorInterests.value, ['engineering', 'lifescience'])
  assert.deepEqual(parsed.profile.budget.value, { amount: 400000, currency: 'CNY', period: 'year', includesLiving: true })
  assert.equal(parsed.profile.budgetFlexibility.value, 'ten')
})

test('negated majors and subjects are not written into the profile', () => {
  const majorQuestion = questions.find(question => question.field === 'majorInterests')!
  const parsed = parseAnswer(createProfile(), majorQuestion, '不要传媒，也不想学商科；我更想学生物科学，物理也愿意继续探索。', [], 'zh-CN')
  assert.deepEqual(parsed.profile.majorInterests.value, ['engineering', 'lifescience'])
  assert.equal(parsed.profile.majorInterests.value?.includes('creative'), false)
  assert.equal(parsed.profile.majorInterests.value?.includes('business'), false)
})

test('explicit only-destination wording replaces an earlier destination pool', () => {
  let profile = createProfile()
  profile = updateProfileField(profile, 'countries', ['Australia', 'Canada'], 'confirmed')
  const question = questions.find(item => item.field === 'countries')!
  const parsed = parseAnswer(profile, question, '改一下，我现在只考虑美国和英国，不再考虑澳洲。', [], 'zh-CN')
  assert.deepEqual(parsed.profile.countries.value, ['United States', 'United Kingdom'])
  assert.deepEqual(parsed.profile.excludedCountries.value, ['Australia'])
})

test('subject-level results are parsed from Chinese free text and retained as structured evidence',()=>{
  const results=parseSubjectResults('数学 AA HL 6（预测）；物理 HL 5（正式）；英语 A SL 6')
  assert.equal(results.length,3)
  assert.deepEqual(results.map(item=>item.subject),['Mathematics','Physics','English'])
  assert.equal(results[0].status,'predicted')
  assert.equal(results[1].status,'official')
  const question=questions.find(item=>item.field==='subjectResults')!
  const parsed=parseAnswer(createProfile(),question,'Math AA HL 7 predicted; Physics HL 6 official',[],'en')
  assert.equal(parsed.profile.subjectResults.value?.length,2)
})

test('uncertain answers for every array-shaped field are stored as null', () => {
  for (const field of ['countries', 'activityEvidence', 'priorities'] as ProfileField[]) {
    const question = questions.find(item => item.field === field)!
    const parsed = parseAnswer(createProfile(), question, '暂时不确定', [], 'zh-CN')
    assert.equal(parsed.profile[field].value, null, field)
    assert.equal(parsed.profile[field].skipped, true, field)
  }
})

test('policy and data projects retain concrete report, dataset and presentation outputs', () => {
  const question = questions.find(item => item.field === 'activityEvidence')!
  const parsed = parseAnswer(
    createProfile(),
    question,
    '校内青年经济观察项目，持续 8 个月，我担任组长，完成问卷、数据报告并向校务委员会汇报；模拟联合国社团，持续 1 年，形成政策立场文件。',
    [],
    'zh-CN',
  )
  const activities = parsed.profile.activityEvidence.value || []
  assert.ok(activities.some(item => item.outputs.includes('report-document')))
  assert.ok(activities.some(item => item.outputs.includes('dataset')))
  assert.ok(activities.some(item => item.outputs.includes('presentation')))
  assert.ok(activities.some(item => item.subjectTags.includes('social')))
})

test('official application evidence exposes every exact date instead of only the first one',()=>{
  const milestones=officialMilestonesFromEvidence('Application opens 1 September 2026; priority deadline 15 November 2026; final deadline January 10, 2027.','https://example.edu/apply','2026-07-30')
  assert.deepEqual(milestones.map(item=>item.date),['1 September 2026','15 November 2026','January 10, 2027'])
  assert.ok(milestones.every(item=>item.sourceUrl==='https://example.edu/apply'&&item.checkedAt==='2026-07-30'))
})

test('a short legacy-style interview cannot become report-ready', () => {
  let profile = createProfile()
  const legacyFields: Array<[ProfileField, unknown]> = [
    ['grade', 'Grade 11'], ['entryYear', 2027], ['curriculum', 'IB'], ['academicScore', '36'], ['subjects', ['math']],
    ['englishTest', { name: 'IELTS', overall: 7 }], ['budget', { amount: 500000, currency: 'CNY', period: 'year', includesLiving: true }],
    ['postStudyGoal', 'work'], ['priorities', ['majorfit']], ['majorStatus', 'options'], ['majorInterests', ['computing']],
    ['learningStyle', ['project']], ['environment', ['metro']], ['countries', ['Australia']], ['riskLevel', 'balanced'],
  ]
  legacyFields.forEach(([field, value]) => { profile = set(profile, field, value) })
  const readiness = reportReadiness(profile)
  assert.equal(readiness.ready, false)
  assert.ok(readiness.answered < readiness.required)
  assert.ok(engine.nextQuestion(profile))
})

test('Australia-only target produces only Australian recommendations', () => {
  const report = engine.generateReport(completeProfile(['Australia'], ['none'], 'media'), 'zh-CN', 'CNY', convert)
  assert.equal(report.title, '多国联申完整规划报告')
  assert.notEqual(report.title, report.decisionSummary.headline)
  assert.doesNotMatch(report.diagnosis.summary, /核心证据完成度|深度画像覆盖|28\/28|44\/44|88%/)
  assert.match(report.diagnosis.summary, /澳大利亚/)
  assert.match(report.diagnosis.summary, /Communication \/ Media/)
  assert.ok(report.recommendations.length >= 2)
  assert.ok(report.recommendations.every(item => item.school.country === 'Australia'))
  assert.ok(report.countryStrategy.some(item => item.country === 'Australia'))
})

test('every selected destination receives coverage when reviewed data permits', () => {
  const report = engine.generateReport(completeProfile(['Australia', 'Canada']), 'en', 'CNY', convert)
  const countries = new Set(report.recommendations.map(item => item.school.country))
  assert.ok(countries.has('Australia'))
  assert.equal(countries.has('Canada'), false)
  assert.ok(report.dataGaps.some(item => item.includes('Canada')))
})

test('an excluded country never appears in the report', () => {
  const report = engine.generateReport(completeProfile(['Australia'], ['United Kingdom']), 'zh-CN', 'CNY', convert)
  assert.equal(report.recommendations.some(item => item.school.country === 'United Kingdom'), false)
  assert.equal(report.countryStrategy.some(item => item.country === 'United Kingdom'), false)
})

test('recommendations contain individualized factors, risks and evidence-aware reasons', () => {
  const report = engine.generateReport(completeProfile(['Australia'], ['none'], 'media'), 'en', 'CNY', convert)
  const recommendation = report.recommendations[0]
  assert.ok(recommendation.factors.length >= 4)
  assert.ok(recommendation.risks.length >= 1)
  assert.ok(recommendation.reasons.some(reason => reason.includes('Australia')))
  assert.match(report.markdown, /Program comparison and recommended order/)
  assert.doesNotMatch(report.markdown, /\([+-]\d+\)/)
})

test('28 of 28 core evidence is shown as 100 percent while depth remains separate', () => {
  const coverage = profileCoverage(completeProfile(['Australia'], ['none'], 'media'))
  assert.equal(coverage.coreAnswered, 28)
  assert.equal(coverage.corePercent, 100)
  assert.equal(coverage.depthAnswered, coverage.depthTotal)
})

test('Grade 9 and 10 profiles receive course advice constrained by real school options and teacher evidence', () => {
  const report = engine.generateReport(earlyYearsProfile('IB'), 'en', 'CNY', convert)
  assert.equal(report.gradeSpecificPlan.mode,'early-exploration')
  assert.match(report.gradeSpecificPlan.headline,/Grades 9–10/)
  assert.ok(report.gradeSpecificPlan.inputsUsed.some(item=>/Teacher assessment/i.test(item)))
  assert.equal(report.gradeSpecificPlan.counselorChecks.length,3)
  assert.equal(report.gradeSpecificPlan.evidenceAudit.length,5)
  assert.ok(report.gradeSpecificPlan.evidenceAudit.some(item=>item.area==='academic'&&item.status==='usable'))
  assert.match(report.gradeSpecificPlan.nextDecisionGate,/course combination|subject-validation/i)
  assert.equal(report.courseSelectionAdvice?.curriculum, 'IB')
  assert.ok(report.courseSelectionAdvice?.recommended.includes('math-aa-hl'))
  assert.ok(report.courseSelectionAdvice?.recommended.every(course => earlyYearsProfile('IB').nextYearCourseOptions.value?.includes(course)))
  assert.ok(report.courseSelectionAdvice?.rationale.some(item => /Teacher assessment/i.test(item)))
  assert.ok(report.courseSelectionAdvice?.rationale.some(item => /Mathematics 92/i.test(item)))
  assert.ok(report.courseSelectionAdvice?.courseDecisions.some(item=>item.evidenceUsed.some(value=>/Mathematics HL 6/.test(value))))
  assert.ok(report.timeline.some(item => /course|subject/i.test(`${item.title} ${item.action}`)))
  assert.ok((report.developmentOpportunities?.length || 0) >= 3)
  assert.ok(report.developmentOpportunities?.every(item => item.sourceUrl.startsWith('https://')))
  assert.ok(report.developmentOpportunities?.every(item => Boolean(item.expectedEvidence && item.accessNotes)))
  assert.ok(report.courseSelectionAdvice?.prerequisiteChecks.length)
  assert.ok(report.courseSelectionAdvice?.prerequisiteChecks.every(item => item.status !== 'verified' || Boolean(item.sourceUrl && item.checkedAt)))
  assert.equal(report.courseSelectionAdvice?.courseDecisions.length, earlyYearsProfile('IB').nextYearCourseOptions.value?.length)
  assert.ok(report.courseSelectionAdvice?.courseDecisions.some(item=>item.verdict==='protects-options'))
  assert.ok(report.courseSelectionAdvice?.courseDecisions.every(item=>item.reason.length>30))
  assert.ok(report.timeline.some(item=>/summer/i.test(`${item.month} ${item.title}`)&&item.deliverables?.length))
  assert.ok(report.timeline.some(item=>/each term|term/i.test(`${item.month} ${item.title}`)&&item.taskType==='academic-records'))
})

test('Grade 9 report generation tolerates an unsure subject-results answer from a saved session', () => {
  const profile = earlyYearsProfile('IB')
  profile.subjectResults = {
    ...profile.subjectResults,
    value: 'unsure' as never,
    status: 'inferred',
    skipped: true,
  }
  const report = engine.generateReport(profile, 'zh-CN', 'CNY', convert)
  assert.equal(report.gradeSpecificPlan.mode, 'early-exploration')
  assert.equal(report.courseSelectionAdvice?.curriculum, 'IB')
  assert.equal(report.courseSelectionAdvice?.courseDecisions.length, profile.nextYearCourseOptions.value?.length)
  assert.ok(report.timeline.length > 0)
})

test('saved sessions migrate a non-array subject-results value without losing skip metadata', () => {
  const profile = earlyYearsProfile('IB')
  profile.subjectResults = { ...profile.subjectResults, value: 'unsure' as never, status: 'inferred', skipped: true }
  const hydrated = hydrateProfile(profile)
  assert.equal(hydrated.subjectResults.value, null)
  assert.equal(hydrated.subjectResults.status, 'inferred')
  assert.equal(hydrated.subjectResults.skipped, true)
})

test('saved sessions normalize every legacy array field before report generation', () => {
  const profile = earlyYearsProfile('IB')
  for (const field of ['subjectResults', 'activityEvidence', 'evidenceDocuments', 'activityAccess'] as ProfileField[]) {
    profile[field] = { ...profile[field], value: 'unsure' as never, status: 'inferred', skipped: true } as never
  }
  const report = engine.generateReport(profile, 'zh-CN', 'CNY', convert)
  assert.equal(report.profile.subjectResults.value, null)
  assert.equal(report.profile.activityEvidence.value, null)
  assert.equal(report.profile.evidenceDocuments.value, null)
  assert.equal(report.profile.activityAccess.value, null)
  assert.ok(report.timeline.length > 0)
})

test('a legacy unsure value in a critical array still blocks report generation', () => {
  const profile = earlyYearsProfile('IB')
  profile.countries = { ...profile.countries, value: 'unsure' as never, status: 'inferred', skipped: true }
  assert.throws(
    () => engine.generateReport(profile, 'zh-CN', 'CNY', convert),
    /Report is not ready: countries/,
  )
})

test('Chinese Markdown reports keep localized and official English institution names', () => {
  let profile = earlyYearsProfile('IB')
  profile = set(profile, 'countries', ['United States', 'United Kingdom', 'Japan'])
  profile = set(profile, 'majorInterests', ['lifescience'])
  profile = set(profile, 'proposedMajors', ['Biological Sciences', 'Biomedical Science'])
  const report = engine.generateReport(profile, 'zh-CN', 'CNY', convert)
  assert.match(report.markdown, /密歇根大学<br><small>University of Michigan<\/small>/)
  assert.match(report.markdown, /东京大学<br><small>The University of Tokyo<\/small>/)
})

test('an opaque transcript file is recorded for review but cannot become strong academic evidence',()=>{
  let profile=earlyYearsProfile('IB')
  profile=set(profile,'evidenceDocuments',[{
    id:'opaque-transcript',name:'transcript.pdf',category:'transcript',mimeType:'application/pdf',size:12000,
    addedAt:'2026-07-30T00:00:00.000Z',parseStatus:'metadata-only',
  }])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const academic=report.gradeSpecificPlan.evidenceAudit.find(item=>item.area==='academic')
  assert.equal(academic?.status,'usable')
  assert.match(academic?.evidence||'',/not been parsed or manually reviewed/i)
  assert.match(academic?.nextAction||'',/verify subject grades|before freezing tiers/i)
})

test('activity evidence affects a program only when both the student direction and exact program align',()=>{
  let baseline=completeProfile(['Australia'],['none'],'media')
  baseline=set(baseline,'activityEvidence',[])
  const without=engine.generateReport(baseline,'en','CNY',convert)
  const target=without.recommendations[0]
  assert.ok(target)
  const irrelevant=set(baseline,'activityEvidence',[{id:'bio',type:'competition',officialName:'Biology Olympiad',scope:'regional',result:'finalist',duration:'8 months',role:'competitor',outputs:['lab report'],subjectTags:['biology'],verificationUrl:'https://example.org/result',rawEvidence:'Biology Olympiad finalist',confidence:.95}])
  const irrelevantReport=engine.generateReport(irrelevant,'en','CNY',convert)
  const irrelevantTarget=irrelevantReport.recommendations.find(item=>item.programRecord?.id===target.programRecord?.id)
  assert.equal(irrelevantTarget?.score,target.score)
  const relevant=set(baseline,'activityEvidence',[{id:'media',type:'portfolio',officialName:'Documentary project',scope:'regional',result:'official selection',duration:'8 months',role:'director and editor',outputs:['documentary film'],subjectTags:['media','communication'],verificationUrl:'https://example.org/result',rawEvidence:'Documentary official selection',confidence:.95}])
  const relevantReport=engine.generateReport(relevant,'en','CNY',convert)
  const relevantTarget=relevantReport.recommendations.find(item=>item.programRecord?.id===target.programRecord?.id)
  assert.ok(relevantTarget)
  assert.ok((relevantTarget?.score||0)>target.score)
})

test('early-years opportunity ranking responds to funding and learning constraints',()=>{
  let profile=earlyYearsProfile('IB')
  profile=set(profile,'scholarshipNeed','required')
  profile=set(profile,'learningStyle',['project','startup'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.developmentOpportunities?.some(item=>item.costSignal==='free-or-local'))
  assert.ok(report.developmentOpportunities?.some(item=>item.commitment==='multi-month'))
  assert.ok(report.developmentOpportunities?.every(item=>Boolean(item.sourceUrl&&item.checkedAt&&item.evidenceBoundary)))
})

test('early-years opportunity plan uses sustainable time and real access rather than generic prestige',()=>{
  let profile=earlyYearsProfile('IB')
  profile=set(profile,'activityCapacity','light')
  profile=set(profile,'activityAccess',['limited','online-only'])
  profile=set(profile,'scholarshipNeed','required')
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.developmentOpportunities?.length)
  assert.ok(report.developmentOpportunities?.every(item=>Boolean(item.fitScore&&item.fitReasons?.length&&item.recommendedWindow&&item.firstDeliverable)))
  assert.ok(report.developmentOpportunities?.some(item=>item.costSignal==='free-or-local'))
  assert.ok(report.timeline.some(item=>item.taskType==='exploration'&&Boolean(item.deliverables?.length&&item.sourceUrl&&item.checkedAt)))
})

test('Grade 9 and 10 interview asks workload and real-world access before final planning',()=>{
  let profile=createProfile()
  profile=set(profile,'grade','Grade 9')
  const capacity=questions.find(item=>item.field==='activityCapacity')!
  const access=questions.find(item=>item.field==='activityAccess')!
  assert.equal(capacity.condition?.(profile),true)
  assert.equal(access.condition?.(profile),true)
})

test('Grade 9 and 10 course advice uses the next-year curriculum rather than assuming the current system', () => {
  let profile=earlyYearsProfile('IB')
  profile=set(profile,'curriculum','Other')
  profile=set(profile,'nextCurriculum','A-Level')
  profile=set(profile,'nextYearCourseOptions',['alevel-math','alevel-further-math','physics','computer-science'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.equal(report.courseSelectionAdvice?.curriculum,'A-Level')
  assert.ok(report.courseSelectionAdvice?.recommended.includes('alevel-math'))
  assert.equal(report.courseSelectionAdvice?.recommended.includes('math-aa-hl'),false)
})

test('IB and A-Level advice understands curriculum-specific subject identities',()=>{
  let ib=earlyYearsProfile('IB')
  ib=set(ib,'nextYearCourseOptions',['math-aa-hl','ib-physics-hl','ib-computer-science-hl'])
  const ibReport=engine.generateReport(ib,'en','CNY',convert)
  assert.ok(ibReport.courseSelectionAdvice?.recommended.includes('ib-physics-hl'))
  assert.ok(ibReport.courseSelectionAdvice?.recommended.includes('ib-computer-science-hl'))

  let alevel=earlyYearsProfile('A-Level')
  alevel=set(alevel,'nextYearCourseOptions',['alevel-math','alevel-physics','alevel-computer-science'])
  const alevelReport=engine.generateReport(alevel,'en','CNY',convert)
  assert.ok(alevelReport.courseSelectionAdvice?.recommended.includes('alevel-physics'))
  assert.ok(alevelReport.courseSelectionAdvice?.recommended.includes('alevel-computer-science'))
})

test('early-years workload question follows the next-year pathway, not the current curriculum',()=>{
  let profile=createProfile()
  profile=set(profile,'grade','Grade 10')
  profile=set(profile,'curriculum','Other')
  profile=set(profile,'nextCurriculum','A-Level')
  const question=questions.find(item=>item.field==='courseWorkloadPreference')!
  assert.equal(question.condition?.(profile),true)
})

test('named target institutions are mandatory checks rather than silently discarded by ordinary ranking',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'targetInstitutions',['Queensland University of Technology'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.recommendations.some(item=>item.school.id==='qut')||report.researchCandidates?.some(item=>item.school.id==='qut'))
})

test('named Grade 11 research candidates also appear in the application deadline worklist',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'targetInstitutions',['Queensland University of Technology'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const qutTarget=report.timeline.find(item=>item.schoolName==='Queensland University of Technology')
  assert.ok(qutTarget)
  assert.ok(qutTarget?.programName)
  assert.ok(qutTarget?.requirementChecks?.length===5)
  const qutPlan=report.applicationPlan.find(item=>item.schoolName==='Queensland University of Technology')
  assert.ok(qutPlan)
  assert.ok(qutPlan?.programName)
  assert.equal(qutPlan?.requirementChecks.length,5)
  assert.ok(qutPlan?.materials.length)
  assert.ok(qutPlan?.executionSteps.length>=5)
  assert.ok(qutPlan?.executionSteps.some(step=>step.basis==='internal-planning-window'))
})

test('supporting evidence enriches the profile without corrupting evidence-type fields',()=>{
  let profile=createProfile()
  profile=set(profile,'academicEvidence',['transcript'])
  profile=set(profile,'activityEvidence',[{id:'existing',type:'competition',officialName:'Existing activity',outputs:[],subjectTags:['computing'],rawEvidence:'Existing activity',confidence:.8}])
  const parsed=parseSupportingEvidence(profile,'IB predicted 38. SAT 1480. Won regional robotics finalist award; built a prototype over 6 months.','en')
  assert.deepEqual(parsed.profile.academicEvidence.value,['transcript'])
  assert.match(parsed.profile.academicScore.value||'',/IB predicted 38/i)
  assert.ok(parsed.profile.standardizedTests.value?.some(item=>item.name==='SAT'&&item.overall===1480))
  assert.equal(parsed.profile.activityEvidence.value?.some(item=>item.rawEvidence==='Existing activity'),true)
  assert.ok((parsed.profile.activityEvidence.value?.length||0)>=2)
  assert.equal(parsed.profile.activityEvidence.value?.some(item=>typeof item==='string'),false)
})

test('Grade 11 timeline attaches official application evidence or an explicit unpublished-cycle state', () => {
  const report = engine.generateReport(completeProfile(['Australia'], ['none'], 'media'), 'en', 'CNY', convert)
  assert.equal(report.gradeSpecificPlan.mode,'application-execution')
  assert.match(report.gradeSpecificPlan.objective,/exact program|Every target/i)
  assert.equal(report.gradeSpecificPlan.counselorChecks.length,3)
  assert.equal(report.gradeSpecificPlan.evidenceAudit.length,5)
  assert.match(report.gradeSpecificPlan.nextDecisionGate,/final application portfolio|application-round evidence/i)
  const applicationItems = report.timeline.filter(item => item.evidenceStatus === 'verified-date' || item.evidenceStatus === 'awaiting-publication')
  assert.ok(applicationItems.length > 0)
  assert.deepEqual(new Set(applicationItems.map(item => `${item.schoolName}|${item.programName}`)), new Set(report.recommendations.map(item => `${item.school.name}|${item.program}`)))
  assert.ok(applicationItems.every(item => item.evidenceStatus === 'awaiting-publication' || Boolean(item.schoolName && item.sourceUrl && item.checkedAt)))
  assert.ok(applicationItems.every(item => item.evidenceStatus === 'awaiting-publication' || Boolean(item.programName && item.deliverables?.length && item.internalTarget)))
  assert.ok(applicationItems.every(item => Boolean(item.schoolName && item.programName && item.deliverables?.length && item.internalTarget)))
  assert.ok(applicationItems.every(item=>item.requirementChecks?.length===5))
  assert.ok(applicationItems.every(item=>item.requirementChecks?.every(check=>check.status!=='verified'||Boolean(check.sourceUrl&&check.checkedAt))))
})

test('Grade 11 application plan separates official deadlines from internal workback windows',()=>{
  let profile=completeProfile(['United States','United Kingdom','Singapore','Japan'],['none'],'computing')
  profile=set(profile,'standardizedTests',[{name:'SAT',estimated:true}])
  profile=set(profile,'testPlan','planning')
  profile=set(profile,'targetInstitutions',allSchools.filter(school=>profile.countries.value?.includes(school.country)).slice(0,4).map(school=>school.name))
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.applicationPlan.length)
  for(const row of report.applicationPlan){
    assert.ok(row.executionSteps.some(step=>step.phase==='eligibility'))
    assert.ok(row.executionSteps.some(step=>step.phase==='testing'))
    assert.ok(row.executionSteps.some(step=>step.phase==='materials'))
    assert.ok(row.executionSteps.some(step=>step.phase==='recommendations'))
    assert.ok(row.executionSteps.some(step=>step.phase==='submission'))
    assert.ok(row.executionSteps.every(step=>Boolean(step.owner)))
    assert.ok(row.executionSteps.filter(step=>step.phase!=='submission'&&step.phase!=='portfolio-interview').every(step=>step.basis==='internal-planning-window'))
    assert.equal(row.materialChecklist.length,6)
    assert.ok(row.materialChecklist.every(item=>Boolean(item.label&&item.owner&&item.nextAction)))
    assert.ok(row.materialChecklist.some(item=>item.id==='academic-records'&&item.owner==='counselor'))
  }
})

test('early-years course advice treats counselor assessment as decision evidence',()=>{
  let profile=earlyYearsProfile('IB')
  profile=set(profile,'counselorAssessment','The counselor flags overload risk and recommends protecting the mathematics prerequisite before adding a third demanding HL.')
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.courseSelectionAdvice?.rationale.some(item=>/Counselor assessment flags workload/i.test(item)))
  assert.ok(report.courseSelectionAdvice?.courseDecisions.every(item=>item.evidenceUsed.some(value=>/counselor flags overload risk/i.test(value))))
})

test('verified application dates become concrete month workback windows',()=>{
  assert.equal(applicationWorkbackTiming('Application closes 15 January 2027.',20,24,'en'),'Jul 2026 – Aug 2026')
  assert.equal(applicationWorkbackTiming('Official date: 2027-01-15',10,12,'zh-CN'),'2026年10月 – 2026年11月')
  assert.match(applicationWorkbackTiming('The next cycle is not published.',12,16,'en'),/12–16 weeks/)
})

test('student activity evidence explains different admissions uses by destination',()=>{
  let profile=completeProfile(['United States','United Kingdom','Singapore','Japan'],['none'],'computing')
  profile=set(profile,'standardizedTests',[{name:'SAT',estimated:true}])
  profile=set(profile,'testPlan','planning')
  const report=engine.generateReport(profile,'en','CNY',convert)
  const activityAudit=report.gradeSpecificPlan.evidenceAudit.find(item=>item.area==='activities')!
  assert.deepEqual(new Set(activityAudit.destinationEffects?.map(item=>item.destination)),new Set(['United States','United Kingdom','Singapore','Japan']))
  assert.notEqual(activityAudit.destinationEffects?.find(item=>item.destination==='United States')?.effect,activityAudit.destinationEffects?.find(item=>item.destination==='United Kingdom')?.effect)
})

test('Grade 11 country timelines identify destination-specific application work',()=>{
  const scenarios:Array<[string,RegExp]>=[
    ['United States',/Common App|testing policy/i],
    ['United Kingdom',/UCAS|test \/ interview/i],
    ['Singapore',/institution application|program test \/ interview/i],
    ['Japan',/Japanese route|EJU|university-exam/i],
  ]
  for(const [country,pattern] of scenarios){
    let profile=completeProfile([country],['none'],'computing')
    const namedSchool=allSchools.find(item=>item.country===country)
    assert.ok(namedSchool)
    profile=set(profile,'targetInstitutions',[namedSchool!.name])
    if(country==='United States'){
      profile=set(profile,'standardizedTests',[{name:'SAT',estimated:true}])
      profile=set(profile,'testPlan','planning')
    }
    const report=engine.generateReport(profile,'en','CNY',convert)
    const work=report.timeline.flatMap(item=>item.deliverables||[]).join(' ')
    assert.match(work,pattern,`${country} should have a destination-specific worklist`)
  }
})

test('Grade 11 timeline never truncates exact school deadline rows',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'riskLevel','ambitious')
  const report=engine.generateReport(profile,'en','CNY',convert)
  const deadlineKeys=new Set(report.timeline.filter(item=>item.taskType==='school-deadline').map(item=>`${item.schoolName}|${item.programName}`))
  const recommendationKeys=new Set(report.recommendations.map(item=>`${item.school.name}|${item.program}`))
  assert.deepEqual(deadlineKeys,recommendationKeys)
})

test('core 28 of 28 cannot bypass an unanswered applicable deep question', () => {
  let profile = completeProfile(['Australia'], ['none'], 'media')
  profile = updateProfileField(profile, 'residencyStatus', null, 'unknown')
  const readiness = reportReadiness(profile)
  assert.equal(readiness.answered, 28)
  assert.equal(readiness.ready, false)
  assert.ok(readiness.missingApplicable.includes('residencyStatus'))
  assert.equal(engine.nextQuestion(profile)?.field, 'residencyStatus')
})

test('Australia media profile includes QUT and exact official program records', () => {
  const report = engine.generateReport(completeProfile(['Australia'], ['none'], 'media'), 'en', 'CNY', convert)
  assert.ok(report.recommendations.some(item => item.school.id === 'qut'))
  assert.ok(report.recommendations.every(item => item.programRecord?.programUrl.startsWith('https://')))
  assert.ok(report.recommendations.every(item => item.program === item.programRecord?.officialName))
  assert.ok(report.markdown.includes('Bachelor of Communication (Media and Communication Industries)'))
})

test('institution catalog coverage cannot be inferred from one representative program', () => {
  const qut=programCatalogCoverageForSchool('qut')!
  const monash=programCatalogCoverageForSchool('monash')!
  assert.equal(qut.status,'complete')
  assert.equal(qut.discoveredCount,251)
  assert.equal(qut.verifiedCount,244)
  assert.equal(qut.excludedCount,7)
  assert.equal(qut.discoveredCount,qut.verifiedCount+qut.excludedCount)
  assert.equal(qut.verifiedCount,programIdentitiesForSchool('qut').length)
  assert.equal(monash.status,'complete')
  assert.equal(monash.verifiedCount,152)
  assert.equal(monash.verifiedCount,programIdentitiesForSchool('monash').length)
  const deakin=programCatalogCoverageForSchool('deakin')!
  const rmit=programCatalogCoverageForSchool('rmit')!
  const uts=programCatalogCoverageForSchool('uts')!
  assert.equal(deakin.status,'complete')
  assert.equal(deakin.verifiedCount,112)
  assert.equal(deakin.verifiedCount,programIdentitiesForSchool('deakin').length)
  assert.equal(rmit.status,'complete')
  assert.equal(rmit.discoveredCount,122)
  assert.equal(rmit.verifiedCount,122)
  assert.equal(rmit.verifiedCount,programIdentitiesForSchool('rmit').length)
  assert.equal(uts.status,'complete')
  assert.equal(uts.discoveredCount,190)
  assert.equal(uts.verifiedCount,154)
  assert.equal(uts.excludedCount,36)
  assert.equal(uts.verifiedCount,programIdentitiesForSchool('uts').length)
})

test('structured CourseLeaf batches reconcile their complete official undergraduate filters',()=>{
  const expected:Record<string,{discovered:number;verified:number;excluded:number}>={
    'catalog-united-states-11':{discovered:42,verified:42,excluded:0},
    'catalog-united-states-22':{discovered:374,verified:374,excluded:0},
    'catalog-united-states-36':{discovered:205,verified:205,excluded:0},
    'catalog-united-states-21':{discovered:123,verified:122,excluded:1},
  }
  for(const [schoolId,counts] of Object.entries(expected)){
    const coverage=programCatalogCoverageForSchool(schoolId)!
    assert.equal(coverage.status,'complete')
    assert.equal(coverage.discoveredCount,counts.discovered)
    assert.equal(coverage.verifiedCount,counts.verified)
    assert.equal(coverage.excludedCount,counts.excluded)
    assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
    assert.equal(programIdentitiesForSchool(schoolId).length,counts.verified)
  }
})

test('merged UniSA identity cannot inherit Flinders current programs or rankings',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-australia-23')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.lifecycleStatus,'merged')
  assert.equal(coverage.successorName,'Adelaide University')
  assert.equal(coverage.verifiedCount,0)
  assert.equal(programIdentitiesForSchool('catalog-australia-23').length,0)
  assert.ok(rankingsForSchool('catalog-australia-23').every(record=>record.sourceInstitutionName==='University of South Australia'))
  assert.ok(rankingsForSchool('catalog-australia-23').every(record=>!record.sourceInstitutionName.includes('Flinders')))
})

test('University of Sydney complete official search is represented as catalog coverage',()=>{
  assert.ok(programIdentitiesForSchool('catalog-australia-1').length>0)
  const coverage=programCatalogCoverageForSchool('catalog-australia-1')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,148)
  assert.equal(coverage.verifiedCount,145)
  assert.equal(coverage.excludedCount,3)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
})

test('EdUHK official directory is fully reconciled without treating the Higher Diploma as a bachelor',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-hong-kong-3')!
  const programs=programIdentitiesForSchool('catalog-hong-kong-3')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,30)
  assert.equal(coverage.verifiedCount,29)
  assert.equal(coverage.excludedCount,1)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(programs.length,29)
  assert.ok(programs.some(program=>program.officialName==='Bachelor of Arts (Honours) in Digital Chinese Culture and Communication'))
  assert.ok(programs.some(program=>program.officialName==='Bachelor of Science (Honours) in Artificial Intelligence and Educational Technology'))
  assert.ok(programs.every(program=>/^Bachelor\b/.test(program.officialName)))
  assert.ok(programs.every(program=>!/^Higher Diploma\b/.test(program.officialName)))
})

test('EdUHK fee coverage distinguishes international programmes from local-only Senior Year routes',()=>{
  const coverage=programCostCoverageForSchool('catalog-hong-kong-3')!
  const programs=programIdentitiesForSchool('catalog-hong-kong-3')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,29)
  assert.equal(coverage.evidenceCount,29)
  assert.equal(coverage.unresolvedCount,0)
  const international=programs.find(program=>program.programUrl.endsWith('/bacda'))!
  const localOnly=programs.find(program=>program.programUrl.endsWith('/ecfs'))!
  const internationalFee=costEvidenceForProgramUrl('catalog-hong-kong-3',international.programUrl)!
  const localOnlyFee=costEvidenceForProgramUrl('catalog-hong-kong-3',localOnly.programUrl)!
  assert.equal(internationalFee.status,'verified-fixed')
  assert.equal(internationalFee.currency,'HKD')
  assert.equal(internationalFee.max,180000)
  assert.equal(internationalFee.academicYear,'2026/27')
  assert.equal(localOnlyFee.status,'not-applicable')
  assert.match(localOnlyFee.rawStatement,/Non-JUPAS \(Local\)/)
})

test('EdUHK requirement coverage preserves exact-page non-publication without inventing prerequisites or interviews',()=>{
  const coverage=programRequirementCoverageForSchool('catalog-hong-kong-3')!
  const bacda='https://www.apply.eduhk.hk/ug/programmes/bacda'
  const evidence=requirementEvidenceForProgramUrl('catalog-hong-kong-3',bacda)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,29)
  assert.equal(coverage.applicableProgramCount,24)
  assert.equal(coverage.notApplicableProgramCount,5)
  assert.equal(coverage.unresolvedCount,0)
  assert.ok(evidence.some(record=>record.field==='academic'&&record.curriculum==='IB'))
  assert.ok(evidence.some(record=>record.field==='language'&&record.detail.includes('IELTS Academic overall 6.0')))
  assert.ok(evidence.some(record=>record.field==='application-rounds'&&record.detail.includes('17 November 2025')))
  assert.ok(evidence.some(record=>record.field==='subject-prerequisites'&&record.status==='official-not-published'))
  assert.ok(evidence.some(record=>record.field==='portfolio-interview'&&record.status==='official-not-published'))
  assert.match(evidence.find(record=>record.field==='portfolio-interview')?.note||'',/does not mean interview is impossible/i)
})

test('CityUHK official directory closes all 104 admission cards without duplicating formal awards',()=>{
  const coverage=programCatalogCoverageForSchool('cityu-hk')!
  const programs=programIdentitiesForSchool('cityu-hk')
  const names=programs.map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,104)
  assert.equal(coverage.verifiedCount,57)
  assert.equal(coverage.excludedCount,47)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(programs.length,57)
  assert.equal(new Set(names).size,57)
  assert.ok(names.includes('BA Media and Communication'))
  assert.ok(names.includes('BSc Computer Science'))
  assert.ok(names.includes('Bachelor of Veterinary Medicine'))
  assert.ok(names.includes('Bachelor of Laws and BBA Accountancy (Double Degree)'))
  assert.ok(!names.some(name=>/Programme \(|Majors:|Free Choice of Major/i.test(name)))
})

test('CityUHK exact non-local fees preserve the BVM exception instead of using an institution average',()=>{
  const coverage=programCostCoverageForSchool('cityu-hk')!
  const programs=programIdentitiesForSchool('cityu-hk')
  const computerScience=programs.find(program=>program.officialName==='BSc Computer Science')!
  const veterinary=programs.find(program=>program.officialName==='Bachelor of Veterinary Medicine')!
  const standardFee=costEvidenceForProgramUrl('cityu-hk',computerScience.programUrl)!
  const bvmFee=costEvidenceForProgramUrl('cityu-hk',veterinary.programUrl)!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,57)
  assert.equal(coverage.evidenceCount,57)
  assert.equal(coverage.unresolvedCount,0)
  assert.equal(standardFee.academicYear,'2026/27')
  assert.equal(standardFee.currency,'HKD')
  assert.equal(standardFee.max,190000)
  assert.equal(bvmFee.max,392000)
  assert.match(bvmFee.rawStatement,/BVM programme/i)
})

test('CityUHK application evidence keeps exact programme prerequisites and selection steps',()=>{
  const coverage=programRequirementCoverageForSchool('cityu-hk')!
  const programs=programIdentitiesForSchool('cityu-hk')
  const evidenceFor=(name:string)=>requirementEvidenceForProgramUrl('cityu-hk',programs.find(program=>program.officialName===name)!.programUrl)
  const creative=evidenceFor('BA Creative Media')
  const bvm=evidenceFor('Bachelor of Veterinary Medicine')
  const socialWork=evidenceFor('BSocSc Social Work')
  const computerScience=evidenceFor('BSc Computer Science')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,57)
  assert.equal(coverage.applicableProgramCount,57)
  assert.equal(coverage.unresolvedCount,0)
  assert.ok(creative.some(record=>record.field==='portfolio-interview'&&record.status==='verified-applicable'&&/portfolio/i.test(record.detail)))
  assert.ok(bvm.some(record=>record.field==='subject-prerequisites'&&/Biology and Chemistry/i.test(record.detail)))
  assert.ok(bvm.some(record=>record.field==='portfolio-interview'&&/CASPer/i.test(record.detail)&&/MMI interview/i.test(record.detail)))
  assert.ok(socialWork.some(record=>record.field==='portfolio-interview'&&/interview is required/i.test(record.detail)))
  assert.ok(computerScience.some(record=>record.field==='subject-prerequisites'&&record.status==='official-not-published'))
  assert.ok(computerScience.some(record=>record.field==='language'&&record.detail.includes('IELTS overall 6.5')))
  assert.ok(computerScience.some(record=>record.field==='application-rounds'&&record.detail.includes('15 January 2026')))
})

test('CityUHK exposes complete QS, THE and U.S. News history on the exact institution identity',()=>{
  for(const publisher of ['QS','THE','US News Global'] as const){
    const series=rankingsForSchool('cityu-hk').filter(record=>record.publisher===publisher&&record.dimension==='overall')
    const coverage=rankingCoverageForSchool('cityu-hk').find(record=>record.publisher===publisher)
    assert.equal(series.length,5)
    assert.equal(coverage?.status,'complete')
  }
  const currentQs=rankingsForSchool('cityu-hk').find(record=>record.publisher==='QS'&&record.editionYear===2027)
  assert.equal(currentQs?.rank,52)
  assert.equal(currentQs?.rankType,'tied')
  assert.equal(currentQs?.sourceEntityId,'entity:node/294527:en')
})

test('UC Irvine official alphabetical index closes every row without counting the focus view twice',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-28')!
  const names=programIdentitiesForSchool('catalog-united-states-28').map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogAcademicYear,'2026-27')
  assert.equal(coverage.discoveredCount,167)
  assert.equal(coverage.verifiedCount,85)
  assert.equal(coverage.excludedCount,82)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(names.length,85)
  assert.equal(new Set(names).size,85)
  assert.ok(names.includes('Film and Media Studies, B.A.'))
  assert.ok(names.includes('Literary Journalism, B.A.'))
  assert.ok(names.includes('Game Design and Interactive Media, B.S.'))
  assert.ok(names.includes('Music Theatre, B.F.A.'))
  assert.ok(!names.some(name=>/, Minor$/i.test(name)))
  assert.ok(!names.some(name=>/Undeclared|Advising Program/i.test(name)))
  assert.ok(!names.includes('Global Middle East Studies, B.A.'))
})

test('Stony Brook Fall 2026 Acalog Majors directory retains bachelor identities and excludes certification-only routing',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-51')!
  const names=programIdentitiesForSchool('catalog-united-states-51').map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogAcademicYear,'Fall 2026')
  assert.equal(coverage.discoveredCount,70)
  assert.equal(coverage.verifiedCount,69)
  assert.equal(coverage.excludedCount,1)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(names.length,69)
  assert.equal(new Set(names).size,69)
  assert.ok(names.includes('Communication, BA'))
  assert.ok(names.includes('Journalism, BA'))
  assert.ok(names.includes('Mass Communication, BS'))
  assert.ok(names.includes('Media/Art/Culture, BA'))
  assert.ok(names.includes('Computer Science, BS'))
  assert.ok(!names.includes('Education and Teacher Certification'))
})

test('Colorado official Programs A-Z retains only all 86 rows tagged as majors',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-45')!
  const names=programIdentitiesForSchool('catalog-united-states-45').map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogAcademicYear,'2026-27')
  assert.equal(coverage.discoveredCount,535)
  assert.equal(coverage.verifiedCount,86)
  assert.equal(coverage.excludedCount,449)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(names.includes('Media Production - Bachelor of Arts (BA)'))
  assert.ok(names.includes('Journalism - Bachelor of Arts (BA)'))
  assert.ok(names.includes('Computer Science - Bachelor of Science (BSCS)'))
  assert.ok(!names.some(name=>/Image of|Minor|Master of|Doctor of/i.test(name)))
})

test('Miami complete Program Index preserves distinct bachelor identities sharing an official page',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-33')!
  const programs=programIdentitiesForSchool('catalog-united-states-33')
  const theatre=programs.filter(program=>/^Theatre Arts B\.(?:A|F\.A)\.$/.test(program.officialName))
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogAcademicYear,'2026-27')
  assert.equal(coverage.discoveredCount,690)
  assert.equal(coverage.verifiedCount,232)
  assert.equal(coverage.excludedCount,458)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.deepEqual(theatre.map(program=>program.officialName).sort(),['Theatre Arts B.A.','Theatre Arts B.F.A.'])
  assert.equal(new Set(theatre.map(program=>program.programUrl)).size,1)
  assert.equal(new Set(theatre.map(program=>program.canonicalProgramKey)).size,2)
  assert.ok(programs.some(program=>program.officialName==='Communication Studies B.S.C'))
})

test('Rice credential table retains every UG or UP bachelor major and excludes other credentials',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-18')!
  const names=programIdentitiesForSchool('catalog-united-states-18').map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogAcademicYear,'2025-26')
  assert.equal(coverage.discoveredCount,369)
  assert.equal(coverage.verifiedCount,114)
  assert.equal(coverage.excludedCount,255)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(names.includes('Bachelor of Science in Computer Science (BSCS) Degree'))
  assert.ok(names.includes('Bachelor of Arts (BA) Degree with a Major in Sport Management and a Major Concentration in Sport Law'))
  assert.ok(names.includes('Bachelor of Architecture (BArch) Degree'))
  assert.ok(!names.some(name=>/Minor|Certificate|Master of|Doctor of/i.test(name)))
})

test('UT Austin expands every official degree row without collapsing same-major degree variants',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-12')!
  const programs=programIdentitiesForSchool('catalog-united-states-12')
  const names=programs.map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogAcademicYear,'2025-26')
  assert.equal(coverage.discoveredCount,207)
  assert.equal(coverage.verifiedCount,140)
  assert.equal(coverage.excludedCount,67)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(names.length,140)
  assert.equal(new Set(programs.map(program=>program.canonicalProgramKey)).size,140)
  assert.ok(names.includes('Radio-television-film (BSRTF)'))
  assert.ok(names.includes('Journalism (BJ)'))
  assert.ok(names.includes('Computer science (BSA)'))
  assert.ok(names.includes('Computer science (BSCompSci)'))
  assert.ok(names.includes('Studio art (BA)'))
  assert.ok(names.includes('Studio art (BFA)'))
  assert.equal(programs.find(program=>program.officialName==='Pharmacy (PharmD)')?.programUrl,'https://catalog.utexas.edu/undergraduate/pharmacy/degrees-and-programs/preprofessional-professional-coursework')
})

test('Aston official undergraduate finder closes all seven live pages',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-kingdom-31')!
  const programs=programIdentitiesForSchool('catalog-united-kingdom-31')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.verifiedCount,81)
  assert.equal(coverage.discoveredCount,81)
  assert.equal(coverage.excludedCount,0)
  assert.equal(programs.length,81)
  assert.equal(new Set(programs.map(program=>program.programUrl)).size,81)
  assert.ok(programs.some(program=>program.officialName==='Accounting and Finance BSc (Hons)'))
  assert.ok(programs.some(program=>program.officialName==='Aerospace Engineering BEng (Hons)'))
})

test('Aberdeen official paginator reconciles its published 397-result denominator',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-kingdom-28')!
  const programs=programIdentitiesForSchool('catalog-united-kingdom-28')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.verifiedCount,397)
  assert.equal(coverage.discoveredCount,397)
  assert.equal(coverage.excludedCount,0)
  assert.equal(programs.length,397)
  assert.equal(new Set(programs.map(program=>program.programUrl)).size,397)
  assert.ok(programs.some(program=>program.officialName==='Accountancy'))
  assert.ok(programs.some(program=>program.officialName==='Animal Behaviour and Welfare'))
})

test('Constructor reconciles 16 on-campus bachelor programs plus its separate online BSc',()=>{
  const coverage=programCatalogCoverageForSchool('constructor')!
  const programs=programIdentitiesForSchool('constructor')
  const names=programs.map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.verifiedCount,17)
  assert.equal(coverage.discoveredCount,17)
  assert.equal(coverage.excludedCount,0)
  assert.equal(programs.length,17)
  assert.equal(new Set(programs.map(program=>program.programUrl)).size,17)
  assert.ok(names.includes('Applied Computer Science'))
  assert.ok(names.includes('International Relations: Politics and History'))
  assert.ok(names.includes('Earth Sciences and Sustainable Management of Environmental Resources'))
  assert.ok(!names.some(name=>/Cybersecurity Specialization/i.test(name)))
  assert.equal(programs.find(program=>program.officialName==='Applied Computer Science')?.deliveryMode,'online')
  assert.ok(programs.filter(program=>program.officialName!=='Applied Computer Science').every(program=>program.deliveryMode==='on-campus'))
})

test('Dalhousie classifies all 145 official undergraduate finder rows by structured degree level',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-canada-6')!
  const programs=programIdentitiesForSchool('catalog-canada-6')
  const names=programs.map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,145)
  assert.equal(coverage.verifiedCount,96)
  assert.equal(coverage.excludedCount,49)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(programs.length,96)
  assert.equal(new Set(programs.map(program=>program.programUrl)).size,96)
  assert.ok(names.includes('Cinema and Media Studies (BA)'))
  assert.ok(names.includes('Applied Computer Science (BACS)'))
  assert.ok(names.includes('Entrepreneurship (BComm)'))
  assert.ok(names.includes('Plant Science (BSc Agr, DipTech)'))
  assert.ok(!names.includes('Journalism Studies (Minor)'))
  assert.ok(!names.includes('Business Management (DipTech)'))
  assert.ok(!names.includes('Pre-Veterinary Medicine'))
})

test('Bond reconciles every official Undergraduate-filtered Program Finder row',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-australia-21')!
  const programs=programIdentitiesForSchool('catalog-australia-21')
  const names=programs.map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,76)
  assert.equal(coverage.verifiedCount,70)
  assert.equal(coverage.excludedCount,6)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(programs.length,70)
  assert.equal(new Set(programs.map(program=>program.programUrl)).size,70)
  assert.ok(names.includes('Bachelor of Communication'))
  assert.ok(names.includes('Bachelor of Film and Television'))
  assert.ok(names.includes('Medical Program* Bachelor of Medical Studies, Doctor of Medicine'))
  assert.ok(names.includes('Bachelor of Health Sciences / Master of Occupational Therapy'))
  assert.ok(!names.some(name=>/^Diploma of /i.test(name)))
  assert.ok(names.every(name=>!/[A-Z]{2}-\d+$/.test(name)))
})

test('Swinburne reconciles exact current awards and specialisations without audience-mirror duplicates',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-australia-13')!
  const programs=programIdentitiesForSchool('catalog-australia-13')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,243)
  assert.equal(coverage.verifiedCount,243)
  assert.equal(coverage.excludedCount,0)
  assert.equal(new Set(programs.map(program=>program.programUrl)).size,243)
  assert.ok(programs.every(program=>!program.programUrl.includes('student_type=')))
  assert.ok(programs.some(program=>program.officialName==='Bachelor of Media and Communication (Social Media)'))
  assert.ok(programs.some(program=>program.officialName==='Bachelor of Media and Communication (Journalism)'))
  assert.ok(programs.some(program=>program.officialName==='Bachelor of Media and Communication (Cinema and Screen Studies)'))
  assert.ok(programs.some(program=>program.officialName==='Bachelor of Design (Communication Design)'))
})

test('UC Irvine fee and selection evidence preserves exact Art and Music exceptions',()=>{
  const art=programIdentitiesForSchool('catalog-united-states-28').find(program=>program.officialName==='Art, B.A.')!
  const music=programIdentitiesForSchool('catalog-united-states-28').find(program=>program.officialName==='Music, B.Mus.')!
  const drama=programIdentitiesForSchool('catalog-united-states-28').find(program=>program.officialName==='Drama, B.A.')!
  const artCost=costEvidenceForProgramIdentity('catalog-united-states-28',art)!
  const musicCost=costEvidenceForProgramIdentity('catalog-united-states-28',music)!
  assert.match(artCost.feeBasis,/materials fee/i)
  assert.match(musicCost.feeBasis,/quarterly laboratory fee/i)
  assert.equal(artCost.min,75208)
  assert.equal(artCost.max,89025)
  const artSelection=requirementEvidenceForProgramIdentity('catalog-united-states-28',art).find(record=>record.field==='portfolio-interview')!
  const musicSelection=requirementEvidenceForProgramIdentity('catalog-united-states-28',music).find(record=>record.field==='portfolio-interview')!
  const dramaSelection=requirementEvidenceForProgramIdentity('catalog-united-states-28',drama).find(record=>record.field==='portfolio-interview')!
  assert.match(artSelection.detail,/portfolio of 10/i)
  assert.match(musicSelection.detail,/by audition/i)
  assert.match(dramaSelection.detail,/optionally submit/i)
  assert.match(dramaSelection.note,/optional/i)
})

test('Brandeis 2026-27 provisional Bulletin keeps all named majors even when departments share a subject page',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-31')!
  const programs=programIdentitiesForSchool('catalog-united-states-31')
  const names=programs.map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogAcademicYear,'Provisional 2026-2027')
  assert.equal(coverage.discoveredCount,48)
  assert.equal(coverage.verifiedCount,48)
  assert.equal(coverage.excludedCount,0)
  assert.equal(names.length,48)
  assert.equal(new Set(names).size,48)
  assert.ok(names.includes('Communication and Media Studies'))
  assert.ok(names.includes('Film, Television and Interactive Media'))
  assert.ok(names.includes('Creative Writing'))
  assert.ok(names.includes('English'))
  const shared=programs.filter(program=>program.programUrl.endsWith('/1800.html'))
  assert.deepEqual(new Set(shared.map(program=>program.officialName)),new Set(['Creative Writing','English']))
  assert.equal(new Set(shared.map(program=>program.canonicalProgramKey)).size,2)
})

test('Brandeis maps the exact 2026-27 international first-year cost composition to every named major',()=>{
  const coverage=programCostCoverageForSchool('catalog-united-states-31')!
  const programs=programIdentitiesForSchool('catalog-united-states-31')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,48)
  assert.equal(coverage.evidenceCount,48)
  assert.equal(coverage.unresolvedCount,0)
  assert.equal(coverage.catalogProgramCount,coverage.evidenceCount+coverage.excludedCount+coverage.unresolvedCount)
  const creativeWriting=programs.find(program=>program.officialName==='Creative Writing')!
  const fee=costEvidenceForProgramIdentity('catalog-united-states-31',creativeWriting)!
  assert.equal(fee.status,'verified-indicative')
  assert.equal(fee.currency,'USD')
  assert.equal(fee.academicYear,'2026-27')
  assert.equal(fee.max,101977)
  assert.match(fee.feeBasis,/73,080 tuition/i)
  assert.match(fee.note,/Travel remains variable and is excluded/i)
})

test('Brandeis closes all application fields without converting recommended interviews or internal tracks into first-year requirements',()=>{
  const coverage=programRequirementCoverageForSchool('catalog-united-states-31')!
  const programs=programIdentitiesForSchool('catalog-united-states-31')
  const evidenceFor=(name:string)=>requirementEvidenceForProgramIdentity('catalog-united-states-31',programs.find(program=>program.officialName===name)!)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,48)
  assert.equal(coverage.evidenceCount,240)
  assert.equal(coverage.unresolvedCount,0)
  const music=evidenceFor('Music')
  const media=evidenceFor('Communication and Media Studies')
  assert.equal(media.length,5)
  assert.ok(media.some(record=>record.field==='language'&&/does not publish minimum score thresholds/i.test(record.detail)))
  assert.ok(media.some(record=>record.field==='portfolio-interview'&&/strongly encouraged, not required/i.test(record.detail)))
  assert.ok(media.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&/does not label the admission cycle/i.test(record.detail)))
  assert.ok(music.some(record=>record.field==='portfolio-interview'&&/after admission/i.test(record.detail)&&/end of sophomore year/i.test(record.detail)))
  assert.ok(music.some(record=>record.field==='portfolio-interview'&&/not promoted to a direct first-year requirement/i.test(record.note)))
})

test('ANU closes exact application fields while preserving international inapplicability and program exceptions',()=>{
  const coverage=programRequirementCoverageForSchool('catalog-australia-0')!
  const programs=programIdentitiesForSchool('catalog-australia-0')
  const evidenceFor=(name:string)=>requirementEvidenceForProgramIdentity('catalog-australia-0',programs.find(program=>program.officialName===name)!)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,96)
  assert.equal(coverage.applicableProgramCount,94)
  assert.equal(coverage.notApplicableProgramCount,2)
  assert.equal(coverage.evidenceCount,472)
  assert.equal(coverage.unresolvedCount,0)
  const accounting=evidenceFor('Bachelor of Accounting')
  assert.ok(accounting.some(record=>record.field==='academic'&&/ATAR 80 and IB 30/.test(record.detail)))
  assert.ok(accounting.some(record=>record.field==='subject-prerequisites'&&/no formal program prerequisites/i.test(record.detail)&&/Mathematics Advanced/i.test(record.detail)))
  const design=evidenceFor('Bachelor of Design')
  assert.ok(design.some(record=>record.field==='portfolio-interview'&&record.status==='verified-applicable'&&/interview and a portfolio/i.test(record.detail)))
  assert.ok(design.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&/deadline may vary/i.test(record.detail)))
  const internalTransfer=evidenceFor('Bachelor of Advanced Computing (Research and Development) (Honours)')
  assert.ok(internalTransfer.some(record=>record.field==='portfolio-interview'&&record.status==='official-not-published'&&/internal program transfer/i.test(record.detail)))
  const statisticsHonours=evidenceFor('Bachelor of Statistics (Honours)')
  assert.ok(statisticsHonours.some(record=>record.field==='portfolio-interview'&&/Statement of Purpose/i.test(record.detail)))
  assert.ok(statisticsHonours.some(record=>record.field==='application-rounds'&&record.status==='verified-applicable'&&/Semester 1 2026/i.test(record.detail)))
  const staleSupplement=evidenceFor('Bachelor of Philosophy, Neuroscience, and Psychology')
  assert.ok(staleSupplement.some(record=>record.field==='application-rounds'&&record.status==='official-not-published'&&/Historical/i.test(record.note)))
  const diploma=evidenceFor('Diploma of Languages')
  assert.equal(diploma.length,1)
  assert.equal(diploma[0].status,'verified-not-applicable')
  assert.match(diploma[0].detail,/not available to international students/i)
})

test('UQ closes all exact international application fields without leaking navigation or domestic rules',()=>{
  const coverage=programRequirementCoverageForSchool('catalog-australia-2')!
  const programs=programIdentitiesForSchool('catalog-australia-2')
  const evidenceFor=(name:string)=>requirementEvidenceForProgramIdentity('catalog-australia-2',programs.find(program=>program.officialName===name)!)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,157)
  assert.equal(coverage.applicableProgramCount,157)
  assert.equal(coverage.evidenceCount,785)
  assert.equal(coverage.unresolvedCount,0)
  const communication=evidenceFor('Bachelor of Communication')
  assert.equal(communication.length,5)
  assert.ok(communication.some(record=>record.field==='academic'&&/ATAR \/ Rank 78; IB 29\.25/.test(record.detail)))
  assert.ok(communication.some(record=>record.field==='language'&&/IELTS overall 6\.5/.test(record.detail)&&/TOEFL iBT/.test(record.detail)))
  assert.ok(communication.some(record=>record.field==='portfolio-interview'&&record.status==='official-not-published'))
  assert.ok(communication.every(record=>!/Doctor of Medicine interview/i.test(record.detail)))
  const design=evidenceFor('Bachelor of Design')
  assert.ok(design.some(record=>record.field==='portfolio-interview'&&record.status==='official-not-published'))
  const medicine=evidenceFor('Bachelor of Medical Science / Doctor of Medicine')
  assert.ok(medicine.some(record=>record.field==='portfolio-interview'&&/UCAT ANZ/.test(record.detail)&&/multiple mini-interview \(MMI\)/.test(record.detail)))
  assert.ok(medicine.some(record=>record.field==='application-rounds'&&/CRICOS registration/.test(record.detail)&&/must not be treated as currently open/i.test(record.detail)))
  const veterinary=evidenceFor('Bachelor of Veterinary Science (Honours)')
  assert.ok(veterinary.some(record=>record.field==='portfolio-interview'&&/Casper/.test(record.detail)&&/60%/.test(record.detail)&&/40%/.test(record.detail)))
  assert.ok(veterinary.some(record=>record.field==='application-rounds'&&/September 30/.test(record.detail)))
  const music=evidenceFor('Bachelor of Music')
  assert.ok(music.some(record=>record.field==='portfolio-interview'&&/audition and interview/i.test(record.detail)&&/Grade 7 AMEB/.test(record.detail)))
  assert.ok(music.some(record=>record.field==='application-rounds'&&/Application for Audition/.test(record.detail)))
  const economicsHonours=evidenceFor('Bachelor of Economics (Honours)')
  assert.ok(economicsHonours.some(record=>record.field==='portfolio-interview'&&/conditional rather than universal/i.test(record.detail)))
  assert.ok(economicsHonours.some(record=>record.field==='application-rounds'&&/January 31/.test(record.detail)))
})

test('MIT current degree-chart catalog reconciles every unique undergraduate row',()=>{
  const coverage=programCatalogCoverageForSchool('mit')!
  const names=programIdentitiesForSchool('mit').map(program=>program.officialName)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,55)
  assert.equal(coverage.verifiedCount,54)
  assert.equal(coverage.excludedCount,1)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(names.length,54)
  assert.ok(names.includes('Artificial Intelligence and Decision Making'))
  assert.ok(names.includes('Comparative Media Studies'))
  assert.ok(names.includes('Computer Science, Economics, and Data Science'))
  assert.ok(!names.some(name=>/Second\s*Major/i.test(name)))
})

test('Purdue mixed undergraduate index is fully classified without leaking non-bachelor rows',()=>{
  const coverage=programCatalogCoverageForSchool('purdue')!
  const programs=programIdentitiesForSchool('purdue')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,959)
  assert.equal(coverage.verifiedCount,298)
  assert.equal(coverage.excludedCount,661)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.equal(programs.length,298)
  assert.ok(programs.some(program=>program.officialName==='Agricultural Engineering, BSAGE'))
  assert.ok(programs.some(program=>program.officialName==='Biological Engineering, BSBE'))
  assert.ok(programs.every(program=>/,\s*(?:BA|BFA|BS|BSE|BS[A-Z]+)(?:\s*\([^)]*\))?$/i.test(program.officialName)))
  assert.ok(programs.every(program=>!/\b(?:Minor|Certificate|PHD|MS|CODO)\b/i.test(program.officialName)))
})

test('Purdue identity is pinned to West Lafayette rather than a similarly named branch',()=>{
  const purdue=allSchools.find(school=>school.id==='purdue')!
  assert.equal(purdue.institutionIdentity?.rorId,'https://ror.org/02dqehb95')
  assert.equal(purdue.institutionIdentity?.city,'West Lafayette')
  assert.equal(new URL(purdue.institutionIdentity?.officialHomepage||'').hostname.replace(/^www\./,''),'purdue.edu')
})

test('Cornell Programs A-Z catalog is reconciled across bachelor, minor and graduate rows',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-6')!
  const programs=programIdentitiesForSchool('catalog-united-states-6')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,430)
  assert.equal(coverage.verifiedCount,84)
  assert.equal(coverage.excludedCount,346)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(programs.some(program=>program.officialName==='Communication (BS)'))
  assert.ok(programs.some(program=>program.officialName==='Computer Science (BA)'))
  assert.ok(programs.some(program=>program.officialName==='Computer Science (BS)'))
  assert.ok(programs.every(program=>/\((?:BA|BS|BFA|BArch|BLA|BMus)(?:\/[A-Z]+)?\)$/i.test(program.officialName)))
})

test('Penn Programs A-Z catalog uses undergraduate bachelor-major metadata, not URL guesses',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-5')!
  const programs=programIdentitiesForSchool('catalog-united-states-5')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,642)
  assert.equal(coverage.verifiedCount,202)
  assert.equal(coverage.excludedCount,440)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(programs.some(program=>program.officialName==='Artificial Intelligence, BSE'))
  assert.ok(programs.some(program=>program.officialName==='Artificial Intelligence for Business, BS'))
  assert.ok(programs.every(program=>/,\s*(?:BA|BAAS|BAS|BFA|BS|BSE|BSN)(?::|$)/i.test(program.officialName)))
})

test('USC Acalog index is fully reconciled and retains exact media bachelor programs',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-17')!
  const programs=programIdentitiesForSchool('catalog-united-states-17')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,1150)
  assert.equal(coverage.verifiedCount,206)
  assert.equal(coverage.excludedCount,944)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(programs.some(program=>program.officialName==='Animation and Digital Arts (BFA)'))
  assert.ok(programs.some(program=>program.officialName==='Artificial Intelligence for Business (BS)'))
  assert.ok(programs.every(program=>/\((?:BA|BArch|BFA|BM|BS)\)$/i.test(program.officialName)))
})

test('Stanford paginated bulletin reconciles every program card across all pages',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-0')!
  const programs=programIdentitiesForSchool('catalog-united-states-0')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,349)
  assert.equal(coverage.verifiedCount,67)
  assert.equal(coverage.excludedCount,282)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(programs.some(program=>program.officialName==='Aeronautics and Astronautics (BS)'))
  assert.ok(programs.some(program=>program.officialName==='African and African American Studies (BA)'))
  assert.ok(programs.every(program=>/\((?:BA|BAS|BFA|BMus|BS)\)$/i.test(program.officialName)))
})

test('Yale official major list imports every current bachelor subject page',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-3')!
  const programs=programIdentitiesForSchool('catalog-united-states-3')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,74)
  assert.equal(coverage.verifiedCount,74)
  assert.equal(coverage.excludedCount,0)
  assert.ok(programs.some(program=>program.officialName==='Computer Science (B.A. or B.S.)'))
  assert.ok(programs.some(program=>program.officialName==='Engineering Sciences (Electrical) (B.A. or B.S.)'))
  assert.ok(programs.every(program=>/\(B\.(?:A|S)\.|B\.A\. or B\.S\.\)$/i.test(program.officialName)))
})

test('Princeton official A.B. and B.S.E. lists reconcile all departmental majors',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-2')!
  const programs=programIdentitiesForSchool('catalog-united-states-2')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,37)
  assert.equal(coverage.verifiedCount,37)
  assert.equal(coverage.excludedCount,0)
  assert.ok(programs.some(program=>program.officialName==='Computer Science (A.B.)'))
  assert.ok(programs.some(program=>program.officialName==='Computer Science - B.S.E.'))
  assert.ok(programs.every(program=>/\((?:A\.B\.|B\.S\.E\.)\)$|B\.S\.E\.$/i.test(program.officialName)))
})

test('UC Davis complete Programs and Degrees section distinguishes bachelor rows from minors and graduate degrees',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-27')!
  const programs=programIdentitiesForSchool('catalog-united-states-27')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,415)
  assert.equal(coverage.verifiedCount,125)
  assert.equal(coverage.excludedCount,290)
  assert.ok(programs.some(program=>program.officialName==='Cinema & Digital Media, Bachelor of Arts'))
  assert.ok(programs.some(program=>program.officialName==='Communication, Bachelor of Arts'))
  assert.ok(programs.every(program=>/Bachelor of (?:Arts|Science)/i.test(program.officialName)))
})

test('Michigan State undergraduate list retains every primary bachelor credential and excludes additional majors',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-43')!
  const programs=programIdentitiesForSchool('catalog-united-states-43')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,185)
  assert.equal(coverage.verifiedCount,178)
  assert.equal(coverage.excludedCount,7)
  assert.ok(programs.some(program=>program.officialName==='Advertising Creative (BA)'))
  assert.ok(programs.some(program=>program.officialName==='Games and Interactive Media (BA)'))
  assert.ok(programs.some(program=>program.officialName==='Nursing (BSN)'))
  assert.ok(programs.every(program=>/\((?:BA|BFA|BLA|BMUS|BS|BSN)\)$/i.test(program.officialName)))
})

test('Iowa State official undergraduate-major list is completely reconciled',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-42')!
  const programs=programIdentitiesForSchool('catalog-united-states-42')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,138)
  assert.equal(coverage.verifiedCount,126)
  assert.equal(coverage.excludedCount,12)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(programs.some(program=>program.officialName==='Advertising, B.A.'))
  assert.ok(programs.some(program=>program.officialName==='Journalism and Mass Communication, B.S.'))
  assert.ok(programs.some(program=>program.officialName==='Sports Media and Communication, B.A.'))
  assert.ok(programs.some(program=>program.officialName==='Biological Systems Engineering, B.S'))
  assert.ok(programs.every(program=>program.programUrl.startsWith('https://catalog.iastate.edu/')))
})

test('Wisconsin official undergraduate guide reconciles every major and certificate row',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-14')!
  const programs=programIdentitiesForSchool('catalog-united-states-14')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,340)
  assert.equal(coverage.verifiedCount,222)
  assert.equal(coverage.excludedCount,118)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(programs.some(program=>program.officialName==='Journalism, JBA'))
  assert.ok(programs.some(program=>program.officialName==='Journalism, JBS'))
  assert.ok(programs.some(program=>program.officialName==='Communication Arts, BA'))
  assert.ok(programs.some(program=>program.officialName==='Communication Arts, BS'))
  assert.ok(programs.every(program=>!/,\s*(?:Summer\s+)?Certificate\b/i.test(program.officialName)))
})

test('Minnesota Twin Cities Coursedog catalog reconciles all unique current program cards',()=>{
  const coverage=programCatalogCoverageForSchool('catalog-united-states-25')!
  const programs=programIdentitiesForSchool('catalog-united-states-25')
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.discoveredCount,875)
  assert.equal(coverage.verifiedCount,160)
  assert.equal(coverage.excludedCount,715)
  assert.equal(coverage.discoveredCount,coverage.verifiedCount+coverage.excludedCount)
  assert.ok(programs.some(program=>program.officialName==='Journalism B.A.'))
  assert.ok(programs.some(program=>program.officialName==='Communication Studies B.A.'))
  assert.ok(programs.some(program=>program.officialName==='Computer Science B.S. Comp.Sc.'))
  assert.ok(programs.some(program=>program.officialName==='Data Science B S D S'))
  assert.ok(programs.every(program=>program.programUrl.startsWith('https://umtc.catalog.prod.coursedog.com/programs/')))
})

test('RMIT catalog exposes distinct media and communication pathways', () => {
  const names=programIdentitiesForSchool('rmit').map(program=>program.officialName)
  assert.ok(names.includes('Bachelor of Journalism'))
  assert.ok(names.includes('Bachelor of Media'))
  assert.ok(names.includes('Bachelor of Design (Digital Media)'))
  assert.ok(names.includes('Bachelor of Design (Animation and Interactive Media)'))
  assert.ok(names.includes('Bachelor of Professional Communication'))
  assert.ok(names.includes('Bachelor of Digital Design'))
})

test('UTS catalog exposes complete official bachelor pathways', () => {
  const names=programIdentitiesForSchool('uts').map(program=>program.officialName)
  assert.equal(names.length,154)
  assert.ok(names.includes('Bachelor of Communication in Digital and Social Media'))
  assert.ok(names.some(name=>name.includes('Bachelor of Communication')))
  assert.ok(names.some(name=>name.includes('Bachelor of Engineering')))
})

test('QUT catalog contains the full current communication major set', () => {
  const names=programIdentitiesForSchool('qut').map(program=>program.officialName)
  assert.ok(names.includes('Bachelor of Communication (Media and Communication Industries)'))
  assert.ok(names.includes('Bachelor of Communication (Journalism)'))
  assert.ok(names.includes('Bachelor of Communication (Screen Industries)'))
  assert.ok(names.includes('Bachelor of Communication (Promotional Communication)'))
  assert.ok(names.includes('Bachelor of Communication (Media and Communication Industries)/Bachelor of Laws (Honours)'))
  assert.ok(names.includes('Bachelor of Data Science (Artificial Intelligence and Machine Learning)'))
  assert.ok(names.includes('Bachelor of Games and Interactive Environments (Game Design)'))
  assert.ok(names.includes('Bachelor of Science Advanced (Honours) (Physics)'))
  assert.equal(names.filter(name=>name==='Bachelor of Design (Industrial Design)/Bachelor of Engineering (Honours)').length,1)
})

test('legitimate program names containing blacklist substrings remain visible', () => {
  const names=programIdentitiesForSchool('qut').map(program=>program.officialName)
  assert.ok(names.includes('Bachelor of Justice (Criminology and Violence Prevention)'))
})

test('catalog-aware research candidates name exact discovered programs', () => {
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'proposedMajors',['Art History and Curating'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const monash=report.researchCandidates?.find(item=>item.school.id==='monash')
  assert.ok(monash)
  assert.match(monash.rationale,/Art History and Curating/)
  assert.match(monash.rationale,/complete official catalog/)
  assert.ok(monash.exactPrograms?.some(program=>program.officialName==='Art History and Curating'))
  assert.ok(monash.exactPrograms?.every(program=>program.programUrl.startsWith('https://www.monash.edu/')))
  assert.match(report.markdown,/\[Art History and Curating\]\(https:\/\/www\.monash\.edu\//)
  const australiaStrategy=report.countryStrategy.find(item=>item.country==='Australia')
  const verifiedExactCount=report.recommendations.length+new Set((report.researchCandidates||[]).flatMap(candidate=>(candidate.exactPrograms||[]).map(program=>program.programUrl)).filter(url=>!report.recommendations.some(item=>item.programRecord?.programUrl===url))).size
  assert.ok(verifiedExactCount>0)
  assert.match(australiaStrategy?.evidence.join(' ')||'',new RegExp(`${verifiedExactCount} exact undergraduate program identities are verified`))
  assert.doesNotMatch(australiaStrategy?.evidence.join(' ')||'',/0 exact undergraduate program identities are verified/)
})

test('country roles count verified exact research programs instead of only tiered recommendations',()=>{
  let profile=completeProfile(['Canada'],['none'],'media')
  profile=set(profile,'proposedMajors',['Journalism'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const researchProgramCount=new Set((report.researchCandidates||[]).flatMap(candidate=>(candidate.exactPrograms||[]).map(program=>program.programUrl))).size
  assert.ok(researchProgramCount>0)
  const canada=report.countryStrategy.find(item=>item.country==='Canada')
  assert.ok(canada)
  assert.match(canada!.evidence.join(' '),new RegExp(`${researchProgramCount} exact undergraduate program identities are verified`))
  assert.equal(verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],'Canada').verifiedProgramTotal,researchProgramCount)
})

test('localized destination labels still resolve country-level verified program totals',()=>{
  const report=engine.generateReport(completeProfile(['Australia'],['none'],'media'),'zh-CN','CNY',convert)
  const english=verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],'Australia')
  const localized=verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],'澳大利亚')
  assert.ok(english.verifiedProgramTotal>0)
  assert.deepEqual(localized,english)
})

test('localized European country labels resolve verified program totals',()=>{
  const report=engine.generateReport(completeProfile(['Europe'],['none'],'business'),'zh-CN','CNY',convert)
  const italy=verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],'Italy')
  const localizedItaly=verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],'意大利')
  assert.deepEqual(localizedItaly,italy)
})

test('country strategy persists non-zero program coverage for report restoration',()=>{
  const report=engine.generateReport(completeProfile(['Australia'],['none'],'media'),'zh-CN','CNY',convert)
  const australia=report.countryStrategy.find(item=>item.country==='Australia')
  assert.ok(australia)
  assert.ok((australia.verifiedProgramCount||0)>0)
  assert.equal(australia.verifiedProgramCount,verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],'Australia').verifiedProgramTotal)
  assert.equal(australia.fullyComparedProgramCount,verifiedProgramsForDestination(report.recommendations,report.researchCandidates||[],'Australia').comparisonCount)
})

test('saved legacy recommendations still count as verified comparison projects without a program URL',()=>{
  const report=engine.generateReport(completeProfile(['Australia'],['none'],'media'),'en','CNY',convert)
  assert.ok(report.recommendations.length>0)
  const legacyReport={...report,recommendations:report.recommendations.map(item=>({...item,programRecord:undefined})),researchCandidates:[]}
  const counts=reportPortfolioCounts(legacyReport)
  assert.equal(counts.verifiedProgramTotal,legacyReport.recommendations.length)
  assert.equal(counts.researchProgramCount,0)
})

test('dentistry catalog programs receive cautious preliminary tiers instead of a zero-zero-zero portfolio',()=>{
  const report=engine.generateReport(dentistryProfile(),'zh-CN','CNY',convert)
  const portfolio=reportPortfolioCounts(report)
  const researchPrograms=(report.researchCandidates||[]).flatMap(candidate=>candidate.exactPrograms||[])
  const classified=researchPrograms.filter(program=>program.preliminaryAssessment)
  assert.ok(researchPrograms.length>0)
  assert.ok(classified.length>0)
  assert.equal(portfolio.preliminaryProgramCount,new Set(classified.map(program=>program.programUrl)).size)
  assert.equal(portfolio.counts.reach+portfolio.counts.match+portfolio.counts.safety,report.recommendations.length+portfolio.preliminaryProgramCount)
  assert.notDeepEqual(portfolio.counts,{reach:0,match:0,safety:0})
  assert.ok(classified.every(program=>program.preliminaryAssessment!.confidence!=='medium'||program.preliminaryAssessment!.confidenceScore>=.55))
  assert.ok(classified.every(program=>program.preliminaryAssessment!.evidenceCoverage.completed>=1))
  assert.ok(classified.every(program=>program.preliminaryAssessment!.evidenceCoverage.total===6))
  assert.equal(classified.some(program=>/medicine|surgery/i.test(program.officialName)&&!/dent/i.test(program.officialName)),false)
})

test('catalog projects without an academic selectivity basis remain unclassified',()=>{
  let profile=completeProfile(['United States'],['none'],'media')
  profile=set(profile,'proposedMajors',['Journalism'])
  profile=set(profile,'standardizedTests',[{name:'SAT',estimated:true}])
  profile=set(profile,'testPlan','planning')
  const report=engine.generateReport(profile,'en','CNY',convert)
  const unclassified=(report.researchCandidates||[]).flatMap(candidate=>candidate.exactPrograms||[]).filter(program=>!program.preliminaryAssessment)
  assert.ok(unclassified.length>0)
  assert.equal(reportPortfolioCounts(report).unclassifiedResearchProgramCount,new Set(unclassified.map(program=>program.programUrl)).size)
})

test('low-evidence institution proxies cannot label a catalog program as safer',()=>{
  let profile=completeProfile(['Canada'],['none'],'computing')
  profile=set(profile,'academicScore','IB predicted 40')
  profile=set(profile,'proposedMajors',['Computer Science and Artificial Intelligence'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const proxyAssessments=(report.researchCandidates||[]).flatMap(candidate=>(candidate.exactPrograms||[]).flatMap(program=>{
    const assessment=program.preliminaryAssessment
    return assessment&&assessment.evidenceCoverage.fields.academic!=='verified'?[assessment]:[]
  }))
  assert.ok(proxyAssessments.length>0)
  assert.equal(proxyAssessments.some(assessment=>assessment.tier==='safety'),false)
})

test('high-achieving students can still receive evidence-bounded preliminary reaches',()=>{
  let profile=completeProfile(['United States'],['none'],'computing')
  profile=set(profile,'academicScore','IB predicted 40')
  profile=set(profile,'priorityTradeoffs','brand')
  profile=set(profile,'standardizedTests',[{name:'SAT',overall:1510,estimated:false}])
  profile=set(profile,'testPlan','completed')
  const report=engine.generateReport(profile,'en','CNY',convert)
  const mit=report.researchCandidates?.find(candidate=>candidate.school.id==='mit')
  const assessments=(mit?.exactPrograms||[]).flatMap(program=>program.preliminaryAssessment?[program.preliminaryAssessment]:[])
  assert.ok(assessments.length>0)
  assert.ok(assessments.every(assessment=>assessment.tier==='reach'))
  assert.ok(assessments.every(assessment=>assessment.basis.some(value=>/selectivity safeguard|highly competitive/i.test(value))))
})

test('ranking evidence alone cannot turn an institution proxy into a preliminary reach',()=>{
  let profile=completeProfile(['Canada'],['none'],'computing')
  profile=set(profile,'academicScore','IB predicted 40')
  profile=set(profile,'proposedMajors',['Computer Science and Artificial Intelligence'])
  profile=set(profile,'targetInstitutions',['McGill University'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const mcgill=report.researchCandidates?.find(candidate=>candidate.school.id==='mcgill')
  const assessment=mcgill?.exactPrograms?.find(program=>program.preliminaryAssessment)?.preliminaryAssessment
  assert.ok(assessment)
  assert.equal(assessment.tier,'match')
  assert.equal(assessment.basis.some(value=>/selectivity safeguard/i.test(value)),false)
})

test('formal recommendation tiers remain unchanged when preliminary catalog tiers are added',()=>{
  const report=engine.generateReport(completeProfile(['Australia'],['none'],'media'),'en','CNY',convert)
  const formal={reach:0,match:0,safety:0}
  report.recommendations.forEach(item=>formal[item.tier]++)
  const portfolio=reportPortfolioCounts(report)
  assert.equal(portfolio.counts.reach-formal.reach,[...(report.researchCandidates||[]).flatMap(candidate=>candidate.exactPrograms||[])].filter(program=>program.preliminaryAssessment?.tier==='reach').length)
  assert.equal(report.recommendations.length,formal.reach+formal.match+formal.safety)
})

test('Grade 9 catalog tiers are low-confidence exploration rather than formal admission judgments',()=>{
  const report=engine.generateReport(dentistryProfile('Grade 9'),'en','CNY',convert)
  const assessments=(report.researchCandidates||[]).flatMap(candidate=>(candidate.exactPrograms||[]).flatMap(program=>program.preliminaryAssessment?[program.preliminaryAssessment]:[]))
  assert.ok(assessments.length>0)
  assert.ok(assessments.every(assessment=>assessment.confidence==='low'&&assessment.confidenceScore<=.45))
  assert.ok(assessments.every(assessment=>assessment.basis.some(value=>/exploration|early-year/i.test(value))))
  assert.equal(assessments.some(assessment=>assessment.tier==='safety'),false)
})

test('generic institution tags cannot replace an exact verified program match', () => {
  const report = engine.generateReport(completeProfile(['Australia'], ['none'], 'media'), 'en', 'CNY', convert)
  assert.equal(report.recommendations.some(item => ['monash', 'unsw'].includes(item.school.id)), false)
  assert.ok(report.recommendations.find(item=>item.school.id==='melbourne')?.program.includes('Media and Communications major'))
  assert.ok(report.recommendations.every(item => item.specializationFit.level !== 'broad'))
})

test('hard budget constraints keep relevant programs visible with explicit cost conditions', () => {
  let profile = completeProfile(['Australia'], ['none'], 'media')
  profile = set(profile, 'budget', { amount: 100000, currency: 'CNY', period: 'year', includesLiving: true })
  const report = engine.generateReport(profile, 'en', 'CNY', convert)
  assert.ok(report.recommendations.length > 0)
  assert.ok(report.recommendations.every(item => item.budgetStatus === 'over'))
  assert.ok(report.recommendations.every(item => item.risks.some(risk => /budget|预算|預算/i.test(risk))))
})

test('program fee evidence maps to exact official program URLs without institution averages', () => {
  const qut=costEvidenceForProgramUrl('qut','https://www.qut.edu.au/courses/bachelor-of-communication-media-and-communication-industries?international')
  assert.equal(qut?.status,'verified-fixed')
  assert.equal(qut?.currency,'AUD')
  assert.equal(qut?.max,41600)
  assert.equal(qut?.academicYear,'2027')
  assert.equal(qut?.audience,'international')
  assert.match(qut?.rawStatement||'',/41,600 per year full-time \(96 credit points\)/)
  const coverage=programCostCoverageForSchool('qut')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,244)
  assert.equal(coverage.evidenceCount,244)
  assert.equal(coverage.catalogProgramCount,coverage.evidenceCount+coverage.excludedCount+coverage.unresolvedCount)
  assert.equal(coverage.unresolvedCount,0)
})

test('fee coverage inherits explicit catalog exclusions instead of reporting them as unresolved programs',()=>{
  const polyu=programCostCoverageForSchool('polyu')!
  assert.equal(polyu.catalogProgramCount,195)
  assert.equal(polyu.excludedCount,92)
  assert.equal(polyu.evidenceCount,103)
  assert.equal(polyu.status,'complete')
  assert.equal(polyu.unresolvedCount,0)
  const hkust=programCostCoverageForSchool('hkust')!
  assert.equal(hkust.catalogProgramCount,52)
  assert.equal(hkust.excludedCount,2)
  assert.equal(hkust.evidenceCount,50)
  assert.equal(hkust.status,'complete')
  assert.equal(hkust.unresolvedCount,0)
})

test('QUT closes all exact application fields without leaking Acting, career portfolios or generic English scores',()=>{
  const coverage=programRequirementCoverageForSchool('qut')!
  const programs=programIdentitiesForSchool('qut')
  const evidenceFor=(name:string)=>requirementEvidenceForProgramIdentity('qut',programs.find(program=>program.officialName===name)!)
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,244)
  assert.equal(coverage.evidenceCount,1220)
  assert.equal(coverage.unresolvedCount,0)
  const media=evidenceFor('Bachelor of Communication (Media and Communication Industries)')
  assert.equal(media.length,5)
  assert.ok(media.some(record=>record.field==='academic'&&/threshold of 70/.test(record.detail)))
  assert.ok(media.some(record=>record.field==='language'&&/IELTS Academic overall 6\.5/.test(record.detail)&&/TOEFL iBT overall 79/.test(record.detail)))
  assert.ok(media.some(record=>record.field==='portfolio-interview'&&record.status==='official-not-published'))
  assert.ok(media.every(record=>!/audition score|Acceptd|6 October 2026/.test(record.detail)))
  const acting=evidenceFor('Bachelor of Creative Arts (Acting)')
  assert.ok(acting.some(record=>record.field==='portfolio-interview'&&/Acceptd/.test(record.detail)&&/monologue/.test(record.detail)&&/duologue/.test(record.detail)))
  assert.ok(acting.some(record=>record.field==='application-rounds'&&/6 October 2026/.test(record.detail)))
  const nursing=evidenceFor('Bachelor of Nursing')
  assert.ok(nursing.some(record=>record.field==='language'&&/IELTS Academic overall 7/.test(record.detail)&&/PTE Academic overall 66/.test(record.detail)))
  const podiatry=evidenceFor('Bachelor of Podiatry - Graduate Entry')
  assert.ok(podiatry.some(record=>record.field==='language'&&/IELTS Academic overall 7/.test(record.detail)&&/TOEFL iBT overall 98/.test(record.detail)))
  assert.ok(podiatry.some(record=>record.field==='application-rounds'&&/21 April/.test(record.detail)&&/16 April/.test(record.detail)&&/not conflated/.test(record.note)))
  const design=evidenceFor('Bachelor of Design (Visual Communication)')
  assert.ok(design.some(record=>record.field==='portfolio-interview'&&record.status==='official-not-published'))
})

test('UQ fee coverage closes every exact catalog row without substituting an institution average',()=>{
  const coverage=programCostCoverageForSchool('catalog-australia-2')!
  assert.equal(coverage.status,'complete')
  assert.equal(coverage.catalogProgramCount,157)
  assert.equal(coverage.evidenceCount,157)
  assert.equal(coverage.unresolvedCount,0)
  assert.equal(coverage.catalogProgramCount,coverage.evidenceCount+coverage.excludedCount+coverage.unresolvedCount)
  assert.equal(coverage.notPublishedCount,3)
  const wildlife=costEvidenceForProgramUrl('catalog-australia-2','https://study.uq.edu.au/study-options/programs/bachelor-wildlife-science-2582')
  assert.equal(wildlife?.status,'official-not-published')
  const education=costEvidenceForProgramUrl('catalog-australia-2','https://study.uq.edu.au/study-options/programs/bachelor-education-secondary-2312')
  assert.equal(education?.status,'verified-indicative')
  assert.equal(education?.max,48080)
})

test('publisher ranking history preserves five editions and tied ranks without cross-publisher merging',()=>{
  const mit=rankingsForSchool('mit').filter(item=>item.publisher==='QS'&&item.dimension==='overall')
  assert.deepEqual(mit.map(item=>item.editionYear),[2027,2026,2025,2024,2023])
  assert.ok(mit.every(item=>item.rank===1&&item.sourceUrl.startsWith('https://www.topuniversities.com/')))
  assert.ok(mit.every(item=>item.sourceInstitutionName==='Massachusetts Institute of Technology (MIT)'))
  assert.ok(mit.every(item=>item.sourceInstitutionUrl==='https://www.topuniversities.com/universities/massachusetts-institute-technology-mit'))
  assert.ok(mit.every(item=>item.matchConfidence===1))
  const imperial2027=rankingsForSchool('imperial').find(item=>item.publisher==='QS'&&item.editionYear===2027)
  assert.equal(imperial2027?.rankType,'tied')
  assert.equal(imperial2027?.rank,2)
  const coverage=rankingCoverageForSchool('mit').find(item=>item.publisher==='QS')
  assert.equal(coverage?.status,'complete')
  assert.equal(coverage?.verifiedYears.length,5)
})

test('THE and HKU U.S. News history use five edition-specific publisher records',()=>{
  const hkuThe=rankingsForSchool('hku').filter(item=>item.publisher==='THE'&&item.dimension==='overall')
  assert.deepEqual(hkuThe.map(item=>item.editionYear),[2026,2025,2024,2023,2022])
  assert.equal(hkuThe[0].rank,33)
  assert.ok(hkuThe.every(item=>item.sourceUrl.startsWith('https://www.timeshighereducation.com/json/ranking_tables/')))
  assert.equal(rankingCoverageForSchool('hku').find(item=>item.publisher==='THE')?.status,'complete')
  const hkuUsNews=rankingsForSchool('hku').filter(item=>item.publisher==='US News Global'&&item.dimension==='overall')
  assert.deepEqual(hkuUsNews.map(item=>item.editionYear),[2026,2024,2023,2022,2021])
  assert.deepEqual(hkuUsNews.map(item=>item.rank),[40,44,55,76,83])
  assert.deepEqual(hkuUsNews.slice(1).map(item=>item.countryRank),[2,2,1,1])
  assert.match(hkuUsNews[1].note,/archived original U\.S\. News (?:edition table|institution profile)/)
  assert.ok(hkuUsNews.slice(1).every(item=>item.sourceUrl.startsWith('https://web.archive.org/web/')))
  const usCoverage=rankingCoverageForSchool('hku').find(item=>item.publisher==='US News Global')
  assert.equal(usCoverage?.status,'complete')
  assert.deepEqual(usCoverage?.verifiedYears,[2026,2024,2023,2022,2021])
})

test('ranking coverage remains explicit when the institution universe expands',()=>{
  const theRecords=institutionRankingEvidence.filter(item=>item.publisher==='THE')
  const usNewsRecords=institutionRankingEvidence.filter(item=>item.publisher==='US News Global')
  const theSchoolIds=new Set(institutionRankingEvidence.filter(item=>item.publisher==='THE').map(item=>item.schoolId))
  const usNewsSchoolIds=new Set(institutionRankingEvidence.filter(item=>item.publisher==='US News Global').map(item=>item.schoolId))
  assert.equal(theRecords.length,theSchoolIds.size*5)
  assert.equal(theRecords.filter(item=>item.editionYear===2026).length,theSchoolIds.size)
  assert.equal(theRecords.filter(item=>item.editionYear===2025).length,theSchoolIds.size)
  assert.equal(theRecords.filter(item=>item.editionYear===2024).length,theSchoolIds.size)
  assert.equal(theRecords.filter(item=>item.editionYear===2023).length,theSchoolIds.size)
  assert.equal(theRecords.filter(item=>item.editionYear===2022).length,theSchoolIds.size)
  assert.equal(usNewsRecords.filter(item=>item.editionYear===2026).length,usNewsSchoolIds.size)
  assert.ok(theSchoolIds.size<=allSchools.length)
  assert.ok(usNewsSchoolIds.size<=allSchools.length)
  assert.ok(allSchools.filter(school=>theSchoolIds.has(school.id)).every(school=>rankingCoverageForSchool(school.id).some(item=>item.publisher==='THE')))
  assert.ok(allSchools.filter(school=>usNewsSchoolIds.has(school.id)).every(school=>rankingCoverageForSchool(school.id).some(item=>item.publisher==='US News Global')))
})

test('ranking database summaries expose each publisher independently',async()=>{
  const {rankingPublisherSummaries}=await import('../src/data/rankings')
  const the=rankingPublisherSummaries.find(item=>item.publisher==='THE')
  const usNews=rankingPublisherSummaries.find(item=>item.publisher==='US News Global')
  assert.equal(the?.records,(the?.institutions||0)*5)
  assert.equal(the?.currentEditionInstitutions,the?.institutions)
  assert.equal(the?.completeFiveYearSeries,the?.institutions)
  assert.equal(usNews?.currentEditionInstitutions,usNews?.institutions)
  assert.ok((usNews?.records||0)>(usNews?.institutions||0))
})

test('U.S. News current reconciliation resolves Hong Kong aliases and comma-formatted ranks',()=>{
  const cityu=rankingsForSchool('cityu-hk').find(item=>item.publisher==='US News Global'&&item.editionYear===2026)
  const cuhk=rankingsForSchool('catalog-hong-kong-0').find(item=>item.publisher==='US News Global'&&item.editionYear===2026)
  const hkmu=rankingsForSchool('catalog-hong-kong-4').find(item=>item.publisher==='US News Global'&&item.editionYear===2026)
  assert.equal(cityu?.rank,47)
  assert.equal(cityu?.sourceInstitutionName,'City University Hong Kong')
  assert.equal(cuhk?.rank,28)
  assert.equal(cuhk?.sourceInstitutionName,'Chinese University Hong Kong')
  assert.equal(hkmu?.rank,1738)
  assert.equal(hkmu?.rankType,'tied')
})

test('a partial U.S. News maintenance run cannot erase previously verified edition records',async()=>{
  const adapter=await readFile(new URL('../scripts/adapters/usnews-global-rankings.ts',import.meta.url),'utf8')
  assert.match(adapter,/previousSelectedByKey/)
  assert.match(adapter,/new Map\(\[\.\.\.previousSelectedByKey\.values\(\),\.\.\.resolvedEditionRecords\]/)
  assert.match(adapter,/currentManifest\.records\.filter\(record=>record\.editionYear===2026\)/)
  assert.doesNotMatch(adapter,/currentBySchool=new Map\(records\.map/)
  assert.match(adapter,/unwrapArchiveUrl/)
  assert.match(adapter,/fetchCdxSnapshots\(edition,canonicalPublisherUrl\)/)
  assert.match(adapter,/cachedProfilesOnly/)
  assert.match(adapter,/recordFromProfile\(school\.id,edition,entityId,cache\)/)
})

test('QS publisher entity identities prevent QUT and UQ ranking collisions',()=>{
  const qut=rankingsForSchool('qut').filter(item=>item.publisher==='QS'&&item.dimension==='overall')
  const uq=rankingsForSchool('catalog-australia-2').filter(item=>item.publisher==='QS'&&item.dimension==='overall')
  assert.ok(qut.every(item=>item.sourceInstitutionName==='Queensland University of Technology (QUT)'))
  assert.ok(qut.every(item=>item.sourceInstitutionUrl.endsWith('/universities/queensland-university-technology-qut')))
  assert.ok(uq.every(item=>item.sourceInstitutionName==='The University of Queensland'))
  assert.ok(uq.every(item=>item.sourceInstitutionUrl.endsWith('/universities/university-queensland')))
  assert.notDeepEqual(qut.map(item=>item.rank),uq.map(item=>item.rank))
})

test('QS five-year evidence now covers the broad institution universe rather than a small hand-picked set',()=>{
  const completeSchoolIds=new Set<string>()
  for(const question of ['qut','rmit','uts','monash','deakin','catalog-australia-2','macquarie']){
    const rows=rankingsForSchool(question).filter(item=>item.publisher==='QS'&&item.dimension==='overall')
    assert.deepEqual(rows.map(item=>item.editionYear),[2027,2026,2025,2024,2023])
    completeSchoolIds.add(question)
  }
  assert.ok(completeSchoolIds.size>=7)
})

test('a catalog-only Canada profile searches all verified institutions, not only legacy seed schools',()=>{
  let profile=completeProfile(['Canada'],['none'],'computing')
  profile=set(profile,'proposedMajors',['Computer Science'])
  profile=set(profile,'priorityTradeoffs','brand')
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.researchCandidates?.length)
  assert.ok(report.researchCandidates?.some(item=>/QS:|THE:|U\.S\. News:/.test(item.institutionRankingEvidence||'')))
  assert.ok(report.researchCandidates?.flatMap(item=>item.exactPrograms||[]).some(program=>/Computer Science/i.test(program.officialName)))
})

test('research candidates never infer budget fit from institution-level fee estimates', () => {
  let profile=completeProfile(['Canada'],['none'],'computing')
  profile=set(profile,'budgetScope','tuition-only')
  profile=set(profile,'budget',{amount:700000,currency:'CNY',period:'year',includesLiving:false})
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok(report.researchCandidates?.length)
  for(const candidate of report.researchCandidates||[]){
    const hasExactNumericFee=(candidate.exactPrograms||[]).some(program=>program.costEvidence&&(program.costEvidence.status==='verified-fixed'||program.costEvidence.status==='verified-range'||program.costEvidence.status==='verified-indicative')&&program.costEvidence.max&&program.costEvidence.currency)
    if(hasExactNumericFee)assert.notEqual(candidate.budgetSignal,'unknown')
    else assert.equal(candidate.budgetSignal,'unknown')
  }
})

test('missing program-level coverage produces research candidates rather than a no-school conclusion', () => {
  const report = engine.generateReport(completeProfile(['Canada'], ['none'], 'computing'), 'en', 'CNY', convert)
  assert.equal(report.recommendations.length, 0)
  assert.ok((report.researchCandidates||[]).length >= 3)
  assert.ok(report.researchCandidates?.every(item=>item.school.country==='Canada'))
  assert.match(report.decisionSummary.headline,/candidate-research mode/i)
  assert.ok(report.dataGaps.some(item=>item.includes('data-coverage limit')))
})

test('exact subject hits are retained while destination research fills a comparable shortlist', () => {
  let profile=completeProfile(['Canada'],['none'],'computing')
  profile=set(profile,'majorInterests',['creative'])
  profile=set(profile,'proposedMajors',['Architecture'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.ok((report.researchCandidates||[]).length>=3)
  const dalhousie=report.researchCandidates?.find(item=>item.school.id==='catalog-canada-6')
  assert.ok(dalhousie?.exactPrograms?.some(program=>program.officialName==='Architecture (BEDS)'))
  const exploration=report.researchCandidates?.filter(item=>!item.exactPrograms?.length)||[]
  assert.ok(exploration.length>=1)
  assert.ok(exploration.every(item=>item.rationale.includes('destination-exploration candidate')))
  assert.ok(exploration.every(item=>item.rationale.includes('no subject-fit conclusion')))
})

test('free text preserves a specific media specialization as program evidence', () => {
  const question = questions.find(item => item.field === 'majorInterests')!
  const result = parseAnswer(createProfile(), question, '我想在澳洲读数字媒体和社交媒体传播，希望有行业实习', [], 'zh-CN')
  assert.deepEqual(result.profile.countries.value, ['Australia'])
  assert.ok(result.profile.proposedMajors.value?.includes('Digital and Social Media'))
  assert.ok(result.profile.majorInterests.value?.includes('creative'))
})

test('subject-fit priority puts QUT first for broad communication because subject evidence is separate from brand', () => {
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'proposedMajors',['Communication / Media'])
  profile=set(profile,'priorityTradeoffs','fit')
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.equal(report.recommendations[0].school.id,'qut')
  assert.match(report.recommendations[0].subjectStrengthEvidence,/Australia/)
})

test('digital social and screen production materially reorder the shortlist', () => {
  let digital=completeProfile(['Australia'],['none'],'media')
  digital=set(digital,'proposedMajors',['Digital and Social Media'])
  digital=set(digital,'learningStyle',['project','coop','flexible'])
  digital=set(digital,'priorityTradeoffs','fit')
  const digitalReport=engine.generateReport(digital,'en','CNY',convert)
  assert.equal(digitalReport.recommendations[0].school.id,'uts')
  let screen=completeProfile(['Australia'],['none'],'media')
  screen=set(screen,'proposedMajors',['Screen / Media Production'])
  screen=set(screen,'learningStyle',['project','small'])
  screen=set(screen,'skillComfort',['visual','writing','team'])
  screen=set(screen,'priorityTradeoffs','fit')
  const screenReport=engine.generateReport(screen,'en','CNY',convert)
  assert.ok(['rmit','macquarie'].includes(screenReport.recommendations[0].school.id))
  assert.notDeepEqual(digitalReport.recommendations.map(item=>item.school.id),screenReport.recommendations.map(item=>item.school.id))
})

test('short generic catalog tags cannot become exact digital-social-media matches',()=>{
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'proposedMajors',['Digital and Social Media'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const programs=(report.researchCandidates||[]).flatMap(candidate=>candidate.exactPrograms||[])
  assert.equal(programs.some(program=>program.officialName==='Bachelor of Arts'),false)
  assert.ok(programs.some(program=>/Digital.*(?:Social|Media)|Social.*Media/i.test(program.officialName)))
})

test('brand and fit tradeoffs produce different ordering', () => {
  let fit=completeProfile(['Australia'],['none'],'media')
  fit=set(fit,'proposedMajors',['Communication / Media'])
  fit=set(fit,'priorityTradeoffs','fit')
  const brand=set(fit,'priorityTradeoffs','brand')
  const fitOrder=engine.generateReport(fit,'en','CNY',convert).recommendations.map(item=>item.school.id)
  const brandOrder=engine.generateReport(brand,'en','CNY',convert).recommendations.map(item=>item.school.id)
  assert.notDeepEqual(fitOrder,brandOrder)
  assert.equal(brandOrder[0],'melbourne')
  assert.equal(fitOrder[0],'qut')
})

test('a specific digital and social media request does not let brand override exact specialisation', () => {
  let profile=completeProfile(['Australia'],['none'],'media')
  profile=set(profile,'proposedMajors',['Digital and Social Media'])
  profile=set(profile,'priorityTradeoffs','brand')
  const report=engine.generateReport(profile,'en','CNY',convert)
  assert.equal(report.recommendations[0].school.id,'uts')
  assert.equal(report.recommendations.some(item=>item.school.id==='melbourne'),false)
})

test('dentistry matching does not misclassify general medicine or surgery degrees as dental programs',()=>{
  let profile=completeProfile(['Hong Kong'],['none'],'lifescience')
  profile=set(profile,'proposedMajors',['Dentistry / Dental Surgery'])
  profile=set(profile,'priorityTradeoffs','fit')
  const report=engine.generateReport(profile,'en','CNY',convert)
  const programs=(report.researchCandidates||[]).flatMap(candidate=>candidate.exactPrograms||[])
  assert.equal(programs.some(program=>/Bachelor of Dental Surgery/i.test(program.officialName)),true)
  assert.equal(programs.some(program=>/Medicine and Bachelor of Surgery/i.test(program.officialName)),false)
})

test('explicit dentistry prevents broad life-science programs from filling the report',()=>{
  let profile=dentistryProfile('Grade 11')
  profile=set(profile,'countries',['United States','Hong Kong'])
  profile=set(profile,'majorInterests',['lifescience'])
  const report=engine.generateReport(profile,'zh-CN','CNY',convert)
  const programs=[...report.recommendations.map(item=>item.program),...(report.researchCandidates||[]).flatMap(candidate=>(candidate.exactPrograms||[]).map(program=>program.officialName))]
  assert.ok(programs.some(program=>/Dental Surgery|Dentistry|\bBDS\b|\bDDS\b|\bDMD\b/i.test(program)))
  assert.equal(programs.some(program=>/Cellular and Molecular Biomedical|Veterinary and Biomedical|Biological Sciences M\.B\.S\./i.test(program)),false)
  assert.match(report.decisionSummary.headline,/Dentistry|Dental Surgery|牙医|牙科/i)
  assert.match(report.countryStrategy.find(item=>item.country==='United States')!.rationale,/pre-dental|DDS\/DMD/i)
})

test('every explicit specialisation uses the same no-broad-substitution contract',()=>{
  const cases:Array<{subject:string;broad:string;countries:string[]}>= [
    {subject:'Architecture',broad:'creative',countries:['Canada']},
    {subject:'Journalism',broad:'creative',countries:['Canada']},
    {subject:'Computer Science and Artificial Intelligence',broad:'computing',countries:['United States']},
    {subject:'Digital and Social Media',broad:'creative',countries:['Australia']},
  ]
  for(const scenario of cases){
    let profile=completeProfile(scenario.countries,['none'],scenario.broad==='creative'?'media':'computing')
    profile=set(profile,'proposedMajors',[scenario.subject])
    if(scenario.countries.includes('United States')){
      profile=set(profile,'standardizedTests',[{name:'SAT',overall:1480,estimated:false}])
      profile=set(profile,'testPlan','completed')
    }
    assert.equal(reportReadiness(profile).ready,true,`${scenario.subject}: ${reportReadiness(profile).missingCritical.join(', ')}`)
    const report=engine.generateReport(profile,'en','CNY',convert)
    assert.match(report.decisionSummary.headline,new RegExp(scenario.subject.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'))
    assert.ok(report.recommendations.every(item=>item.specializationFit.level!=='broad'))
    assert.ok((report.researchCandidates||[]).flatMap(candidate=>candidate.exactPrograms||[]).every(program=>(program.fitScore||0)>=72))
  }
})

test('free-text answers map common priority and learning phrases to canonical values', () => {
  let profile=createProfile()
  const tradeoff=questions.find(item=>item.field==='priorityTradeoffs')!
  profile=parseAnswer(profile,tradeoff,'我更看重学校综合品牌和排名',[],'zh-CN').profile
  assert.equal(profile.priorityTradeoffs.value,'brand')
  const learning=questions.find(item=>item.field==='learningStyle')!
  profile=parseAnswer(profile,learning,'我喜欢项目制实践，也希望有实习和灵活跨学科选课',[],'zh-CN').profile
  assert.deepEqual(profile.learningStyle.value,['project','coop','flexible'])
})

test('free text structures competition and summer school evidence without inventing prestige', () => {
  const question=questions.find(item=>item.field==='activityEvidence')!
  const parsed=parseAnswer(createProfile(),question,'John Locke Essay Competition, finalist, organised by John Locke Institute, 4 months; USC summer school, 3 weeks, produced a short documentary',[],'en')
  assert.equal(parsed.profile.activityEvidence.value?.length,2)
  assert.equal(parsed.profile.activityEvidence.value?.[0].type,'competition')
  assert.equal(parsed.profile.activityEvidence.value?.[1].type,'summer-school')
  assert.ok(parsed.profile.activityEvidence.value?.[1].outputs.includes('screen-work'))
})

test('activity evidence cannot overwrite budget or silently confirm a major', () => {
  let profile = createProfile()
  profile = set(profile, 'budget', { amount: 700000, currency: 'CNY', period: 'year', includesLiving: true })
  profile = set(profile, 'majorInterests', ['creative'])
  const question = questions.find(item => item.field === 'activityEvidence')!
  const parsed = parseAnswer(profile, question, 'D&AD New Blood Awards，团队项目入围 shortlist，持续 6 个月，我负责受众研究、传播策略与短片剪辑，产出完整 campaign deck 和 3 分钟纪录短片。', [], 'zh-CN')
  assert.equal(parsed.profile.budget.value?.amount, 700000)
  assert.equal(parsed.profile.proposedMajors.value, null)
  assert.equal(parsed.profile.activityEvidence.value?.[0].type, 'competition')
  assert.match(parsed.profile.activityEvidence.value?.[0].result || '', /shortlist/i)
  assert.match(parsed.profile.activityEvidence.value?.[0].role || '', /受众研究/)
  assert.ok(parsed.profile.activityEvidence.value?.[0].subjectTags.includes('media'))
})

test('report exposes structured activity result, duration and output for review', () => {
  let profile = completeProfile(['Australia'], ['none'], 'media')
  profile = set(profile, 'activityEvidence', [{ id:'award', type:'competition', officialName:'D&AD New Blood Awards', scope:'international', result:'shortlist', duration:'6 months', role:'audience researcher and editor', outputs:['screen-work','audience-impact'], subjectTags:['media'], rawEvidence:'D&AD New Blood Awards shortlist', confidence:.9 }])
  const report = engine.generateReport(profile, 'en', 'CNY', convert)
  assert.match(report.markdown, /D&AD New Blood Awards/)
  assert.match(report.markdown, /result: shortlist/)
  assert.match(report.markdown, /duration: 6 months/)
  assert.match(report.markdown, /screen work/)
})

test('same-title official routes remain distinct and receive readable route labels',()=>{
  let profile=completeProfile(['United Kingdom'],['none'],'business')
  profile=set(profile,'proposedMajors',['Economics'])
  profile=set(profile,'targetInstitutions',['University of Bath'])
  const report=engine.generateReport(profile,'en','CNY',convert)
  const bath=report.researchCandidates?.find(item=>item.school.name==='University of Bath')
  const economicsMath=bath?.exactPrograms?.filter(item=>item.officialName==='Economics and Mathematics BSc (Hons)')||[]
  assert.ok(economicsMath.length>=2)
  assert.equal(new Set(economicsMath.map(item=>item.programUrl)).size,economicsMath.length)
  assert.ok(economicsMath.some(item=>/professional placement or study-abroad route/.test(item.displayName||'')))
})
