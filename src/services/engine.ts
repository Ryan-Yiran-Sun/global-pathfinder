import { localize, questions } from '../data/questions'
import { programSchool, reviewedPrograms } from '../data/programs'
import { allSchools } from '../data/schools'
import { institutionNameParts } from '../data/institutionNames'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../data/programIdentities'
import { costEvidenceForProgramIdentity, programCostCoverageForSchool } from '../data/programCosts'
import { rankingCoverageForSchool, rankingsForSchool, subjectRankingsForSchool } from '../data/rankings'
import { requirementEvidenceForProgramIdentity } from '../data/programRequirements'
import { verifiedDevelopmentOpportunities } from '../data/developmentOpportunities'
import type {
  CountryStrategy,
  ApplicationPlanRow,
  CourseSelectionAdvice,
  Currency,
  ExchangeRates,
  GradeSpecificPlan,
  InterviewQuestion,
  Locale,
  PlanningReport,
  PreliminaryEvidenceField,
  PreliminaryProgramAssessment,
  ProgramExclusion,
  ProgramRequirement,
  ProgramRecord,
  ResearchCandidate,
  ProfileField,
  RecommendationFactor,
  SchoolRecommendation,
  SchoolRecord,
  StudentProfile,
  TestScore,
  TimelineItem,
  UndergraduateProgramIdentity,
} from '../types'
import { criticalFields, hydrateProfile, profileStage, reportReadiness } from './profile'
import { academicScoreLabel, curriculumLabel, destinationLabel, postStudyGoalLabel } from './display'
import { verifiedProgramsForDestination } from '../features/report/reportPortfolio'
import { assertPlanningReportQuality } from './reportQuality'

const localized = (locale: Locale, cn: string, tw: string, en: string) => locale === 'en' ? en : locale === 'zh-TW' ? tw : cn
const unique = <T>(items: T[]) => [...new Set(items)]
const today = () => new Date().toISOString().slice(0, 10)
const programDisplayName=(program:UndergraduateProgramIdentity,locale:Locale)=>{
  const url=program.programUrl.toLowerCase()
  const route=/professional-placement-or-study-abroad/.test(url)
    ? localized(locale,'含专业实习或海外学习路径','含專業實習或海外學習路徑','professional placement or study-abroad route')
    :/professional-placement|placement-year|with-placement/.test(url)
      ? localized(locale,'含专业实习路径','含專業實習路徑','professional placement route')
      :/study-abroad|year-abroad/.test(url)
        ? localized(locale,'含海外学习路径','含海外學習路徑','study-abroad route')
        :null
  return route?`${program.officialName} (${route})`:program.officialName
}

const localeStrings = {
  'zh-CN': { impact: '这条信息会改变国家角色、院校筛选或后续补强的优先级。', enough: '核心信息已达到可分析标准。', reportTitle: '多国联申完整规划报告' },
  'zh-TW': { impact: '這條資訊會改變國家角色、院校篩選或後續補強的優先級。', enough: '核心資訊已達到可分析標準。', reportTitle: '多國聯申完整規劃報告' },
  en: { impact: 'This changes the priority of country roles, school screening, or the next improvement step.', enough: 'The core evidence now meets the analysis threshold.', reportTitle: 'Complete Multi-country Application Plan' },
}

const europeCountries = new Set(['Netherlands', 'Ireland', 'Germany', 'France', 'Switzerland', 'Italy', 'Finland', 'Nordic Europe'])
const destinationMatches = (school: SchoolRecord, destination: string) => destination === 'Europe' ? school.region === 'Continental Europe' || europeCountries.has(school.country) : school.country === destination
const destinationExcluded = (school: SchoolRecord, excluded: string[]) => excluded.some(destination => destinationMatches(school, destination))

const preferenceTags: Record<string, string[]> = {
  project: ['applied', 'industry'], coop: ['coop'], startup: ['entrepreneurship', 'industry'], theory: ['research'],
  research: ['research'], career: ['industry', 'coop'], entrepreneurship: ['entrepreneurship', 'industry'],
  urban: ['urban'], metro: ['urban'], industry: ['industry', 'coop'], college: ['college'],
  'small-class': ['small', 'seminar'], small: ['small', 'seminar'], campus: ['college'],
}

const subjectAliases: Record<string, string[]> = {
  engineering: ['engineering'], computing: ['computing', 'computer science', 'data', 'technology', 'creative coding'],
  business: ['business', 'economics', 'finance', 'advertising', 'marketing'], lifescience: ['life science', 'health', 'biology'],
  social: ['social', 'policy', 'psychology', 'communication'], humanities: ['humanities', 'history', 'language'],
  creative: ['creative', 'design', 'media', 'communication', 'journalism', 'screen', 'visual'],
}

const focusAliases: Record<string, ProgramRecord['focusProfiles'][number]['id'][]> = {
  'communication / media': ['communication-media'], 'communication media': ['communication-media'], communication: ['communication-media'], media: ['communication-media'],
  'digital and social media': ['digital-social'], 'digital media': ['digital-social'], 'social media': ['digital-social'],
  journalism: ['journalism'], 'advertising / public relations': ['advertising-pr'], 'advertising public relations': ['advertising-pr'], advertising: ['advertising-pr'], 'public relations': ['advertising-pr'],
  'screen / media production': ['screen-production'], 'screen media production': ['screen-production'], 'media production': ['screen-production'], film: ['screen-production'], television: ['screen-production'],
  'visual communication': ['visual-communication'], 'interactive media': ['interactive-media'], 'interaction design': ['interactive-media'],
}

const normalizeSubject = (value: string) => value.toLowerCase().replace(/[/&(),-]/g, ' ').replace(/\s+/g, ' ').trim()
const programTerms = (program: ProgramRecord) => [program.officialName, ...program.subjectAreas, ...program.specializations].map(normalizeSubject)
const broadProposedSubjects=new Set(['Communication / Media','Biological Sciences','Biomedical Science','Public Health','Computer Science','Data Science','Information Systems','Engineering Science','Economics','Finance','Psychology','Public Policy','International Relations','History / Philosophy','Languages / Linguistics','Digital Humanities'])
const professionalSubject = (value:string) => /dentistry|dental surgery|\bBDS\b|\bDDS\b|\bDMD\b|medicine|veterinary|law|architecture|nursing|pharmacy/i.test(value)
const dentistryIntent = (profile:StudentProfile) => (profile.proposedMajors.value||[]).some(value=>/dentistry|dental surgery|\bBDS\b|\bDDS\b|\bDMD\b/i.test(value))
const proposedSubjectAnchors = (profile:StudentProfile) => {
  const proposed=unique(profile.proposedMajors.value||[])
  const professional=proposed.filter(professionalSubject)
  if(professional.length)return professional
  const narrower=proposed.filter(value=>!broadProposedSubjects.has(value))
  return narrower.length?narrower:proposed
}
const hasStrongSubjectAnchor = (profile:StudentProfile) => {
  return proposedSubjectAnchors(profile).some(value=>!broadProposedSubjects.has(value))
}
const requestedSubjectTerms = (profile: StudentProfile) => unique([
  ...(hasStrongSubjectAnchor(profile)
    ? proposedSubjectAnchors(profile)
    : (profile.majorInterests.value || []).flatMap(value => subjectAliases[value] || [value])),
  ...(!hasStrongSubjectAnchor(profile)?(profile.proposedMajors.value||[]):[]),
]).map(normalizeSubject)
const normalizeInstitutionName = (value:string) => value.toLowerCase().replace(/university of|the university of|university|college|institute of technology|technology/gi,' ').replace(/[^a-z0-9\u3400-\u9fff]+/g,' ').replace(/\s+/g,' ').trim()
const targetInstitutionMatch = (profile:StudentProfile,school:SchoolRecord) => {
  const candidates=[school.name,...school.aliases].map(normalizeInstitutionName).filter(Boolean)
  return (profile.targetInstitutions.value||[]).some(target=>{
    if(target==='none')return false
    const normalized=normalizeInstitutionName(target)
    return normalized.length>=3&&candidates.some(candidate=>candidate===normalized||candidate.includes(normalized)||normalized.includes(candidate))
  })
}

const activityAdmissionSignal = (profile:StudentProfile, program:ProgramRecord) => {
  const requested=requestedSubjectTerms(profile)
  const offered=programTerms(program)
  const activities=profile.activityEvidence.value||[]
  const relevant=activities.map(activity=>{
    const tags=activity.subjectTags.map(normalizeSubject)
    const profileAlignment=tags.some(tag=>requested.some(term=>term.includes(tag)||tag.includes(term)))
    const programAlignment=tags.some(tag=>offered.some(term=>term.includes(tag)||tag.includes(term)))
    if(!profileAlignment||!programAlignment)return null
    const evidenceQuality=(activity.result?2:0)+(activity.outputs.length?2:0)+(activity.duration?1:0)+(activity.role?1:0)+(activity.verificationUrl?1:0)
    const attribution=activity.role&&activity.role.length>2?1:0
    const sustained=activity.duration&&!/one day|1 day|一天|一日/i.test(activity.duration)?1:0
    return {activity,evidenceQuality,attribution,sustained}
  }).filter((item):item is NonNullable<typeof item>=>Boolean(item))
  const systemWeight=program.country==='United States'?1:program.country==='United Kingdom'?.72:['Japan','Singapore','Australia','Hong Kong'].includes(program.country)?.42:.55
  const qualitySignal=relevant.reduce((score,item)=>score+item.evidenceQuality+item.attribution+item.sustained,0)
  const portfolioAlignment=program.portfolioRequired===true&&relevant.some(item=>item.activity.outputs.length)?2:0
  return Math.min(8,Math.round((qualitySignal*systemWeight+portfolioAlignment)*10)/10)
}

const exactSubjectFit = (profile: StudentProfile, program: ProgramRecord) => {
  const requested = requestedSubjectTerms(profile)
  const offered = programTerms(program)
  const exactHits = requested.filter(term => offered.some(candidate => candidate.includes(term) || term.includes(candidate)))
  const requestedFocus = unique(proposedSubjectAnchors(profile).flatMap(value => focusAliases[normalizeSubject(value)] || []))
  const focusMatches = program.focusProfiles.filter(focus => requestedFocus.includes(focus.id))
  const strengthValue = { signature: 100, strong: 76, available: 62, adjacent: 48 }
  const focusScore = Math.max(0, ...focusMatches.map(focus => strengthValue[focus.strength]))
  const detailedRequest = proposedSubjectAnchors(profile).length > 0
  const broadFit = exactHits.length > 0
  return { requested, requestedFocus, exactHits, focusMatches, detailedRequest, broadFit, score: focusMatches.length ? focusScore : broadFit ? 48 : detailedRequest ? 0 : 32 }
}

const rankSignal = (program: ProgramRecord, dimension: 'institution' | 'subject') => {
  if(dimension==='institution'){
    const signal=catalogRankingSignals(program.schoolId,[], 'en')
    if(signal.hasOverallEvidence)return signal.brandScore
  }
  const evidence = program.reputation[dimension][0]
  if (!evidence) return 48
  if (evidence.rank) return evidence.rank <= 25 ? 98 : evidence.rank <= 50 ? 92 : evidence.rank <= 100 ? 84 : evidence.rank <= 150 ? 78 : evidence.rank <= 250 ? 66 : 54
  if (evidence.band) return evidence.band === '51-100' ? 82 : evidence.band === '101-150' ? 72 : 64
  return 56
}

const rankingText = (program: ProgramRecord, dimension: 'institution' | 'subject', locale: Locale) => {
  if(dimension==='institution'){
    const signal=catalogRankingSignals(program.schoolId,[],locale)
    if(signal.hasOverallEvidence)return signal.overallText
  }
  const evidence = program.reputation[dimension][0]
  return evidence ? `${evidence.label[locale]} · ${evidence.publisher} ${evidence.edition} · ${localized(locale, '核验', '核驗', 'checked')} ${evidence.checkedAt}` : localized(locale, '没有写入可复核的精确排名；本次不以未知名次加分。', '沒有寫入可複核的精確排名；本次不以未知名次加分。', 'No reproducible exact ranking is stored, so an unknown rank receives no uplift.')
}

const rankNumber = (rank?: number, band?: string) => rank || Number(band?.match(/\d+/)?.[0]) || 1000
const rankingScore = (rank?: number, band?: string) => {
  const value=rankNumber(rank,band)
  return value<=25?98:value<=50?92:value<=100?84:value<=150?78:value<=250?66:value<=400?58:value<=700?50:44
}
const publisherWeights:Partial<Record<ReturnType<typeof rankingsForSchool>[number]['publisher'],number>>={QS:.38,THE:.34,'US News Global':.28}
const latestPublisherSignal=(schoolId:string,publisher:ReturnType<typeof rankingsForSchool>[number]['publisher'])=>rankingsForSchool(schoolId)
  .filter(record=>record.publisher===publisher&&record.dimension==='overall'&&(record.rankType==='exact'||record.rankType==='tied'||record.rankType==='band'))
  .sort((a,b)=>b.editionYear-a.editionYear)[0]
const catalogRankingSignals = (schoolId:string,requestedSubjects:string[],locale:Locale) => {
  const allOverall=rankingsForSchool(schoolId).filter(record=>record.dimension==='overall'&&(record.rankType==='exact'||record.rankType==='tied'||record.rankType==='band'))
  const latestByPublisher=(['QS','THE','US News Global'] as const).map(publisher=>latestPublisherSignal(schoolId,publisher)).filter(Boolean)
  const subject=subjectRankingsForSchool(schoolId,requestedSubjects).filter(record=>record.rankType==='exact'||record.rankType==='tied'||record.rankType==='band').slice(0,5)
  const totalWeight=latestByPublisher.reduce((sum,item)=>sum+(publisherWeights[item!.publisher]||0),0)
  const brandScore=latestByPublisher.length?Math.round(latestByPublisher.reduce((sum,item)=>sum+rankingScore(item!.rank,item!.band)*(publisherWeights[item!.publisher]||0),0)/Math.max(totalWeight,.01)):48
  const subjectScore=subject.length?Math.max(...subject.map(item=>rankingScore(item.rank,item.band))):48
  const publisherHistory=(['QS','THE','US News Global'] as const).flatMap(publisher=>{const rows=allOverall.filter(item=>item.publisher===publisher).sort((a,b)=>b.editionYear-a.editionYear).slice(0,5);if(!rows.length)return[];const coverage=rankingCoverageForSchool(schoolId).find(item=>item.publisher===publisher);return [`${publisher==='US News Global'?'U.S. News':publisher}: ${rows.map(item=>`${item.editionYear} ${item.rankType==='tied'?'=':''}${item.rank||item.band}`).join(' · ')}${coverage?.status==='partial'?` (${coverage.verifiedYears.length}/5)`:''}`]})
  const overallText=publisherHistory.length?localized(locale,`综合品牌证据：${publisherHistory.join('；')}。榜单方法论不同，分别读取后按固定权重形成品牌信号，不把名次直接平均成一个“合成排名”。`,`綜合品牌證據：${publisherHistory.join('；')}。榜單方法論不同，分別讀取後按固定權重形成品牌訊號，不把名次直接平均成一個「合成排名」。`,`Institution-brand evidence: ${publisherHistory.join('; ')}. Publisher methodologies remain separate; fixed evidence weights inform the brand signal without presenting a synthetic averaged rank.`):localized(locale,'暂无可复核的综合榜记录，不因未知排名加分。','暫無可複核的綜合榜記錄，不因未知排名加分。','No reproducible overall ranking record; unknown rank receives no uplift.')
  const subjectText=subject.length?localized(locale,`学科榜证据：${subject.map(item=>`${item.publisher} ${item.editionYear} ${item.subject} ${item.rankType==='tied'?'=':''}${item.rank||item.band}`).join(' · ')}。`,`學科榜證據：${subject.map(item=>`${item.publisher} ${item.editionYear} ${item.subject} ${item.rankType==='tied'?'=':''}${item.rank||item.band}`).join(' · ')}。`,`Subject-ranking evidence: ${subject.map(item=>`${item.publisher} ${item.editionYear} ${item.subject} ${item.rankType==='tied'?'=':''}${item.rank||item.band}`).join(' · ')}.`):localized(locale,'当前没有与目标方向直接对应的可复核学科榜；不会用综合排名替代专业实力。','目前沒有與目標方向直接對應的可複核學科榜；不會用綜合排名替代專業實力。','No reproducible subject ranking directly matches the requested field; overall rank does not substitute for subject strength.')
  return {brandScore,subjectScore,overallText,subjectText,hasOverallEvidence:latestByPublisher.length>0}
}

const catalogProgramFit = (profile:StudentProfile,program:UndergraduateProgramIdentity,locale:Locale) => {
  const requested=proposedSubjectAnchors(profile).map(normalizeSubject).filter(Boolean)
  const broad=requestedSubjectTerms(profile)
  const offered=[normalizeSubject(program.officialName),...program.subjectAreas.map(normalizeSubject)]
  const stop=new Set(['bachelor','bachelors','degree','honours','with','and','the','of','in','major','program','programme'])
  let score=0;let reason=''
  for(const term of requested){
    const tokens=term.split(' ').filter(token=>token.length>2&&!stop.has(token))
    for(const candidate of offered){
      // A short generic catalog tag must not turn an adjacent profession into
      // an exact match. For example, "surgery" in an MBBS record is contained
      // in "Dentistry / Dental Surgery", but it is not a dentistry degree.
      const dentistryRequest=/\bdent(?:al|ist|istry)\b|odont|stomat/.test(term)
      const dentistryCandidate=/\bdent(?:al|ist|istry)\b|odont|stomat/.test(candidate)
      // A narrower one-word catalog tag (for example "social" or "media")
      // must not claim an exact match for a multi-concept request such as
      // "Digital and Social Media". Exact containment only runs from the
      // official catalog field to the student's requested phrase; partial
      // concepts are handled by the bounded token score below.
      const directMatch=candidate.includes(term)&&(!dentistryRequest||dentistryCandidate)
      if(directMatch){score=Math.max(score,100);reason=localized(locale,`项目名称或正式目录字段直接命中“${term}”。`,`項目名稱或正式目錄欄位直接命中「${term}」。`,`The exact program name or catalog field directly matches “${term}”.`);continue}
      const hits=tokens.filter(token=>candidate.includes(token)).length
      const ratio=tokens.length?hits/tokens.length:0
      const candidateScore=tokens.length>=2&&ratio>=.66?Math.round(72+ratio*20):hits>=2?68:0
      if(candidateScore>score){score=candidateScore;reason=localized(locale,`项目名称覆盖“${term}”中的 ${hits}/${tokens.length} 个关键概念。`,`項目名稱覆蓋「${term}」中的 ${hits}/${tokens.length} 個關鍵概念。`,`The program name covers ${hits}/${tokens.length} key concepts in “${term}”.`)}
    }
  }
  if(score<55&&requested.length===0){
    const broadHits=broad.filter(term=>offered.some(candidate=>candidate.includes(term)||term.includes(candidate)))
    if(broadHits.length){score=55+Math.min(12,broadHits.length*4);reason=localized(locale,`项目与 ${broadHits.slice(0,3).join('、')} 宽学科方向相关，但仍需核验具体课程结构。`,`項目與 ${broadHits.slice(0,3).join('、')} 寬學科方向相關，但仍需核驗具體課程結構。`,`The program aligns with the broad ${broadHits.slice(0,3).join(', ')} field, but its exact curriculum still requires verification.`)}
  }
  return {score,reason:reason||localized(locale,'只确认了项目身份，尚未识别到目标方向的直接匹配。','只確認了項目身分，尚未識別到目標方向的直接匹配。','Only the program identity is confirmed; no direct subject match is established.')}
}

interface AcademicAssessment {
  level: number
  confidence: number
  detail: string
}

type RequirementStatus = 'met' | 'gap' | 'unverified'

const normalizedRequirementText = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const englishRequirementStatus = (profile: StudentProfile, requirement?: ProgramRequirement): RequirementStatus => {
  const score = profile.englishTest.value
  if (!requirement?.minimumOverall || !score?.overall || score.estimated) return 'unverified'
  const requiredTest = normalizedRequirementText(requirement.label)
  const submittedTest = normalizedRequirementText(score.name)
  if ((requiredTest.includes('ielts') && !submittedTest.includes('ielts')) || (requiredTest.includes('toefl') && !submittedTest.includes('toefl'))) return 'unverified'
  if (score.overall < requirement.minimumOverall) return 'gap'
  const components = Object.entries(requirement.minimumComponents || {}) as Array<[keyof Pick<TestScore,'reading'|'writing'|'listening'|'speaking'>,number]>
  if (!components.length) return 'met'
  if (components.some(([component]) => typeof score[component] !== 'number')) return 'unverified'
  return components.some(([component, minimum]) => (score[component] as number) < minimum) ? 'gap' : 'met'
}

const prerequisiteStatus = (profile: StudentProfile, program: ProgramRecord): RequirementStatus => {
  if (!program.requiredSubjects.length) return 'met'
  const evidence = [
    ...(Array.isArray(profile.subjectResults.value) ? profile.subjectResults.value : []).map(result => `${result.subject} ${result.level || ''}`),
    ...(profile.subjects.value || []),
  ].map(normalizedRequirementText)
  if (!evidence.length) return 'unverified'
  const aliases:Record<string,string[]>= {
    english:['english','english language','english literature'], mathematics:['mathematics','math','maths'],
    physics:['physics'], chemistry:['chemistry'], biology:['biology'], computing:['computer science','computing'],
  }
  const matches = (requirement:string) => {
    const normalized = normalizedRequirementText(requirement.replace(/\bor equivalent\b|\bassumed knowledge\b|\brequired\b/g,''))
    const keys = Object.keys(aliases).filter(key => normalized.includes(key))
    const terms = keys.flatMap(key => aliases[key])
    return terms.length > 0 && evidence.some(item => terms.some(term => item.includes(term)))
  }
  return program.requiredSubjects.every(matches) ? 'met' : 'unverified'
}

const academicAssessment = (profile: StudentProfile, locale: Locale): AcademicAssessment => {
  const rawValue = profile.academicScore.value || ''
  const choiceValue:Record<string,string>={
    ib40:'IB 40-45',ib36:'IB 36-39',ib32:'IB 32-35',ib28:'IB 28-31',
    al1:'A*A*A OR ABOVE',al2:'A*AA-AAA',al3:'AAB-ABB',al4:'BBB OR BELOW',
    top5:'TOP 5%',top15:'TOP 15%',top30:'TOP 30%',developing:'STILL IMPROVING',
  }
  const value = (choiceValue[rawValue]||rawValue).replace(/[–—]/g, '-').toUpperCase()
  let level = 0
  let evidence = localized(locale, '成绩证据仍需完善', '成績證據仍需完善', 'Academic evidence still needs strengthening')
  const firstNumber = Number(value.match(/\d+(?:\.\d+)?/)?.[0])
  if ((profile.curriculum.value === 'IB' || /\bIB\b/.test(value)) && firstNumber <= 45) {
    level = firstNumber >= 40 ? 3 : firstNumber >= 36 ? 2.25 : firstNumber >= 32 ? 1.35 : firstNumber >= 28 ? .65 : 0
    evidence = `IB ${academicScoreLabel(rawValue,locale)}`
  } else if (/A\*/.test(value) || /AAA|AAB|ABB|BBB/.test(value)) {
    level = /A\*A\*A\*|A\*A\*A/.test(value) ? 3 : /A\*AA|AAA/.test(value) ? 2.25 : /AAB|ABB/.test(value) ? 1.3 : .55
    evidence = `A-Level ${academicScoreLabel(rawValue,locale)}`
  } else if (/GPA/.test(value)) {
    level = firstNumber >= 3.9 ? 3 : firstNumber >= 3.7 ? 2.2 : firstNumber >= 3.3 ? 1.25 : .5
    evidence = profile.academicScore.value || evidence
  } else if (/ATAR/.test(value)) {
    level = firstNumber >= 97 ? 3 : firstNumber >= 90 ? 2.2 : firstNumber >= 80 ? 1.2 : .5
    evidence = profile.academicScore.value || evidence
  } else if (/TOP|\u524d/.test(value)) {
    level = firstNumber <= 5 ? 3 : firstNumber <= 15 ? 2.2 : firstNumber <= 30 ? 1.2 : .5
    evidence = profile.academicScore.value || evidence
  } else if (firstNumber >= 70) {
    level = firstNumber >= 95 ? 3 : firstNumber >= 88 ? 2.2 : firstNumber >= 80 ? 1.2 : .5
    evidence = profile.academicScore.value || evidence
  } else if (/5\*\*|5\*/.test(value)) {
    level = /5\*\*/.test(value) ? 2.8 : 2
    evidence = profile.academicScore.value || evidence
  }
  if (['strong-up', 'up'].includes(profile.academicTrend.value || '')) level += .18
  if (profile.academicTrend.value === 'down') level -= .2
  if ((profile.courseRigor.value || []).some(item => item.startsWith('advanced-'))) level += .12
  const counselor=(profile.counselorAssessment.value||'').trim()
  if(counselor&&!/^none$/i.test(counselor)){
    if(/top|exceptional|outstanding|highly competitive|very strong|前\s*\d+%|拔尖|突出|优秀|優秀/i.test(counselor))level+=.08
    if(/inconsistent|overload|risk|concern|weak|波动|不稳定|吃力|风险|風險|短板/i.test(counselor))level-=.08
  }
  const transcriptFiles=(profile.evidenceDocuments.value||[]).filter(item=>item.category==='transcript')
  const readableTranscript=transcriptFiles.some(item=>item.parseStatus==='text-extracted'&&Boolean(item.extractedText?.trim()))
  const opaqueTranscript=transcriptFiles.some(item=>item.parseStatus==='metadata-only')
  const declaredTranscript=profile.academicEvidence.value?.includes('transcript')===true
  const evidenceCeiling=readableTranscript
    ? .98
    : opaqueTranscript
      ? .72
      : declaredTranscript
        ? .88
        : profile.assessmentConfidence.value==='official'
          ? .82
          : 1
  const baseConfidence = Math.min(profile.academicScore.confidence ?? (profile.assessmentConfidence.value === 'official' ? .95 : profile.assessmentConfidence.value === 'predicted' ? .85 : .65), profile.assessmentConfidence.value === 'rough' ? .55 : 1, evidenceCeiling)
  const confidence = counselor&&!/^none$/i.test(counselor) ? Math.min(.98,baseConfidence+.03) : baseConfidence
  return { level: Math.max(0, Math.min(3, level)), confidence, detail: evidence }
}

const preliminaryEvidenceStatus=(status?:'verified-applicable'|'verified-not-applicable'|'official-not-published'):
  'verified'|'not-published'|'missing'=>status==='verified-applicable'||status==='verified-not-applicable'?'verified':status==='official-not-published'?'not-published':'missing'

const academicRequirementSelectivity=(detail:string)=>{
  const normalized=detail.toUpperCase().replace(/[–—]/g,'-')
  const ib=Number(normalized.match(/(?:\bIB\b|INTERNATIONAL BACCALAUREATE)[^\d]{0,70}(\d{2})/)?.[1])
  if(ib>=40)return 2.85
  if(ib>=38)return 2.5
  if(ib>=36)return 2.15
  if(ib>=34)return 1.8
  if(ib>=32)return 1.4
  if(/A\*A\*A\*|A\*A\*A/.test(normalized))return 2.85
  if(/A\*AA/.test(normalized))return 2.5
  if(/\bAAA\b/.test(normalized))return 2.2
  if(/\bAAB\b/.test(normalized))return 1.65
  if(/\bABB\b/.test(normalized))return 1.3
  const atar=Number(normalized.match(/ATAR[^\d]{0,20}(\d{2}(?:\.\d+)?)/)?.[1])
  if(atar>=98)return 2.8
  if(atar>=95)return 2.4
  if(atar>=90)return 1.9
  if(atar>=80)return 1.3
  return null
}

const catalogInstitutionSelectivity=(
  school:SchoolRecord,
  ranking:ReturnType<typeof catalogRankingSignals>,
)=>{
  const reviewedHighlyCompetitive=/highly competitive/i.test(school.academicThreshold)
  const strongIndependentRanking=ranking.hasOverallEvidence&&ranking.brandScore>=84
  return {
    high:reviewedHighlyCompetitive&&strongIndependentRanking,
    reviewedHighlyCompetitive,
    strongIndependentRanking,
  }
}

const preliminaryAssessmentForCatalogProgram=(
  profile:StudentProfile,
  school:SchoolRecord,
  program:UndergraduateProgramIdentity,
  fitScore:number,
  ranking:ReturnType<typeof catalogRankingSignals>,
  locale:Locale,
  allowSelectivityFallback=false,
):PreliminaryProgramAssessment|undefined=>{
  const institutionalSelectivity=catalogInstitutionSelectivity(school,ranking)
  // A verified program that covers one side of a compound request (for
  // example Computer Science or Artificial Intelligence) can still be a
  // meaningful high-selectivity option. The lower fit boundary is available
  // only when a reviewed competition marker and independent ranking evidence
  // agree; ranking evidence by itself never opens this path.
  const minimumFit= institutionalSelectivity.high&&allowSelectivityFallback ? 68 : 72
  if(program.status!=='verified-identity'||fitScore<minimumFit)return undefined
  const requirements=requirementEvidenceForProgramIdentity(school.id,program)
  const requirementFor=(field:PreliminaryEvidenceField)=>requirements.find(item=>item.field===field)
  const cost=costEvidenceForProgramIdentity(school.id,program)
  const costStatus:PreliminaryProgramAssessment['evidenceCoverage']['fields']['cost']=cost
    ? ['verified-fixed','verified-range','verified-indicative','not-applicable'].includes(cost.status)?'verified':cost.status==='official-not-published'?'not-published':'missing'
    : 'missing'
  const fields:PreliminaryProgramAssessment['evidenceCoverage']['fields']={
    identity:'verified',
    academic:preliminaryEvidenceStatus(requirementFor('academic')?.status),
    'subject-prerequisites':preliminaryEvidenceStatus(requirementFor('subject-prerequisites')?.status),
    language:preliminaryEvidenceStatus(requirementFor('language')?.status),
    cost:costStatus,
    'application-rounds':preliminaryEvidenceStatus(requirementFor('application-rounds')?.status),
  }
  const academicRequirement=requirementFor('academic')
  const exactAcademic=academicRequirement?.status==='verified-applicable'
  const professionalDegree=/\b(?:dentistry|dental surgery|bds|medicine|mbbs|veterinary medicine)\b/i.test(`${program.officialName} ${program.degreeType}`)
  const alliedDentalDegree=/dental (?:hygiene|therapy|health science|science)/i.test(`${program.officialName} ${program.degreeType}`)
  const thresholdKnown=!/requirements must be checked for the exact program/i.test(school.academicThreshold)
  if(!exactAcademic&&!thresholdKnown&&!professionalDegree&&!alliedDentalDegree)return undefined

  const academic=academicAssessment(profile,locale)
  const parsedRequirement=exactAcademic?academicRequirementSelectivity(academicRequirement.detail):null
  const institutionBaseline=/highly competitive/i.test(school.academicThreshold)?2.35:thresholdKnown?1.45:0
  const professionalBaseline=professionalDegree?2.65:alliedDentalDegree?1.85:0
  const rankingAdjustment=ranking.hasOverallEvidence?(ranking.brandScore>=90?.14:ranking.brandScore>=80?.08:ranking.brandScore<58?-.05:0):0
  const target=Math.max(parsedRequirement||0,institutionBaseline,professionalBaseline)+rankingAdjustment
  const prerequisite=requirementFor('subject-prerequisites')
  const prerequisiteText=prerequisite?.status==='verified-applicable'?prerequisite.detail.toLowerCase():''
  const subjects=(profile.subjects.value||[]).map(normalizeSubject)
  const missingRequiredSubjects=['chemistry','biology','physics','mathematics'].filter(subject=>prerequisiteText.includes(subject)&&!subjects.some(value=>value.includes(subject)||(subject==='mathematics'&&value==='math')))
  const gap=academic.level-target
  const earlyGrade=['Grade 9','Grade 10'].includes(profile.grade.value||'')
  let tier:PreliminaryProgramAssessment['tier']=gap<-.35?'reach':gap>.7?'safety':'match'
  // Academic minimums answer whether an applicant clears the published bar;
  // they do not capture the uncertainty of a highly selective admissions
  // process. Keep selection risk as an independent dimension so a student at
  // the academic scale ceiling can still receive a cautious preliminary
  // reach classification.
  if(institutionalSelectivity.high)tier='reach'
  if(!exactAcademic&&tier==='safety')tier='match'
  if(earlyGrade&&tier==='safety')tier='match'
  if(missingRequiredSubjects.length||professionalDegree&&tier==='safety')tier=missingRequiredSubjects.length?'reach':'match'

  const completed=Object.values(fields).filter(status=>status==='verified').length
  let confidenceScore=.22+Math.min(.14,(fitScore-72)/200)+completed*.055+academic.confidence*.12+(exactAcademic?.12:.02)
  if(!exactAcademic)confidenceScore=Math.min(confidenceScore,.49)
  if(earlyGrade)confidenceScore=Math.min(confidenceScore,.45)
  confidenceScore=Math.round(Math.min(.69,confidenceScore)*100)/100
  const basis=[
    localized(locale,`精确项目身份与目标方向匹配度 ${fitScore}/100。`,`精確項目身分與目標方向匹配度 ${fitScore}/100。`,`Exact program identity and subject fit score ${fitScore}/100.`),
    exactAcademic
      ? localized(locale,`官网项目级学术要求已核验；当前学术基线为 ${academic.detail}。`,`官網項目級學術要求已核驗；目前學術基準為 ${academic.detail}。`,`Program-level academic requirements are verified; the current academic baseline is ${academic.detail}.`)
      : localized(locale,`当前仅以院校竞争性门槛和专业类型作保守代理；不代表录取概率。`,`目前僅以院校競爭性門檻和專業類型作保守代理；不代表錄取概率。`,`A conservative institution/selectivity proxy is used; this is not an admission probability.`),
  ]
  if(professionalDegree)basis.push(localized(locale,'牙医等职业资格项目采用额外高选择性保护，不能视为“保底”。','牙醫等職業資格項目採用額外高選擇性保護，不能視為「保底」。','A professional-degree selectivity safeguard prevents dentistry-type routes from being treated as safe options.'))
  if(missingRequiredSubjects.length)basis.push(localized(locale,`当前课程证据尚未覆盖已公布的 ${missingRequiredSubjects.join('、')} 先修要求，因此暂列高挑战档。`,`目前課程證據尚未覆蓋已公布的 ${missingRequiredSubjects.join('、')} 先修要求，因此暫列高挑戰檔。`,`Current course evidence does not cover the published ${missingRequiredSubjects.join(', ')} prerequisites, so the program remains in the high-challenge tier.`))
  if(institutionalSelectivity.high)basis.push(localized(locale,'院校已审核资料标记为高竞争，同时存在可复核的高位综合榜信号；两类证据共同触发录取选择性保护，因此即使学术门槛已达到，仍暂列冲刺。综合榜不会单独决定档位。','院校已審核資料標記為高競爭，同時存在可複核的高位綜合榜訊號；兩類證據共同觸發錄取選擇性保護，因此即使學術門檻已達到，仍暫列衝刺。綜合榜不會單獨決定檔位。','The reviewed institution record marks admissions as highly competitive and a reproducible high-position overall ranking signal is also present. Together they trigger a selectivity safeguard, so the program remains a preliminary reach even when the academic threshold is met. Rankings alone never determine the tier.'))
  if(rankingAdjustment)basis.push(localized(locale,'综合榜仅作为有上限的次级选择性信号，不直接换算录取概率。','綜合榜僅作為有上限的次級選擇性訊號，不直接換算錄取概率。','Overall rankings contribute only a capped secondary selectivity signal and are not converted into admission odds.'))
  if(earlyGrade)basis.push(localized(locale,'低年级成绩仍会变化，本档位仅用于探索和排定核验优先级。','低年級成績仍會變化，本檔位僅用於探索和排定核驗優先級。','Early-year results remain changeable; this tier is only for exploration and verification priority.'))
  const missingLabels:Record<PreliminaryEvidenceField,string>={
    identity:localized(locale,'项目身份','項目身分','program identity'),
    academic:localized(locale,'项目级学术要求','項目級學術要求','program-level academic requirements'),
    'subject-prerequisites':localized(locale,'学科先修','學科先修','subject prerequisites'),
    language:localized(locale,'语言分项','語言分項','English components'),
    cost:localized(locale,'精确费用','精確費用','exact cost'),
    'application-rounds':localized(locale,'申请轮次与截止日','申請輪次與截止日','application rounds and deadlines'),
  }
  const missing=(Object.entries(fields) as Array<[PreliminaryEvidenceField,(typeof fields)[PreliminaryEvidenceField]]>)
    .filter(([,status])=>status!=='verified')
    .map(([field])=>missingLabels[field])
  return {tier,confidence:confidenceScore>=.55?'medium':'low',confidenceScore,evidenceCoverage:{completed,total:Object.keys(fields).length,fields},basis,missing}
}

const evidenceText = (profile: StudentProfile, field: ProfileField, fallback: string) => profile[field].rawEvidence || fallback
const valueLabel = (value: string | null | undefined, locale: Locale) => {
  if (!value) return localized(locale, '待确认', '待確認', 'to confirm')
  const labels: Record<string, [string, string, string]> = {
    'all-in': ['学费、住宿、生活费与保险', '學費、住宿、生活費與保險', 'tuition, housing, living costs and insurance'],
    'tuition-living': ['学费与基本生活费', '學費與基本生活費', 'tuition and basic living costs'],
    'tuition-only': ['仅学费', '僅學費', 'tuition only'], hard: ['绝对上限', '絕對上限', 'hard ceiling'],
    five: ['最多上浮约 5%', '最多上浮約 5%', 'up to about 5%'], ten: ['最多上浮约 10%', '最多上浮約 10%', 'up to about 10%'],
    'scholarship-only': ['仅奖学金可突破', '僅獎學金可突破', 'only with scholarship'], flexible: ['可重新讨论', '可重新討論', 'open to revisiting'],
  }
  const label = labels[value]
  return label ? localized(locale, label[0], label[1], label[2]) : value
}
const courseChoiceLabel=(value:string,locale:Locale)=>({
  'math-aa-hl':'IB Mathematics AA HL','math-ai-hl':'IB Mathematics AI HL','ib-physics-hl':'IB Physics HL','ib-chemistry-hl':'IB Chemistry HL','ib-biology-hl':'IB Biology HL','ib-economics-hl':'IB Economics HL','ib-computer-science-hl':'IB Computer Science HL','ib-visual-arts-hl':'IB Visual Arts HL','ib-language-a-hl':'IB Language A HL','ib-psychology-hl':'IB Psychology HL','ib-history-hl':'IB History HL','alevel-math':'A-Level Mathematics','alevel-further-math':'A-Level Further Mathematics','alevel-physics':'A-Level Physics','alevel-chemistry':'A-Level Chemistry','alevel-biology':'A-Level Biology','alevel-economics':'A-Level Economics','alevel-computer-science':'A-Level Computer Science','alevel-psychology':'A-Level Psychology','alevel-history':'A-Level History','alevel-literature':'A-Level English Literature','alevel-art-design':'A-Level Art & Design',physics:localized(locale,'物理','物理','Physics'),chemistry:localized(locale,'化学','化學','Chemistry'),biology:localized(locale,'生物','生物','Biology'),economics:localized(locale,'经济','經濟','Economics'),business:localized(locale,'商业管理','商業管理','Business Management'),'computer-science':localized(locale,'计算机科学','電腦科學','Computer Science'),psychology:localized(locale,'心理学','心理學','Psychology'),history:localized(locale,'历史','歷史','History'),literature:localized(locale,'文学／语言 A','文學／語言 A','Literature / Language A'),'visual-arts':localized(locale,'视觉艺术','視覺藝術','Visual Arts'),other:localized(locale,'其他校内课程','其他校內課程','Other school option'),
}[value]||value)

const deadlineDateFromEvidence=(detail:string)=>{
  const iso=detail.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/)
  if(iso)return new Date(Date.UTC(Number(iso[1]),Number(iso[2])-1,Number(iso[3])))
  const months='January|February|March|April|May|June|July|August|September|October|November|December'
  const dayFirst=detail.match(new RegExp(`\\b(\\d{1,2})\\s+(${months})\\s+(20\\d{2})\\b`,'i'))
  const monthFirst=detail.match(new RegExp(`\\b(${months})\\s+(\\d{1,2})(?:st|nd|rd|th)?[,]?\\s+(20\\d{2})\\b`,'i'))
  const match=dayFirst||monthFirst
  if(!match)return null
  const monthName=dayFirst?match[2]:match[1]
  const day=Number(dayFirst?match[1]:match[2])
  const year=Number(match[3])
  const monthIndex=new Date(`${monthName} 1, 2000 UTC`).getUTCMonth()
  const date=new Date(Date.UTC(year,monthIndex,day))
  return Number.isNaN(date.getTime())?null:date
}

export const officialMilestonesFromEvidence=(detail:string,sourceUrl?:string,checkedAt?:string):ApplicationPlanRow['officialMilestones']=>{
  const patterns=[
    /\b20\d{2}-\d{1,2}-\d{1,2}\b/g,
    /\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}\b/gi,
    /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+20\d{2}\b/gi,
  ]
  const dates=patterns.flatMap(pattern=>[...detail.matchAll(pattern)].map(match=>({value:match[0],index:match.index||0}))).sort((a,b)=>a.index-b.index)
  return dates.filter((item,index,all)=>all.findIndex(other=>other.value===item.value)===index).map(item=>{
    const boundaries=[';','.',String.fromCharCode(10)]
    const previous=boundaries.map(boundary=>detail.lastIndexOf(boundary,item.index)).filter(value=>value>=0)
    const following=boundaries.map(boundary=>detail.indexOf(boundary,item.index)).filter(value=>value>=0)
    const start=previous.length?Math.max(...previous)+1:0
    const end=following.length?Math.min(...following):Math.min(detail.length,item.index+120)
    return {date:item.value,label:detail.slice(start,end).replace(/\s+/g,' ').trim(),sourceUrl,checkedAt}
  })
}

export const applicationWorkbackTiming=(deadlineDetail:string,minWeeks:number,maxWeeks:number,locale:Locale)=>{
  const deadline=deadlineDateFromEvidence(deadlineDetail)
  if(!deadline)return localized(locale,`官方截止前 ${minWeeks}–${maxWeeks} 周`,`官方截止前 ${minWeeks}–${maxWeeks} 週`,`${minWeeks}–${maxWeeks} weeks before the official deadline`)
  const point=(weeks:number)=>new Date(deadline.getTime()-weeks*7*24*60*60*1000)
  const start=point(maxWeeks),end=point(minWeeks)
  const format=(date:Date)=>new Intl.DateTimeFormat(locale,{year:'numeric',month:'short',timeZone:'UTC'}).format(date)
  return start.getUTCFullYear()===end.getUTCFullYear()&&start.getUTCMonth()===end.getUTCMonth()?format(start):`${format(start)} – ${format(end)}`
}

export class LocalPlanningEngine {
  nextQuestion(profile: StudentProfile): InterviewQuestion | null {
    const readiness = reportReadiness(profile)
    if (readiness.conflicts.includes('target_country_also_excluded')) return this.countryConflictQuestion(profile)
    if (profile.majorInterests.value?.length && profile.workStyle.value && profile.skillComfort.value?.length && profile.proposedMajors.status !== 'confirmed') return this.majorConfirmation(profile)
    if (readiness.ready) return null

    const critical = new Set(criticalFields())
    const available = questions.filter(question => {
      if (question.condition && !question.condition(profile)) return false
      const tracked = profile[question.field]
      if (critical.has(question.field)) return tracked.status !== 'confirmed' || tracked.value === null
      return tracked.status === 'unknown'
    })
    if (!available.length) {
      const missing = readiness.missingCritical[0]
      return missing ? this.clarificationQuestion(missing, profile) : null
    }
    const stage = profileStage(profile)
    return available.sort((a, b) => this.questionScore(b, profile, stage, critical) - this.questionScore(a, profile, stage, critical))[0]
  }

  private questionScore(question: InterviewQuestion, profile: StudentProfile, stage: ReturnType<typeof profileStage>, critical: Set<ProfileField>) {
    let score = question.priority + (question.stage === stage ? 22 : 0) + (critical.has(question.field) ? 38 : 0)
    if (profile[question.field].status === 'inferred') score += 16
    if (question.field === 'subjectPerformance' && profile.majorInterests.value?.some(value => ['engineering', 'computing', 'business', 'lifescience'].includes(value))) score += 16
    if (question.field === 'budgetFlexibility' && profile.budget.value) score += 14
    if (question.field === 'countryReasons' && profile.countries.value?.length) score += 14
    return score
  }

  private clarificationQuestion(field: ProfileField, profile: StudentProfile): InterviewQuestion {
    const base = questions.find(question => question.field === field && (!question.condition || question.condition(profile)))
    if (base) return { ...base, id: `${base.id}-clarify`, priority: 120 }
    return {
      id: `clarify-${field}`, stage: profileStage(profile), field, kind: 'text', priority: 120, choices: [],
      prompt: {
        'zh-CN': '这项信息会显著改变策略。请给出你目前最可靠的判断，即使是一个预估区间也可以。',
        'zh-TW': '這項資訊會顯著改變策略。請給出你目前最可靠的判斷，即使是一個預估區間也可以。',
        en: 'This information materially changes the strategy. Please give your best current judgment, even if it is only an estimated range.',
      },
    }
  }

  private countryConflictQuestion(profile: StudentProfile): InterviewQuestion {
    const overlap = (profile.countries.value || []).filter(country => profile.excludedCountries.value?.includes(country))
    return {
      id: 'country-conflict', stage: 'preference', field: 'countries', kind: 'multi', priority: 130,
      prompt: {
        'zh-CN': `${overlap.join('、')}同时出现在候选与排除清单。请重新确认真正要保留的目的地。`,
        'zh-TW': `${overlap.join('、')}同時出現在候選與排除清單。請重新確認真正要保留的目的地。`,
        en: `${overlap.join(', ')} appears in both the target and excluded lists. Please confirm the destinations that should remain.`,
      },
      choices: questions.find(question => question.field === 'countries')?.choices || [],
    }
  }

  private majorConfirmation(profile: StudentProfile): InterviewQuestion {
    const optionMap: Record<string, Array<[string, string, string]>> = {
      engineering: [['机械 / 电气工程', '機械 / 電機工程', 'Mechanical / Electrical Engineering'], ['土木 / 环境工程', '土木 / 環境工程', 'Civil / Environmental Engineering'], ['工程科学', '工程科學', 'Engineering Science']],
      computing: [['计算机科学', '電腦科學', 'Computer Science'], ['数据科学', '數據科學', 'Data Science'], ['信息系统', '資訊系統', 'Information Systems']],
      business: [['经济学', '經濟學', 'Economics'], ['商业分析', '商業分析', 'Business Analytics'], ['金融', '金融', 'Finance']],
      lifescience: [['生物科学', '生物科學', 'Biological Sciences'], ['生物医学', '生物醫學', 'Biomedical Science'], ['公共健康', '公共健康', 'Public Health']],
      social: [['心理学', '心理學', 'Psychology'], ['公共政策', '公共政策', 'Public Policy'], ['国际关系', '國際關係', 'International Relations']],
      creative: [['交互设计', '互動設計', 'Interaction Design'], ['传播 / 媒体', '傳播 / 媒體', 'Communication / Media'], ['建筑', '建築', 'Architecture']],
      humanities: [['历史 / 哲学', '歷史 / 哲學', 'History / Philosophy'], ['语言 / 语言学', '語言 / 語言學', 'Languages / Linguistics'], ['数字人文', '數位人文', 'Digital Humanities']],
    }
    const options = [...new Map((profile.majorInterests.value || []).flatMap(key => optionMap[key] || []).map(item => [item[2], item])).values()].slice(0, 4)
    return { id: 'major-confirm', stage: 'major', field: 'proposedMajors', kind: 'multi', priority: 125, prompt: { 'zh-CN': '结合你的兴趣、能力接受度和职业场景，哪些方向值得保留到下一轮验证？', 'zh-TW': '結合你的興趣、能力接受度和職業場景，哪些方向值得保留到下一輪驗證？', en: 'Considering your interests, skill comfort and career settings, which directions should stay for the next validation round?' }, context: { 'zh-CN': '这不是最终定专业，而是把课程、项目和选校研究收敛到可验证的范围。', 'zh-TW': '這不是最終定專業，而是把課程、項目和選校研究收斂到可驗證的範圍。', en: 'This is not a final major decision; it narrows courses, projects and school research into a testable range.' }, choices: options.map((value, index) => ({ id: `major-option-${index}`, value: value[2], label: { 'zh-CN': value[0], 'zh-TW': value[1], en: value[2] } })) }
  }

  acknowledgement(_question: InterviewQuestion, locale: Locale, recognized?: string): string {
    if (recognized) return `${recognized} ${localeStrings[locale].impact}`
    return localized(locale, '记下了。', '記下了。', 'Noted.') + ` ${localeStrings[locale].impact}`
  }

  getPrompt(question: InterviewQuestion, locale: Locale) { return localize(question.prompt, locale) }

  generateReport(profile: StudentProfile, locale: Locale, displayCurrency: Currency, convert: (amount: number, from: Currency, to: Currency) => number, exchangeRates?: ExchangeRates): PlanningReport {
    const normalizedProfile = hydrateProfile(profile)
    const readiness = reportReadiness(normalizedProfile)
    if (!readiness.ready) throw new Error(`Report is not ready: ${readiness.missingCritical.join(', ') || readiness.conflicts.join(', ')}`)
    const { recommendations, researchCandidates, exclusions, dataGaps } = this.recommendPrograms(normalizedProfile, locale, displayCurrency, convert)
    const timeline = this.timeline(normalizedProfile, recommendations, researchCandidates, locale)
    const report: PlanningReport = {
      id: crypto.randomUUID(), createdAt: new Date().toISOString(), profile:normalizedProfile, locale,
      title: localeStrings[locale].reportTitle, readiness,
      diagnosis: this.diagnose(normalizedProfile, locale),
      decisionSummary: this.decisionSummary(normalizedProfile, recommendations, locale),
      countryStrategy: this.countryStrategy(normalizedProfile, recommendations, researchCandidates, locale),
      recommendations,
      researchCandidates,
      activityStrategy: this.activityStrategy(normalizedProfile, locale),
      runtimeVerification: [],
      exchangeRates,
      programAudit: exclusions,
      dataGaps,
      timeline,
      applicationPlan: this.applicationPlan(normalizedProfile, timeline, locale),
      gradeSpecificPlan: this.gradeSpecificPlan(normalizedProfile, locale),
      courseSelectionAdvice: this.courseSelectionAdvice(normalizedProfile, recommendations, researchCandidates, locale),
      developmentOpportunities: this.developmentOpportunities(normalizedProfile, locale),
      markdown: '',
    }
    report.markdown = this.renderMarkdown(report, displayCurrency, convert)
    assertPlanningReportQuality(report)
    return report
  }

  private gradeSpecificPlan(profile:StudentProfile,locale:Locale):GradeSpecificPlan{
    const early=['Grade 9','Grade 10'].includes(profile.grade.value||'')
    const documents=(profile.evidenceDocuments.value||[]).map(item=>item.name)
    const evidenceDocuments=profile.evidenceDocuments.value||[]
    const activities=profile.activityEvidence.value||[]
    const transcriptDocuments=evidenceDocuments.filter(item=>item.category==='transcript')
    const hasTranscript=profile.academicEvidence.value?.includes('transcript')||transcriptDocuments.length>0
    const hasReadableTranscript=transcriptDocuments.some(item=>item.parseStatus==='text-extracted'&&Boolean(item.extractedText?.trim()))
    const hasOfficialAcademic=['official','predicted'].includes(profile.assessmentConfidence.value||'')
    const hasTeacher=Boolean((profile.teacherAssessment.value||'').trim())
    const hasCounselor=Boolean((profile.counselorAssessment.value||'').trim()&&!/^none(?:-yet)?$/i.test(profile.counselorAssessment.value||''))
    const evidencedActivities=activities.filter(item=>Boolean(item.result||item.outputs.length)&&Boolean(item.duration||item.role))
    const activityDestinationEffects=(profile.countries.value||[]).map(destination=>({
      destination:destinationLabel(destination,locale),
      effect:destination==='United States'
        ? localized(locale,'重点看持续投入、个人责任、影响与叙事一致性；高质量成果可成为整体审查的重要证据，但不能弥补核心课程与成绩缺口。','重點看持續投入、個人責任、影響與敘事一致性；高品質成果可成為整體審查的重要證據，但不能彌補核心課程與成績缺口。','Sustained commitment, attributable responsibility, impact and narrative coherence can matter in holistic review, but cannot repair core curriculum or attainment gaps.')
        :destination==='United Kingdom'
          ? localized(locale,'只突出与申请学科直接相关的阅读、研究、竞赛或作品，用来证明学术动机与方法能力；泛公益和头衔通常不是核心。','只突出與申請學科直接相關的閱讀、研究、競賽或作品，用來證明學術動機與方法能力；泛公益和頭銜通常不是核心。','Prioritize subject-relevant reading, research, competitions or work that demonstrate academic motivation and method; generic service and titles are usually secondary.')
          :destination==='Singapore'
            ? localized(locale,'学术与项目资格仍是主线；活动在奖学金、面试、特殊项目或整体材料中可能提供区分度，必须有明确成果和个人贡献。','學術與項目資格仍是主線；活動在獎學金、面試、特殊項目或整體材料中可能提供區分度，必須有明確成果和個人貢獻。','Academic and program eligibility remain primary; activities may differentiate scholarships, interviews or holistic materials when outcomes and individual contribution are clear.')
            :destination==='Japan'
              ? localized(locale,'作用取决于英语授课、日语授课及综合型选拔路径；研究计划、竞赛或作品只有在具体项目要求或面试中可用时才提高优先级。','作用取決於英語授課、日語授課及綜合型選拔路徑；研究計畫、競賽或作品只有在具體項目要求或面試中可用時才提高優先級。','Value depends on the English-taught, Japanese-taught or comprehensive-selection route; research, competitions or work rise in priority only when the exact program or interview can use them.')
              :localized(locale,'先以项目学术门槛和先修为主，再判断活动是否进入奖学金、面试、作品集或补充材料。','先以項目學術門檻和先修為主，再判斷活動是否進入獎學金、面試、作品集或補充材料。','Start with academic thresholds and prerequisites, then determine whether activities enter scholarship, interview, portfolio or supplementary review.'),
    }))
    const evidenceAudit:GradeSpecificPlan['evidenceAudit']=[
      {
        area:'academic',
        status:hasReadableTranscript&&hasOfficialAcademic?'strong':hasTranscript||hasOfficialAcademic?'usable':'missing',
        evidence:hasReadableTranscript
          ? localized(locale,`成绩单文本已在本地读取；当前成绩口径为 ${profile.assessmentConfidence.value||'待确认'}。`,`成績單文字已在本機讀取；目前成績口徑為 ${profile.assessmentConfidence.value||'待確認'}。`,`Transcript text was read locally; the current attainment basis is ${profile.assessmentConfidence.value||'to confirm'}.`)
          :hasTranscript
            ? localized(locale,`已记录成绩单文件，但内容尚未解析或人工复核；当前成绩口径为 ${profile.assessmentConfidence.value||'待确认'}。`,`已記錄成績單檔案，但內容尚未解析或人工覆核；目前成績口徑為 ${profile.assessmentConfidence.value||'待確認'}。`,`A transcript file is recorded, but its contents have not been parsed or manually reviewed; the current attainment basis is ${profile.assessmentConfidence.value||'to confirm'}.`)
          : localized(locale,'当前只有自述成绩或区间，尚无成绩单证据。','目前只有自述成績或區間，尚無成績單證據。','Current attainment is self-reported or range-based without transcript evidence.'),
        planningImpact:localized(locale,'决定院校梯队、课程强度和是否具备项目先修资格。','決定院校梯隊、課程強度和是否具備項目先修資格。','Controls shortlist tiering, course rigor and prerequisite eligibility.'),
        nextAction:hasReadableTranscript&&hasOfficialAcademic?localized(locale,'每学期更新逐科成绩与预测分变化。','每學期更新逐科成績與預測分變化。','Update subject results and predicted grades each term.'):hasTranscript?localized(locale,'由学生或升学指导核对文件中的逐科成绩、学期、评分尺度与正式/预测状态后再冻结梯队。','由學生或升學指導核對檔案中的逐科成績、學期、評分尺度與正式／預測狀態後再凍結梯隊。','Have the student or counselor verify subject grades, terms, grading scale and official/predicted status before freezing tiers.'):localized(locale,'补最近 2–3 学期成绩单，并标注正式、预测或个人估计。','補最近 2–3 學期成績單，並標註正式、預測或個人估計。','Add the last 2–3 terms and label results as official, predicted or estimated.'),
      },
      {
        area:'subject-fit',
        status:(profile.subjectPerformance.value&&profile.subjectPerformance.value!=='unsure'&&profile.proposedMajors.value?.length)?'usable':'weak',
        evidence:localized(locale,`专业方向：${(profile.proposedMajors.value||profile.majorInterests.value||[]).join(' / ')||'待探索'}；分科判断：${profile.subjectPerformance.value||'待确认'}。`,`專業方向：${(profile.proposedMajors.value||profile.majorInterests.value||[]).join(' / ')||'待探索'}；分科判斷：${profile.subjectPerformance.value||'待確認'}。`,`Subject direction: ${(profile.proposedMajors.value||profile.majorInterests.value||[]).join(' / ')||'to explore'}; subject evidence: ${profile.subjectPerformance.value||'to confirm'}.`),
        planningImpact:localized(locale,'决定具体专业、项目先修、IB/A-Level 选课以及活动主线。','決定具體專業、項目先修、IB/A-Level 選課以及活動主線。','Drives exact programs, prerequisites, IB/A-Level choices and the evidence strand.'),
        nextAction:localized(locale,'用目标项目官方先修要求和一次真实项目体验共同验证，不只依据兴趣标签。','用目標項目官方先修要求和一次真實項目體驗共同驗證，不只依據興趣標籤。','Validate against official prerequisites and one authentic subject project, not interest labels alone.'),
      },
      {
        area:'activities',
        status:evidencedActivities.length>=2?'strong':evidencedActivities.length===1?'usable':activities.length?'weak':'missing',
        evidence:evidencedActivities.length
          ? localized(locale,`${evidencedActivities.length} 项经历同时记录了成果/产出以及持续时间/个人角色。`,`${evidencedActivities.length} 項經歷同時記錄了成果／產出以及持續時間／個人角色。`,`${evidencedActivities.length} experience(s) include both an outcome/output and duration/individual role.`)
          : localized(locale,'尚无同时具备角色、持续时间和可核验产出的活动证据。','尚無同時具備角色、持續時間和可核驗產出的活動證據。','No activity yet combines role, duration and a reviewable output.'),
        planningImpact:localized(locale,'影响已选目的地中的整体审查、学科动机、奖学金、作品集与面试素材，但不替代成绩；具体作用由下方目的地分项说明。','影響已選目的地中的整體審查、學科動機、獎學金、作品集與面試素材，但不替代成績；具體作用由下方目的地分項說明。','Affects holistic review, subject motivation, scholarships, portfolios and interviews within the selected destinations, but never replaces attainment; destination-specific effects are listed below.'),
        nextAction:localized(locale,'只保留 1–2 条与专业直接相关的主线，补齐个人贡献、过程、结果和第三方证据。','只保留 1–2 條與專業直接相關的主線，補齊個人貢獻、過程、結果和第三方證據。','Keep one or two subject-relevant strands and document individual contribution, process, outcome and third-party evidence.'),
        destinationEffects:activityDestinationEffects,
      },
      {
        area:'school-context',
        status:hasTeacher&&hasCounselor?'strong':hasTeacher||hasCounselor?'usable':'missing',
        evidence:hasTeacher||hasCounselor?localized(locale,`${hasTeacher?'已有教师评估':'缺教师评估'}；${hasCounselor?'已有升学指导定位':'缺升学指导定位'}。`,`${hasTeacher?'已有教師評估':'缺教師評估'}；${hasCounselor?'已有升學指導定位':'缺升學指導定位'}。`,`${hasTeacher?'Teacher assessment available':'Teacher assessment missing'}; ${hasCounselor?'counselor positioning available':'counselor positioning missing'}.`):localized(locale,'尚无教师或升学指导对课程难度、校内位置和成熟度的校准。','尚無教師或升學指導對課程難度、校內位置和成熟度的校準。','No teacher or counselor calibration of rigor, school context or maturity is recorded.'),
        planningImpact:localized(locale,'校准成绩含金量、选课负荷、推荐信策略和学校内部时间线。','校準成績含金量、選課負荷、推薦信策略和學校內部時間線。','Calibrates attainment context, workload, recommendations and internal deadlines.'),
        nextAction:localized(locale,'由任课老师与升学指导分别确认学术潜力、风险、预测分和推荐信证据。','由任課老師與升學指導分別確認學術潛力、風險、預測分和推薦信證據。','Have subject teachers and the counselor separately confirm potential, risks, predictions and recommendation evidence.'),
      },
      {
        area:'constraints',
        status:profile.budget.value&&profile.countries.value?.length&&profile.priorityTradeoffs.value?'strong':'weak',
        evidence:localized(locale,`目的地 ${(profile.countries.value||[]).map(value=>destinationLabel(value,locale)).join(' / ')||'待确认'}；预算 ${profile.budget.value?`${profile.budget.value.currency} ${profile.budget.value.amount.toLocaleString()}`:'待确认'}；取舍 ${profile.priorityTradeoffs.value||'待确认'}。`,`目的地 ${(profile.countries.value||[]).map(value=>destinationLabel(value,locale)).join(' / ')||'待確認'}；預算 ${profile.budget.value?`${profile.budget.value.currency} ${profile.budget.value.amount.toLocaleString()}`:'待確認'}；取捨 ${profile.priorityTradeoffs.value||'待確認'}。`,`Destinations ${(profile.countries.value||[]).map(value=>destinationLabel(value,locale)).join(' / ')||'to confirm'}; budget ${profile.budget.value?`${profile.budget.value.currency} ${profile.budget.value.amount.toLocaleString()}`:'to confirm'}; trade-off ${profile.priorityTradeoffs.value||'to confirm'}.`),
        planningImpact:localized(locale,'用于剔除不可执行路径并决定品牌、专业实力、成本与毕业后路径之间的权重。','用於剔除不可執行路徑並決定品牌、專業實力、成本與畢業後路徑之間的權重。','Removes infeasible routes and weights brand, subject strength, cost and post-study pathways.'),
        nextAction:localized(locale,'每次国家、预算或品牌/专业偏好变化后重新计算，不沿用旧名单。','每次國家、預算或品牌／專業偏好變化後重新計算，不沿用舊名單。','Recalculate after any destination, budget or brand/program preference change; never reuse the old order.'),
      },
    ]
    const inputsUsed=unique([
      localized(locale,`${curriculumLabel(profile.curriculum.value,locale)} · ${academicScoreLabel(profile.academicScore.value,locale)||'成绩待确认'}`,`${curriculumLabel(profile.curriculum.value,locale)} · ${academicScoreLabel(profile.academicScore.value,locale)||'成績待確認'}`,`${curriculumLabel(profile.curriculum.value,locale)} · ${academicScoreLabel(profile.academicScore.value,locale)||'results to confirm'}`),
      localized(locale,`目标方向：${(profile.proposedMajors.value||profile.majorInterests.value||[]).join(' / ')}`,`目標方向：${(profile.proposedMajors.value||profile.majorInterests.value||[]).join(' / ')}`,`Subject direction: ${(profile.proposedMajors.value||profile.majorInterests.value||[]).join(' / ')}`),
      localized(locale,`国家倾向：${(profile.countries.value||[]).map(value=>destinationLabel(value,locale)).join(' / ')}`,`國家傾向：${(profile.countries.value||[]).map(value=>destinationLabel(value,locale)).join(' / ')}`,`Destinations: ${(profile.countries.value||[]).map(value=>destinationLabel(value,locale)).join(' / ')}`),
      localized(locale,`预算与取舍：${profile.budget.value?.currency||''} ${profile.budget.value?.amount?.toLocaleString()||'待确认'} · ${profile.priorityTradeoffs.value||'balanced'}`,`預算與取捨：${profile.budget.value?.currency||''} ${profile.budget.value?.amount?.toLocaleString()||'待確認'} · ${profile.priorityTradeoffs.value||'balanced'}`,`Budget and trade-off: ${profile.budget.value?.currency||''} ${profile.budget.value?.amount?.toLocaleString()||'to confirm'} · ${profile.priorityTradeoffs.value||'balanced'}`),
      ...((profile.activityEvidence.value||[]).slice(0,3).map(item=>localized(locale,`活动证据：${item.officialName}`,`活動證據：${item.officialName}`,`Activity evidence: ${item.officialName}`))),
      ...(profile.teacherAssessment.value?[localized(locale,'已纳入教师评估','已納入教師評估','Teacher assessment included')]:[]),
      ...(profile.counselorAssessment.value&&profile.counselorAssessment.value!=='none'?[localized(locale,'已纳入升学指导评估','已納入升學指導評估','Counselor assessment included')]:[]),
      ...documents.slice(0,3).map(name=>localized(locale,`本地材料：${name}`,`本機材料：${name}`,`Local evidence: ${name}`)),
    ]).filter(value=>!/:\s*$/.test(value))
    if(early)return{
      mode:'early-exploration',
      headline:localized(locale,'9/10 年级：先保留专业入口，再建立一条高质量证据主线','9/10 年級：先保留專業入口，再建立一條高品質證據主線','Grades 9–10: protect subject options, then build one high-quality evidence strand'),
      objective:localized(locale,'本阶段不追求提前包装申请，而是用下一学年选课、真实成绩、教师反馈和可验证项目判断专业适配，并在 11 年级前形成第一版多国院校路径。','本階段不追求提前包裝申請，而是用下一學年選課、真實成績、教師回饋和可驗證項目判斷專業適配，並在 11 年級前形成第一版多國院校路徑。','This stage is not premature application packaging. It uses next-year courses, actual attainment, teacher feedback and reviewable work to test subject fit and form a first multi-country route map before Grade 11.'),
      inputsUsed,
      evidenceAudit,
      nextDecisionGate:localized(locale,'下一决策门：选课组合经学校确认，并完成一项专业验证项目后，重新评估专业方向与国家组合。','下一決策門：選課組合經學校確認，並完成一項專業驗證項目後，重新評估專業方向與國家組合。','Next decision gate: after the school confirms the course combination and one subject-validation project is complete, reassess subject direction and destination mix.'),
      counselorChecks:[
        localized(locale,'核对学校真实开课、IB HL/SL 或 A-Level 组合规则与分班门槛。','核對學校真實開課、IB HL/SL 或 A-Level 組合規則與分班門檻。','Verify actual school offerings, IB HL/SL or A-Level combination rules and placement thresholds.'),
        localized(locale,'每学期用分科成绩、作业质量、投入时间和任课老师意见复盘一次，不把课程难度当作唯一目标。','每學期用分科成績、作業品質、投入時間和任課老師意見複盤一次，不把課程難度當作唯一目標。','Review subject results, work quality, time demand and teacher feedback each term; difficulty is not the sole objective.'),
        localized(locale,'活动只保留 1–2 条主线，检查个人角色、持续时间、外部反馈、成果与真实性。','活動只保留 1–2 條主線，檢查個人角色、持續時間、外部回饋、成果與真實性。','Keep one or two activity strands and verify individual role, duration, external feedback, outcome and authenticity.'),
      ],
    }
    const workflowLabels:Record<string,[string,string,string]>={
      'United States':['美国','美國','US'],
      'United Kingdom':['英国','英國','UK'],
      Canada:['加拿大','加拿大','Canada'],
      Singapore:['新加坡','新加坡','Singapore'],
      Japan:['日本','日本','Japan'],
      Australia:['澳大利亚','澳大利亞','Australia'],
      'Hong Kong':['中国香港','中國香港','Hong Kong'],
      Europe:['欧洲各目标项目','歐洲各目標項目','each European target program'],
    }
    const workflowNames=(profile.countries.value||[]).map(destination=>localized(locale,...(workflowLabels[destination]||[destination,destination,destination])))
    const workflowList=locale==='en'?workflowNames.join(', '):workflowNames.join('、')
    return{
      mode:'application-execution',
      headline:localized(locale,'11 年级及以后：以逐校逐项目执行表管理多国联申','11 年級及以後：以逐校逐項目執行表管理多國聯申','Grade 11 and beyond: manage multi-country applications through an exact school-by-program execution table'),
      objective:localized(locale,'每所目标校必须绑定具体项目、招生路径、资格与先修、语言或标化、作品集/面试、官方截止日期、材料到达规则和校内完成线；未发布的申请季不沿用旧日期。','每所目標校必須綁定具體項目、招生路徑、資格與先修、語言或標準化考試、作品集／面試、官方截止日期、材料到達規則和校內完成線；未發布的申請季不沿用舊日期。','Every target must bind to an exact program, admissions route, eligibility and prerequisites, language/testing, portfolio/interview, official deadline, receipt rules and an internal completion date. Unpublished cycles never inherit old dates.'),
      inputsUsed,
      evidenceAudit,
      nextDecisionGate:localized(locale,'下一决策门：目标项目的学术、先修、语言、选拔方式和申请轮次五项证据齐全后，才冻结最终申请组合。','下一決策門：目標項目的學術、先修、語言、選拔方式和申請輪次五項證據齊全後，才凍結最終申請組合。','Next decision gate: freeze the final application portfolio only after academic, prerequisite, language, selection and application-round evidence is complete for every target program.'),
      counselorChecks:[
        localized(locale,'逐校确认申请账户、申请轮次、时区、送分、推荐信、补件与作品集是否有独立截止。','逐校確認申請帳戶、申請輪次、時區、送分、推薦信、補件與作品集是否有獨立截止。','Confirm application account, round, time zone and any separate score, reference, supplement or portfolio deadline per school.'),
        localized(locale,`只为已选目的地（${workflowList}）维护独立工作流，不用国家通用日期替代学校与项目官网。`,`只為已選目的地（${workflowList}）維護獨立工作流，不用國家通用日期替代學校與項目官網。`,`Maintain separate workflows only for the selected destinations (${workflowList}); country-level dates never replace school and program evidence.`),
        localized(locale,'正式成绩、预测分、语言分项或目标专业变化后，立即重算资格、梯队与材料优先级。','正式成績、預測分、語言分項或目標專業變化後，立即重算資格、梯隊與材料優先級。','Recalculate eligibility, tiers and material priorities after any change to official/predicted grades, English components or target subject.'),
      ],
    }
  }

  private applicationPlan(profile:StudentProfile, timeline: TimelineItem[], locale: Locale): ApplicationPlanRow[] {
    const routeFor = (country:string) => country === 'United States'
      ? localized(locale,'Common App 或院校独立申请','Common App 或院校獨立申請','Common App or institution application')
      : country === 'United Kingdom' ? 'UCAS'
        : country === 'Japan' ? localized(locale,'国际生英语／日语授课路径','國際生英語／日語授課路徑','International English- or Japanese-taught route')
          : country === 'Singapore' ? localized(locale,'院校独立申请','院校獨立申請','Institution application')
            : localized(locale,'院校官方申请路径','院校官方申請路徑','Official institution route')
    const stepsFor=(item:TimelineItem, country:string):ApplicationPlanRow['executionSteps']=>{
      const checks=item.requirementChecks||[]
      const has=(field:NonNullable<TimelineItem['requirementChecks']>[number]['field'])=>checks.find(check=>check.field===field)
      const routeSpecific=country==='United States'
        ? localized(locale,'完成活动表、主文书与逐校补充材料；逐校确认标化送分政策。','完成活動表、主文書與逐校補充材料；逐校確認標準化考試送分政策。','Complete the activity list, main essay and school supplements; confirm testing policy school by school.')
        :country==='United Kingdom'
          ? localized(locale,'完成课程相关个人陈述证据、预测分与学校推荐；独立考试和面试单独倒排。','完成課程相關個人陳述證據、預測分與學校推薦；獨立考試和面試單獨倒排。','Complete subject-related statement evidence, predicted grades and the school reference; plan separate tests and interviews independently.')
          :country==='Singapore'
            ? localized(locale,'完成院校独立申请、资格证明及项目要求的短文、测试或面试材料。','完成院校獨立申請、資格證明及項目要求的短文、測試或面試材料。','Complete the institution application, qualification evidence and any program writing, test or interview materials.')
            :country==='Japan'
              ? localized(locale,'先冻结英语／日语授课和国际生选拔路径，再准备 EJU、校内考、语言、理由书或面试材料。','先凍結英語／日語授課和國際生選拔路徑，再準備 EJU、校內考、語言、理由書或面試材料。','Freeze the English/Japanese-taught and international-selection route before preparing EJU, university exams, language, statement or interview materials.')
              :localized(locale,'按精确项目要求完成申请表、学术材料和补充材料。','按精確項目要求完成申請表、學術材料和補充材料。','Complete the application, academic records and supplements for the exact program.')
      return [
        {phase:'eligibility',timing:applicationWorkbackTiming(item.action,20,24,locale),action:has('academic')?.detail||localized(locale,'确认学历资格、成绩口径、先修与招生路径；缺证据时不得冻结选校。','確認學歷資格、成績口徑、先修與招生路徑；缺證據時不得凍結選校。','Confirm qualification, attainment basis, prerequisites and route; do not freeze the shortlist while evidence is missing.'),basis:'internal-planning-window',owner:'counselor'},
        {phase:'testing',timing:applicationWorkbackTiming(item.action,16,20,locale),action:has('language')?.detail||localized(locale,'建立语言与适用标化考试的正式分项基线，并预留一次补考窗口。','建立語言與適用標準化考試的正式分項基準，並預留一次補考窗口。','Establish official English and applicable testing subscores, preserving one retake window.'),basis:'internal-planning-window',owner:'student'},
        {phase:'materials',timing:applicationWorkbackTiming(item.action,12,16,locale),action:routeSpecific,basis:'internal-planning-window',owner:'student'},
        {phase:'recommendations',timing:applicationWorkbackTiming(item.action,10,12,locale),action:localized(locale,'确认推荐人、学校提交方式、校内截止和预测分冻结时间；给推荐人提供有证据的课程与项目摘要。','確認推薦人、學校提交方式、校內截止和預測分凍結時間；給推薦人提供有證據的課程與項目摘要。','Confirm recommenders, school submission method, internal deadline and prediction freeze; provide an evidence-based course and project brief.'),basis:'internal-planning-window',owner:'shared'},
        ...(has('portfolio-interview')?.status==='verified'?[{phase:'portfolio-interview' as const,timing:applicationWorkbackTiming(item.action,10,14,locale),action:has('portfolio-interview')!.detail,basis:'official-evidence' as const,owner:'student' as const}]:[]),
        {phase:'submission',timing:item.evidenceStatus==='verified-date'?localized(locale,'官方轮次（已核验）','官方輪次（已核驗）','Official round (verified)'):localized(locale,'申请季发布后立即锁定','申請季發布後立即鎖定','Lock immediately after cycle publication'),action:item.action,basis:item.evidenceStatus==='verified-date'?'official-evidence':'internal-planning-window',owner:'shared'},
      ]
    }
    const checklistFor=(item:TimelineItem, country:string):ApplicationPlanRow['materialChecklist']=>{
      const ready=new Set(profile.applicationReadiness.value||[])
      const checks=item.requirementChecks||[]
      const portfolio=checks.find(check=>check.field==='portfolio-interview')
      const language=checks.find(check=>check.field==='language')
      const current=(key:string):'ready'|'in-progress'|'missing'=>ready.has(key)?'ready':profile.timeline.value==='materials'||(key==='testing'&&profile.timeline.value==='testing')?'in-progress':'missing'
      const label=(cn:string,tw:string,en:string)=>localized(locale,cn,tw,en)
      return [
        {id:'academic-records',label:label('成绩单、预测分与课程证明','成績單、預測分與課程證明','Transcript, predictions and curriculum evidence'),status:current('transcript'),owner:'counselor',nextAction:current('transcript')==='ready'?label('核对课程名称、评分尺度、预测分签发人与提交方式。','核對課程名稱、評分尺度、預測分簽發人與提交方式。','Verify course names, grading scale, prediction issuer and submission method.'):label('补齐最近成绩单，并确认预测分与学校提交口径。','補齊最近成績單，並確認預測分與學校提交口徑。','Complete recent transcripts and confirm prediction and school-submission rules.')},
        {id:'testing',label:label('语言与适用标化','語言與適用標準化考試','English and applicable testing'),status:current('testing'),owner:'student',nextAction:language?.status==='verified'?language.detail:label('建立正式分项基线，并按项目要求预留补考与送分时间。','建立正式分項基準，並按項目要求預留補考與送分時間。','Establish official subscores and preserve retake and score-delivery time.')},
        {id:'activities',label:country==='United Kingdom'?label('学科探索与活动证据','學科探索與活動證據','Subject exploration evidence'):label('活动清单与成果证据','活動清單與成果證據','Activity list and outcome evidence'),status:current('activities'),owner:'student',nextAction:label('只保留可说明持续时间、个人责任、成果与真实性的经历。','只保留可說明持續時間、個人責任、成果與真實性的經歷。','Retain experiences with clear duration, attributable responsibility, outcome and authenticity.')},
        {id:'recommendations',label:label('推荐人、学校推荐与校内流程','推薦人、學校推薦與校內流程','Recommenders, school reference and internal process'),status:current('recommenders'),owner:'shared',nextAction:label('确认推荐人、校内截止、提交账号及给老师的证据摘要。','確認推薦人、校內截止、提交帳號及給老師的證據摘要。','Confirm recommenders, internal deadline, submission account and teacher evidence brief.')},
        {id:'writing',label:country==='United States'?label('主文书与逐校补充文书','主文書與逐校補充文書','Main essay and school supplements'):country==='United Kingdom'?label('UCAS 回答与学科证据','UCAS 回答與學科證據','UCAS responses and subject evidence'):country==='Japan'?label('志望理由书与项目特定材料','志望理由書與項目特定材料','Statement of purpose and program materials'):label('申请短文与项目补充材料','申請短文與項目補充材料','Application writing and program supplements'),status:current('writing'),owner:'student',nextAction:label('先建立证据素材库，再按该项目问题和字数要求写作。','先建立證據素材庫，再按該項目問題和字數要求寫作。','Build an evidence bank, then draft to the exact prompts and limits.')},
        {id:'portfolio-interview',label:label('作品集、测试或面试','作品集、測試或面試','Portfolio, test or interview'),status:portfolio?.status==='verified'?current('portfolio'):'not-applicable',owner:'student',nextAction:portfolio?.status==='verified'?portfolio.detail:label('当前证据未确认独立要求；申请季更新时复核。','目前證據未確認獨立要求；申請季更新時覆核。','No separate requirement is confirmed; recheck when the cycle updates.')},
      ]
    }
    return timeline.filter((item):item is TimelineItem & {schoolName:string;programName:string;evidenceStatus:'verified-date'|'awaiting-publication'}=>item.taskType==='school-deadline'&&Boolean(item.schoolName&&item.programName)&&(item.evidenceStatus==='verified-date'||item.evidenceStatus==='awaiting-publication')).map(item=>{
      const school=allSchools.find(candidate=>candidate.name===item.schoolName)
      const country=school?.country||localized(locale,'待确认','待確認','To confirm')
      return {country,schoolName:item.schoolName,programName:item.programName,applicationRoute:routeFor(school?.country||''),officialDeadline:item.action,internalDeadline:item.internalTarget||localized(locale,'设为官方截止前 4 周','設為官方截止前 4 週','Set four weeks before the official deadline'),materials:item.deliverables||[],materialChecklist:checklistFor(item,school?.country||''),requirementChecks:item.requirementChecks||[],sourceUrl:item.sourceUrl,checkedAt:item.checkedAt,evidenceStatus:item.evidenceStatus,officialMilestones:item.evidenceStatus==='verified-date'?officialMilestonesFromEvidence(item.action,item.sourceUrl,item.checkedAt):[],executionSteps:stepsFor(item,country)}
    })
  }

  private programAnnualTotal(program: ProgramRecord) {
    const tuition = program.tuition.period === 'total-program'
      ? program.tuition.max / Math.max(Number(program.duration.match(/\d+(?:\.\d+)?/)?.[0]) || 1, 1)
      : program.tuition.max
    return tuition + program.livingCost.max
  }

  private programComparableCost(profile: StudentProfile, program: ProgramRecord) {
    const tuition = program.tuition.period === 'total-program'
      ? program.tuition.max / Math.max(Number(program.duration.match(/\d+(?:\.\d+)?/)?.[0]) || 1, 1)
      : program.tuition.max
    return profile.budget.value?.includesLiving === false || profile.budgetScope.value === 'tuition-only' ? tuition : tuition + program.livingCost.max
  }

  private allowedBudget(profile: StudentProfile) {
    const budget = profile.budget.value
    if (!budget) return null
    const flexibility = profile.budgetFlexibility.value
    const multiplier = flexibility === 'five' ? 1.05 : flexibility === 'ten' ? 1.1 : flexibility === 'flexible' ? 1.2 : 1
    return budget.amount * multiplier
  }

  private programBudgetStatus(profile: StudentProfile, program: ProgramRecord, convert: (amount: number, from: Currency, to: Currency) => number): SchoolRecommendation['budgetStatus'] {
    const budget = profile.budget.value
    if (!budget) return 'stretch'
    const cost = convert(this.programComparableCost(profile, program), program.tuition.currency, budget.currency)
    const annualBudget=budget.period==='total'
      ? budget.amount/Math.max(Number(program.duration.match(/\d+(?:\.\d+)?/)?.[0])||1,1)
      : budget.amount
    if (cost <= annualBudget) return 'within'
    const allowed = budget.period==='total'
      ? (this.allowedBudget(profile)||budget.amount)/Math.max(Number(program.duration.match(/\d+(?:\.\d+)?/)?.[0])||1,1)
      : this.allowedBudget(profile) || annualBudget
    return cost <= allowed ? 'stretch' : 'over'
  }

  private scoreProgram(profile: StudentProfile, program: ProgramRecord, locale: Locale, convert: (amount: number, from: Currency, to: Currency) => number): SchoolRecommendation {
    const school = programSchool(program)
    const academic = academicAssessment(profile, locale)
    const subjectFit = exactSubjectFit(profile, program)
    const requestedFeatures = [...(profile.learningStyle.value || []), ...(profile.schoolPreferences.value || []), ...(profile.environment.value || [])]
    const featureHits = unique(requestedFeatures.filter(feature => (preferenceTags[feature] || [feature]).some(tag => program.learningFeatures.includes(tag))))
    const careerEvidence = [...(profile.careerInterests.value || []), ...(profile.priorities.value || [])]
    const careerText = `${program.careerOutcomes.join(' ')} ${program.industryLinks.map(item => item.en).join(' ')}`.toLowerCase()
    const careerHits = careerEvidence.filter(value => {
      const terms = value === 'creative-industry' ? ['media', 'content', 'communication', 'creative'] : value === 'employment' || value === 'career' ? ['industry', 'internship'] : [value]
      return terms.some(term => careerText.includes(term))
    })
    const budgetStatus = this.programBudgetStatus(profile, program, convert)
    const academicGap = academic.level - program.academicSelectivity
    let tier: SchoolRecommendation['tier'] = academicGap < -.35 ? 'reach' : academicGap > .7 ? 'safety' : 'match'
    // A provisional or low-confidence academic baseline must never produce a
    // reassuring "safer" label. The program can remain visible, but the tier
    // stays at match until official/predicted evidence is available.
    if(academic.confidence<.7&&tier==='safety')tier='match'
    const languageRequirement = program.languageRequirements.find(requirement => requirement.minimumOverall)
    const languageStatus:SchoolRecommendation['eligibility']['english']=englishRequirementStatus(profile,languageRequirement)
    const subjectsStatus=prerequisiteStatus(profile,program)
    if((languageStatus!=='met'||subjectsStatus!=='met')&&tier==='safety')tier='match'
    const portfolioEvidence = (profile.highlights.value || []).includes('portfolio')
    const specializationScore = subjectFit.score
    const subjectStrengthScore = rankSignal(program, 'subject')
    const institutionScore = rankSignal(program, 'institution')
    const learningScore = Math.min(100, 48 + featureHits.length * 14)
    const careerScore = Math.min(100, 48 + careerHits.length * 15 + (program.internship ? 10 : 0))
    const academicScore = Math.max(20, Math.min(100, 68 + academicGap * 18))
    const costScore = budgetStatus === 'within' ? 88 : budgetStatus === 'stretch' ? 58 : 0
    const priorityLens = profile.priorityTradeoffs.value || 'balanced'
    const weights = priorityLens === 'brand'
      ? { specialization: .18, subject: .14, institution: .36, learning: .07, career: .08, academic: .1, cost: .07 }
      : priorityLens === 'fit'
        ? { specialization: .42, subject: .18, institution: .06, learning: .13, career: .09, academic: .08, cost: .04 }
        : priorityLens === 'cost'
          ? { specialization: .2, subject: .13, institution: .08, learning: .08, career: .08, academic: .08, cost: .35 }
          : { specialization: .25, subject: .18, institution: .15, learning: .1, career: .1, academic: .12, cost: .1 }
    const exactFocusGuard = subjectFit.requestedFocus.length > 0 && subjectFit.focusMatches.some(focus => focus.strength === 'signature') ? 8 : 0
    const activitySignal=activityAdmissionSignal(profile,program)
    const score = specializationScore * weights.specialization + subjectStrengthScore * weights.subject + institutionScore * weights.institution + learningScore * weights.learning + careerScore * weights.career + academicScore * weights.academic + costScore * weights.cost + exactFocusGuard + activitySignal
    const matchedFocus = subjectFit.focusMatches.map(focus => focus.officialLabel)
    const specializationLevel = subjectFit.focusMatches.some(focus => focus.strength === 'signature') || (subjectFit.detailedRequest&&subjectFit.exactHits.length) ? 'exact' : subjectFit.focusMatches.length ? 'strong' : 'broad'
    const impact = (value: number): RecommendationFactor['impact'] => value >= 88 ? 'decisive' : value >= 72 ? 'strong' : value >= 55 ? 'supporting' : 'constraint'
    const factors: RecommendationFactor[] = [
      { label: localized(locale, '细分方向契合', '細分方向契合', 'Specialisation fit'), impact: impact(specializationScore), detail: matchedFocus.length ? localized(locale, `你选择的具体方向与 ${matchedFocus.join('、')} 直接对应；匹配来自正式项目结构，不是“创意/传媒”宽标签。`, `你選擇的具體方向與 ${matchedFocus.join('、')} 直接對應；匹配來自正式項目結構，不是「創意／傳媒」寬標籤。`, `Your chosen direction maps directly to ${matchedFocus.join(', ')} in the formal program structure, not a broad creative/media tag.`) : localized(locale, '只达到宽口径传播/媒体相关，不能视为细分方向命中。', '只達到寬口徑傳播／媒體相關，不能視為細分方向命中。', 'This is only broad communication/media adjacency, not a specialisation-level match.') },
      { label: localized(locale, '专业学科实力', '專業學科實力', 'Subject strength'), impact: impact(subjectStrengthScore), detail: rankingText(program, 'subject', locale) },
      { label: localized(locale, '学校综合品牌', '學校綜合品牌', 'Institution brand'), impact: impact(institutionScore), detail: rankingText(program, 'institution', locale) },
      { label: localized(locale, '学习方式', '學習方式', 'Learning method'), impact: impact(learningScore), detail: featureHits.length ? localized(locale, `官网可核验的项目特征与 ${featureHits.join('、')} 偏好重合。`, `官網可核驗的項目特徵與 ${featureHits.join('、')} 偏好重合。`, `Verified program features align with ${featureHits.join(', ')}.`) : localized(locale, '当前偏好与已核验教学特征重合有限。', '目前偏好與已核驗教學特徵重合有限。', 'Current preferences have limited overlap with verified teaching features.') },
      { label: localized(locale, '职业与产业连接', '職業與產業連結', 'Career & industry'), impact: impact(careerScore), detail: program.internship ? program.internship[locale] : localized(locale, '未核验到项目级实习安排。', '未核驗到項目級實習安排。', 'No program-level internship route has been verified.') },
      { label: localized(locale, '学术与语言资格', '學術與語言資格', 'Academic & English eligibility'), impact: languageStatus==='met'&&subjectsStatus==='met'?impact(academicScore):'constraint', detail: localized(locale, `${academic.detail}；${languageStatus==='met'?'已记录的语言考试类型、总分和全部公布分项均达到参考':languageStatus==='gap'?`当前语言证据低于已记录门槛（${languageRequirement?.detail}）`:'考试类型、正式性、总分或分项尚未完整核验'}；${subjectsStatus==='met'?'已记录的先修科目有对应证据':'项目先修科目尚未在逐科成绩中完整核验'}。`, `${academic.detail}；${languageStatus==='met'?'已記錄的語言考試類型、總分和全部公布分項均達到參考':languageStatus==='gap'?`目前語言證據低於已記錄門檻（${languageRequirement?.detail}）`:'考試類型、正式性、總分或分項尚未完整核驗'}；${subjectsStatus==='met'?'已記錄的先修科目有對應證據':'項目先修科目尚未在逐科成績中完整核驗'}。`, `${academic.detail}; ${languageStatus==='met'?'the recorded test type, overall score and every published component meet the reference':languageStatus==='gap'?`current English evidence is below the recorded threshold (${languageRequirement?.detail})`:'test type, official status, overall score or components are not fully verified'}; ${subjectsStatus==='met'?'recorded prerequisite subjects have corresponding evidence':'program prerequisites are not fully verified against subject-by-subject results'}.`) },
    ]
    const priorityFit = [
      { id: 'specialization' as const, label: localized(locale,'细分方向','細分方向','Specialisation'), value: specializationScore, detail: factors[0].detail },
      { id: 'subjectStrength' as const, label: localized(locale,'学科实力','學科實力','Subject strength'), value: subjectStrengthScore, detail: factors[1].detail },
      { id: 'institutionBrand' as const, label: localized(locale,'学校品牌','學校品牌','Institution brand'), value: institutionScore, detail: factors[2].detail },
      { id: 'learning' as const, label: localized(locale,'培养方式','培養方式','Learning'), value: learningScore, detail: factors[3].detail },
      { id: 'career' as const, label: localized(locale,'产业连接','產業連結','Career'), value: careerScore, detail: factors[4].detail },
      { id: 'cost' as const, label: localized(locale,'成本可行','成本可行','Cost'), value: costScore, detail: budgetStatus === 'within' ? localized(locale,'年度规划成本在已确认预算内。','年度規劃成本在已確認預算內。','Estimated annual cost fits the confirmed budget.') : budgetStatus === 'over' ? localized(locale,'年度总成本估算超过当前确认预算；院校仍保留，但必须通过调整预算、奖学金或替代校区/路径解决。','年度總成本估算超過目前確認預算；院校仍保留，但必須透過調整預算、獎學金或替代校區／路徑解決。','Estimated annual total cost exceeds the confirmed budget. The program remains visible, but requires a budget change, scholarship, or an alternative campus/pathway.') : localized(locale,'年度总成本接近或略高于预算，需要使用已确认的预算弹性或奖学金条件。','年度總成本接近或略高於預算，需要使用已確認的預算彈性或獎學金條件。','Estimated annual total is near or above budget and requires the confirmed flexibility or scholarship support.') },
    ].map(item => ({ id:item.id,label:item.label,level:(item.value>=88?'leading':item.value>=72?'strong':item.value>=55?'credible':item.value>0?'limited':'constraint') as 'leading'|'strong'|'credible'|'limited'|'constraint',detail:item.detail }))
    const reasons = [
      localized(locale, `${program.country} 是你明确保留的目标地；该项目因具体课程匹配进入结果，而不是用国家或学校名额凑数。`, `${program.country} 是你明確保留的目標地；該項目因具體課程匹配進入結果，而不是用國家或學校名額湊數。`, `${program.country} is an explicitly retained destination; this program enters on exact curriculum fit, not to fill a country or institution quota.`),
      factors[0].detail, factors[1].detail, ...(featureHits.length ? [factors[3].detail] : []), ...(careerHits.length ? [factors[4].detail] : []),
    ]
    const risks: string[] = []
    if (languageStatus!=='met') risks.push(factors[5].detail)
    if(subjectsStatus!=='met')risks.push(localized(locale,`先修科目待核验：${program.requiredSubjects.join('、')}。核验前不能将该项目视为稳健选择。`,`先修科目待核驗：${program.requiredSubjects.join('、')}。核驗前不能將該項目視為穩健選擇。`,`Prerequisites to verify: ${program.requiredSubjects.join(', ')}. The program cannot be treated as a safer option until verified.`))
    if (program.portfolioRequired === true && !portfolioEvidence) risks.push(localized(locale, '项目要求作品集，但画像中没有已确认作品集证据。', '項目要求作品集，但畫像中沒有已確認作品集證據。', 'The program requires a portfolio, but no confirmed portfolio evidence is recorded.'))
    if (budgetStatus !== 'within') risks.push(priorityFit.find(item=>item.id==='cost')!.detail)
    program.caveats.forEach(caveat => risks.push(caveat[locale]))
    if (academic.confidence < .7) risks.push(localized(locale, '成绩基线置信度较低，梯队在正式/预测成绩出现后必须重算。', '成績基準置信度較低，梯隊在正式／預測成績出現後必須重算。', 'Academic evidence has lower confidence; the tier must be recalculated after official or predicted results.'))
    const activities = profile.activityEvidence.value || []
    const relevantActivities = activities.filter(activity => activity.subjectTags.some(tag => requestedSubjectTerms(profile).some(term => term.includes(tag) || tag.includes(term))) || (activity.subjectTags.includes('media') && profile.majorInterests.value?.includes('creative')))
    const activityLeverage = relevantActivities.length
      ? localized(locale, `${relevantActivities.map(item=>item.officialName).join('、')}已按相关性、持续时间、个人角色、可验证结果与作品评估；在${program.country}申请体系中只作为受控的补充信号，不代替成绩和先修，也不声称院校偏好某项活动。`, `${relevantActivities.map(item=>item.officialName).join('、')}已按相關性、持續時間、個人角色、可驗證結果與作品評估；在${program.country}申請體系中只作為受控的補充訊號，不代替成績和先修，也不聲稱院校偏好某項活動。`, `${relevantActivities.map(item=>item.officialName).join(', ')} were assessed for relevance, duration, attributable role, verifiable result and output. In the ${program.country} system they remain a controlled supporting signal; they do not replace attainment or prerequisites, and no institutional preference is claimed.`)
      : localized(locale, '尚未识别到与该专业直接相关且结构化的活动证据；优先补一条有问题、过程、产出和反思的证据链。', '尚未識別到與該專業直接相關且結構化的活動證據；優先補一條有問題、過程、產出和反思的證據鏈。', 'No structured subject-relevant activity evidence is recorded; build one evidence chain with a question, process, output and reflection.')
    const lensText = priorityLens === 'brand' ? localized(locale,'学校品牌优先','學校品牌優先','institution brand first') : priorityLens === 'fit' ? localized(locale,'专业与培养质量优先','專業與培養質量優先','subject and learning fit first') : priorityLens === 'cost' ? localized(locale,'成本安全优先','成本安全優先','cost security first') : localized(locale,'组合内分工平衡','組合內分工平衡','balanced portfolio roles')
    return {
      school, programRecord: program, tier, score, reasons, risks, factors, priorityFit, budgetStatus, program: program.officialName,
      decisionHeadline: localized(locale, `在“${lensText}”前提下，${matchedFocus[0] || program.officialName}是本项目进入候选池的主要原因。`, `在「${lensText}」前提下，${matchedFocus[0] || program.officialName}是本項目進入候選池的主要原因。`, `Under a ${lensText} lens, ${matchedFocus[0] || program.officialName} is the main reason this program enters the shortlist.`),
      specializationFit: { requested: profile.proposedMajors.value || [], matched: matchedFocus, level: specializationLevel, explanation: factors[0].detail },
      brandEvidence: factors[2].detail, subjectStrengthEvidence: factors[1].detail, activityLeverage,
      eligibility: { academic: academic.confidence<.7||subjectsStatus!=='met'?'uncertain':tier === 'reach' ? 'reach' : tier === 'match' ? 'aligned' : 'comfortable', english: languageStatus, portfolio: program.portfolioRequired === true ? portfolioEvidence ? 'ready' : 'gap' : 'not-required' },
      whyAboveAlternatives: localized(locale, `排序由“${lensText}”权重驱动：细分方向与学科证据和学校品牌分别计算，预算只在可执行性或成本优先时显著改变结果。`, `排序由「${lensText}」權重驅動：細分方向與學科證據和學校品牌分別計算，預算只在可執行性或成本優先時顯著改變結果。`, `The ${lensText} weighting drives the order: specialisation and subject evidence are separate from institution brand, while cost changes rank materially only as a feasibility constraint or when selected as the priority.`),
      whatChangesRank: [localized(locale,'改变品牌/专业/成本取舍会重新加权，而不是复用同一顺序。','改變品牌／專業／成本取捨會重新加權，而不是複用同一順序。','Changing the brand/subject/cost trade-off recalculates the order.'),localized(locale,'更具体的方向（如数字社媒、新闻、影视制作、公关）会按正式主修重新排序。','更具體的方向（如數位社媒、新聞、影視製作、公關）會按正式主修重新排序。','A more specific direction such as digital/social, journalism, screen production or PR reorders programs by formal focus.'),localized(locale,'正式成绩、语言分项、作品集或更高质量的可验证活动成果会按目的地体系重新计算资格与顺序。','正式成績、語言分項、作品集或更高品質的可驗證活動成果會按目的地體系重新計算資格與順序。','Official grades, English components, portfolio evidence or stronger verifiable activity outcomes recalculate eligibility and order under the destination system.')],
    }
  }

  private selectPortfolio(candidates: SchoolRecommendation[], count: number, risk: StudentProfile['riskLevel']['value']) {
    const desired = risk === 'ambitious' ? ['reach', 'reach', 'match', 'match', 'safety'] : risk === 'conservative' ? ['match', 'safety', 'safety', 'match', 'reach'] : ['reach', 'match', 'match', 'safety', 'match']
    const selected: SchoolRecommendation[] = []
    desired.forEach(tier => {
      const item = candidates.find(candidate => candidate.tier === tier && !selected.some(value => value.school.id === candidate.school.id))
      if (item && selected.length < count) selected.push(item)
    })
    candidates.forEach(item => { if (selected.length < count && !selected.some(value => value.school.id === item.school.id)) selected.push(item) })
    return selected.sort((a,b)=>b.score-a.score)
  }

  private explainRelativeOrder(current: SchoolRecommendation, comparison: SchoolRecommendation | undefined, locale: Locale, isLeader: boolean) {
    if (!comparison) return current.whyAboveAlternatives
    const level = { leading: 4, strong: 3, credible: 2, limited: 1, constraint: 0 }
    const currentAdvantages = current.priorityFit.filter(item => level[item.level] > level[comparison.priorityFit.find(other=>other.id===item.id)?.level || 'constraint']).map(item=>item.label)
    const comparisonAdvantages = comparison.priorityFit.filter(item => level[item.level] > level[current.priorityFit.find(other=>other.id===item.id)?.level || 'constraint']).map(item=>item.label)
    if (isLeader) return localized(locale, `相比 ${comparison.school.name}，它在${currentAdvantages.slice(0,2).join('、') || '已确认的优先级组合'}上更强；${comparisonAdvantages.length ? `但 ${comparison.school.name} 在${comparisonAdvantages.slice(0,2).join('、')}上有反向优势，不应被解读为全维度落后。` : '当前没有识别到足以反转排序的相邻证据。'}`, `相比 ${comparison.school.name}，它在${currentAdvantages.slice(0,2).join('、') || '已確認的優先級組合'}上更強；${comparisonAdvantages.length ? `但 ${comparison.school.name} 在${comparisonAdvantages.slice(0,2).join('、')}上有反向優勢，不應被解讀為全維度落後。` : '目前沒有識別到足以反轉排序的相鄰證據。'}`, `It leads ${comparison.school.name} on ${currentAdvantages.slice(0,2).join(' and ') || 'the confirmed priority combination'}. ${comparisonAdvantages.length ? `${comparison.school.name} still leads on ${comparisonAdvantages.slice(0,2).join(' and ')}, so this is not an across-the-board superiority claim.` : 'No adjacent evidence currently reverses that ordering.'}`)
    return localized(locale, `它位于 ${comparison.school.name} 之后，主要因为后者在${comparisonAdvantages.slice(0,2).join('、') || '当前优先级组合'}上更强；但本项目在${currentAdvantages.slice(0,2).join('、') || '另一类可执行证据'}上仍有独立保留价值。`, `它位於 ${comparison.school.name} 之後，主要因為後者在${comparisonAdvantages.slice(0,2).join('、') || '目前優先級組合'}上更強；但本項目在${currentAdvantages.slice(0,2).join('、') || '另一類可執行證據'}上仍有獨立保留價值。`, `It sits below ${comparison.school.name} mainly because the latter is stronger on ${comparisonAdvantages.slice(0,2).join(' and ') || 'the current priority combination'}, while this program retains distinct value on ${currentAdvantages.slice(0,2).join(' and ') || 'another execution-relevant dimension'}.`)
  }

  private recommendPrograms(profile: StudentProfile, locale: Locale, displayCurrency: Currency, convert: (amount: number, from: Currency, to: Currency) => number) {
    void displayCurrency
    const destinations = unique((profile.countries.value || []).filter(country => country !== 'unsure'))
    const excludedCountries = (profile.excludedCountries.value || []).filter(country => country !== 'none')
    const perDestination = destinations.length === 1 ? 8 : destinations.length === 2 ? 4 : destinations.length === 3 ? 3 : 2
    const recommendations: SchoolRecommendation[] = []
    const exclusions: ProgramExclusion[] = []
    const dataGaps: string[] = []
    const researchCandidates: ResearchCandidate[] = []

    destinations.forEach(destination => {
      const destinationPrograms = reviewedPrograms.filter(program => destinationMatches(programSchool(program), destination) && !destinationExcluded(programSchool(program), excludedCountries))
      if (!destinationPrograms.length) {
        dataGaps.push(localized(locale, `${destination} 的具体专业页尚待逐项核验；这表示当前数据覆盖不足，不表示学生没有合适院校。`, `${destination} 的具體專業頁尚待逐項核驗；這表示目前資料覆蓋不足，不表示學生沒有合適院校。`, `Exact program pages for ${destination} still require review. This is a data-coverage limit, not evidence that the student has no suitable universities.`))
        researchCandidates.push(...this.researchCandidates(profile,destination,locale,convert,perDestination))
        return
      }
      const eligible: SchoolRecommendation[] = []
      destinationPrograms.forEach(program => {
        const school = programSchool(program)
        const subjectFit = exactSubjectFit(profile, program)
        const requestLabel = (profile.proposedMajors.value || []).join(' / ') || requestedSubjectTerms(profile).join(' / ')
        if (program.degreeLevel !== 'undergraduate') {
          exclusions.push({ programId: program.id, schoolName: school.name, programName: program.officialName, reason: localized(locale, '仅为研究生项目，与当前本科申请层级不符。', '僅為研究生項目，與目前本科申請層級不符。', 'Graduate-only program; it does not match the undergraduate degree level.'), hardConstraint: true })
          return
        }
        if (!subjectFit.exactHits.length || (subjectFit.requestedFocus.length > 0 && !subjectFit.focusMatches.length)) {
          exclusions.push({ programId: program.id, schoolName: school.name, programName: program.officialName, reason: subjectFit.requestedFocus.length ? localized(locale, `项目虽属于传播/媒体大类，但未核验到与“${requestLabel}”直接对应的正式主修或项目重点。`, `項目雖屬於傳播／媒體大類，但未核驗到與「${requestLabel}」直接對應的正式主修或項目重點。`, `The program sits in the broader communication/media field, but no formal major or program focus directly matches ${requestLabel}.`) : localized(locale, `未核验到与“${requestLabel}”直接对应的项目结构。`, `未核驗到與「${requestLabel}」直接對應的項目結構。`, `No verified exact program structure matches ${requestLabel}.`), hardConstraint: true })
          return
        }
        if (program.verification === 'needs-review' || !program.programUrl) {
          exclusions.push({ programId: program.id, schoolName: school.name, programName: program.officialName, reason: localized(locale, '具体项目名称或官方链接尚未核验。', '具體項目名稱或官方連結尚未核驗。', 'The exact program name or official URL is not yet verified.'), hardConstraint: true })
          return
        }
        const recommendation = this.scoreProgram(profile, program, locale, convert)
        eligible.push(recommendation)
      })
      const ranked = eligible.sort((a, b) => b.score - a.score)
      const named=ranked.filter(item=>targetInstitutionMatch(profile,item.school))
      const selected = [...named,...this.selectPortfolio(ranked, perDestination, profile.riskLevel.value)].filter((item,index,all)=>all.findIndex(other=>other.programRecord?.id===item.programRecord?.id)===index).slice(0,Math.max(perDestination,named.length))
      selected.forEach((item,index) => {
        item.whyAboveAlternatives = this.explainRelativeOrder(item, index === 0 ? selected[1] : selected[index-1], locale, index === 0)
        if (!recommendations.some(existing => existing.programRecord?.id === item.programRecord?.id)) recommendations.push(item)
      })
      const catalogExpansions=this.researchCandidates(profile,destination,locale,convert,perDestination)
        .filter(candidate=>!selected.some(item=>item.school.id===candidate.school.id))
        .slice(0,Math.min(3,perDestination))
      catalogExpansions.forEach(candidate=>{if(!researchCandidates.some(existing=>existing.school.id===candidate.school.id&&existing.destination===candidate.destination))researchCandidates.push(candidate)})
      if (!ranked.length) {
        dataGaps.push(localized(locale, `${destination} 暂无能够完成项目级精确比较的记录；下面保留院校研究候选，并列明需要核验的具体专业。`, `${destination} 暫無能夠完成項目級精確比較的記錄；下面保留院校研究候選，並列明需要核驗的具體專業。`, `${destination} does not yet have enough program-level evidence for exact comparison. Institution research candidates are retained below with explicit next checks.`))
        this.researchCandidates(profile,destination,locale,convert,perDestination).forEach(candidate=>{if(!researchCandidates.some(existing=>existing.school.id===candidate.school.id&&existing.destination===candidate.destination))researchCandidates.push(candidate)})
      }
    })
    return { recommendations, researchCandidates, exclusions: exclusions.slice(0, 12), dataGaps }
  }

  private researchCandidates(profile: StudentProfile, destination: string, locale: Locale, convert: (amount: number, from: Currency, to: Currency) => number, count: number): ResearchCandidate[] {
    const exactIntent=proposedSubjectAnchors(profile)
    const requested=hasStrongSubjectAnchor(profile)?[]:unique(profile.majorInterests.value || [])
    const requestedTerms=requestedSubjectTerms(profile)
    const preferences=unique([...(profile.learningStyle.value || []),...(profile.schoolPreferences.value || []),...(profile.environment.value || [])])
    const budget=profile.budget.value
    const priorityLens=profile.priorityTradeoffs.value||'balanced'
    const pool=allSchools.filter(school=>destinationMatches(school,destination)&&school.source.url).map(school=>{
      const identities=programIdentitiesForSchool(school.id)
      const minimumFit=hasStrongSubjectAnchor(profile)?72:55
      const rankedPrograms=identities.map(program=>({program,fit:catalogProgramFit(profile,program,locale)})).filter(item=>item.fit.score>=minimumFit).sort((a,b)=>b.fit.score-a.fit.score||a.program.officialName.localeCompare(b.program.officialName))
      const exactPrograms=rankedPrograms
      const subjectHits=requested.filter(subject=>school.strengths.includes(subject))
      const featureHits=preferences.filter(preference=>(preferenceTags[preference]||[preference]).some(tag=>school.tags.includes(tag)))
      const exactCostEvidence=exactPrograms.map(({program})=>costEvidenceForProgramIdentity(school.id,program)).filter(cost=>cost&&(cost.status==='verified-fixed'||cost.status==='verified-range'||cost.status==='verified-indicative')&&cost.max&&cost.currency)
      const tuitionOnlyBudget=profile.budgetScope.value==='tuition-only'||budget?.includesLiving===false
      const lowestVerifiedTuition=budget&&exactCostEvidence.length?Math.min(...exactCostEvidence.map(cost=>convert(cost!.max!,cost!.currency!,budget.currency))):null
      const budgetSignal:ResearchCandidate['budgetSignal']=!budget||!tuitionOnlyBudget||lowestVerifiedTuition===null?'unknown':lowestVerifiedTuition<=budget.amount?'likely-within':'needs-flexibility'
      const coverage=programCatalogCoverageForSchool(school.id)
      const costCoverage=programCostCoverageForSchool(school.id)
      const coverageSignal=coverage?.status==='complete'?5:coverage?.status==='partial'?1:0
      const ranking=catalogRankingSignals(school.id,requestedTerms,locale)
      const programFit=exactPrograms[0]?.fit.score||0
      const costScore=budgetSignal==='likely-within'?88:budgetSignal==='needs-flexibility'?42:50
      const namedTarget=targetInstitutionMatch(profile,school)
      const score=(priorityLens==='brand'?programFit*.28+ranking.subjectScore*.12+ranking.brandScore*.48+costScore*.08+coverageSignal:priorityLens==='fit'?programFit*.58+ranking.subjectScore*.2+ranking.brandScore*.08+costScore*.08+coverageSignal:priorityLens==='cost'?programFit*.38+ranking.subjectScore*.12+ranking.brandScore*.08+costScore*.36+coverageSignal:programFit*.44+ranking.subjectScore*.17+ranking.brandScore*.2+costScore*.13+coverageSignal)+(namedTarget?60:0)
      return {school,subjectHits,featureHits,budgetSignal,exactPrograms,coverage,costCoverage,ranking,score,namedTarget}
    })
    const sortCandidates=(items:typeof pool)=>items.sort((a,b)=>b.score-a.score||a.school.name.localeCompare(b.school.name))
    const subjectAligned=sortCandidates(pool.filter(item=>item.exactPrograms.length>0||item.subjectHits.length>0))
    const destinationExploration=sortCandidates(pool.filter(item=>!subjectAligned.includes(item)))
    // Destination exploration may remain visible, but it carries no program
    // match and therefore cannot substitute for the explicit subject anchor.
    const candidates=[...subjectAligned,...destinationExploration].slice(0,Math.max(3,count))
    const subjectDirection=exactIntent.join(' / ')||(profile.majorInterests.value||[]).join(' / ')
    return candidates.map(({school,subjectHits,budgetSignal,exactPrograms,coverage,costCoverage,ranking,score,namedTarget})=>({
      school,destination,subjectDirection,
      rationale:(namedTarget?localized(locale,'这是学生或升学指导明确指定核对的院校，因此不会被普通排序静默忽略。','這是學生或升學指導明確指定核對的院校，因此不會被普通排序靜默忽略。','This institution was explicitly named by the student or counselor, so it cannot be silently dropped by ordinary ranking. '):'')+(exactPrograms.length?localized(locale,`${coverage?.status==='complete'?'完整官方本科目录':'已确认的精确项目页'}中找到 ${exactPrograms.slice(0,4).map(item=>item.program.officialName).join('、')}${exactPrograms.length>4?`等 ${exactPrograms.length} 项`:''}；${coverage?.status==='complete'?'目录已闭环':'整校目录尚未枚举完成'}，且这些项目在补齐推荐级字段前不会冒充最终匹配。`,`${coverage?.status==='complete'?'完整官方本科目錄':'已確認的精確項目頁'}中找到 ${exactPrograms.slice(0,4).map(item=>item.program.officialName).join('、')}${exactPrograms.length>4?`等 ${exactPrograms.length} 項`:''}；${coverage?.status==='complete'?'目錄已閉環':'整校目錄尚未枚舉完成'}，且這些項目在補齊推薦級欄位前不會冒充最終匹配。`,`${exactPrograms.length} exact candidate program${exactPrograms.length===1?'':'s'} were found in ${coverage?.status==='complete'?'the complete official catalog':'verified official program pages'}, including ${exactPrograms.slice(0,4).map(item=>item.program.officialName).join(', ')}. ${coverage?.status==='complete'?'The catalog is reconciled.':'Institution-wide catalog enumeration is still open.'} They remain research candidates until recommendation fields are complete.`):subjectHits.length?localized(locale,`${school.name} 的院校级资料覆盖 ${subjectHits.join('、')}，但当前项目目录未直接命中“${subjectDirection}”；保留为次级研究候选。`,`${school.name} 的院校級資料覆蓋 ${subjectHits.join('、')}，但目前項目目錄未直接命中「${subjectDirection}」；保留為次級研究候選。`,`${school.name} has institution-level coverage in ${subjectHits.join(', ')}, but its current program catalog does not directly match ${subjectDirection}; it remains a secondary research candidate.`):localized(locale,`${school.name} 先作为 ${destination} 的目的地探索候选；当前尚无证据确认它覆盖“${subjectDirection}”，因此不会获得专业匹配结论。`,`${school.name} 先作為 ${destination} 的目的地探索候選；目前尚無證據確認它覆蓋「${subjectDirection}」，因此不會獲得專業匹配結論。`,`${school.name} is retained only as a destination-exploration candidate in ${destination}. There is not yet evidence that it offers ${subjectDirection}, so no subject-fit conclusion is claimed.`)),
      nextCheck:exactPrograms.length?localized(locale,`优先把 ${exactPrograms.slice(0,3).map(item=>item.program.officialName).join('、')} 补齐课程结构、${curriculumLabel(profile.curriculum.value,locale)}要求、语言分项、学费与截止日期，再进入正式评分。`,`優先把 ${exactPrograms.slice(0,3).map(item=>item.program.officialName).join('、')} 補齊課程結構、${curriculumLabel(profile.curriculum.value,locale)}要求、語言分項、學費與截止日期，再進入正式評分。`,`First complete curriculum, ${curriculumLabel(profile.curriculum.value,locale)} requirements, English components, tuition and deadlines for ${exactPrograms.slice(0,3).map(item=>item.program.officialName).join(', ')} before formal scoring.`):localized(locale,`下一步核验官网中的具体本科专业名称、课程结构、${curriculumLabel(profile.curriculum.value,locale)}入学要求、语言分项、最新费用与申请截止日期。`,`下一步核驗官網中的具體本科專業名稱、課程結構、${curriculumLabel(profile.curriculum.value,locale)}入學要求、語言分項、最新費用與申請截止日期。`,`Next verify the exact undergraduate program, curriculum, ${curriculumLabel(profile.curriculum.value,locale)} entry requirements, English components, current fees and application deadline.`),
      budgetSignal,
      exactPrograms:exactPrograms.slice(0,8).map(({program,fit},index)=>({
        id:program.id,
        officialName:program.officialName,
        displayName:programDisplayName(program,locale),
        programUrl:program.programUrl,
        degreeType:program.degreeType,
        subjectAreas:program.subjectAreas,
        costEvidence:costEvidenceForProgramIdentity(school.id,program),
        fitScore:fit.score,
        fitReason:fit.reason,
        preliminaryAssessment:preliminaryAssessmentForCatalogProgram(profile,school,program,fit.score,ranking,locale,!exactPrograms.some(item=>item.fit.score>=72)&&index===0),
      })),
      catalogStatus:coverage?.status,
      catalogCheckedAt:coverage?.checkedAt,
      costCoverageStatus:costCoverage?.status,
      institutionRankingEvidence:ranking.overallText,
      subjectRankingEvidence:ranking.subjectText,
      selectionScore:Math.round(score),
    }))
  }

  private programFor(profile: StudentProfile, locale: Locale) {
    if (profile.proposedMajors.value?.length) return profile.proposedMajors.value.slice(0, 2).join(' / ')
    const major = profile.majorInterests.value || []
    const labels: Record<Locale, Record<string, string>> = {
      'zh-CN': { engineering: '工程', computing: '计算机科学 / 数据', business: '经济 / 商科', lifescience: '生命科学', social: '社会科学 / 公共政策', creative: '设计 / 创意实践', humanities: '人文学科' },
      'zh-TW': { engineering: '工程', computing: '電腦科學 / 數據', business: '經濟 / 商科', lifescience: '生命科學', social: '社會科學 / 公共政策', creative: '設計 / 創意實踐', humanities: '人文學科' },
      en: { engineering: 'Engineering', computing: 'Computer Science / Data', business: 'Economics / Business', lifescience: 'Life Sciences', social: 'Social Sciences / Policy', creative: 'Design / Creative Practice', humanities: 'Humanities' },
    }
    return major.slice(0, 2).map(item => labels[locale][item] || item).join(' / ') || localized(locale, '弹性跨学科路径', '彈性跨學科路徑', 'Flexible interdisciplinary pathway')
  }

  diagnose(profile: StudentProfile, locale: Locale) {
    const academic = academicAssessment(profile, locale)
    const position = academic.level >= 2.7 ? localized(locale, '可谨慎测试高选择性项目', '可謹慎測試高選擇性項目', 'Ready to test highly selective options cautiously') : academic.level >= 1.8 ? localized(locale, '对多类优质院校具备竞争基础', '對多類優質院校具備競爭基礎', 'Competitive base across many strong institutions') : academic.level >= .9 ? localized(locale, '竞争基础正在形成，需要精准控制梯队', '競爭基礎正在形成，需要精準控制梯隊', 'Competitive base is forming; tier control matters') : localized(locale, '关键学术证据仍不足，暂不宜过度攻击性定位', '關鍵學術證據仍不足，暫不宜過度攻擊性定位', 'Key academic evidence remains limited; avoid overly aggressive positioning')
    const strengths: string[] = []
    strengths.push(localized(locale, `已确认 ${profile.countries.value?.join('、')} 为真实候选池，选校将受此硬约束。`, `已確認 ${profile.countries.value?.join('、')} 為真實候選池，選校將受此硬約束。`, `${profile.countries.value?.join(', ')} are confirmed as the actual destination pool and are treated as hard portfolio constraints.`))
    if ((profile.subjects.value?.length || 0) >= 2) strengths.push(localized(locale, `学科证据集中在 ${profile.subjects.value?.join('、')}，可用于检查专业先修。`, `學科證據集中在 ${profile.subjects.value?.join('、')}，可用於檢查專業先修。`, `Subject evidence is concentrated in ${profile.subjects.value?.join(', ')}, enabling prerequisite checks.`))
    const activities = profile.activityEvidence.value || []
    if (activities.length) strengths.push(localized(locale, `已结构化记录 ${activities.length} 项核心经历，其中 ${activities.filter(item=>item.outputs.length || item.result).length} 项含结果或可展示产出，可按申请体系分别使用。`, `已結構化記錄 ${activities.length} 項核心經歷，其中 ${activities.filter(item=>item.outputs.length || item.result).length} 項含結果或可展示產出，可按申請體系分別使用。`, `${activities.length} anchor experiences are structured; ${activities.filter(item=>item.outputs.length || item.result).length} include a result or demonstrable output and can be deployed differently by application system.`))
    else if ((profile.activityDetails.value || '').length > 12 || ['sustained-output', 'short-output'].includes(profile.activityDetails.value || '')) strengths.push(localized(locale, '至少有一项经历看起来具备产出或持续性，但仍需补官方名称、角色与可验证结果。', '至少有一項經歷看起來具備產出或持續性，但仍需補官方名稱、角色與可驗證結果。', 'At least one experience appears sustained or output-bearing, but its official name, role and verifiable result are still needed.'))
    if ((profile.skillComfort.value || []).length >= 2) strengths.push(localized(locale, `愿意长期训练 ${profile.skillComfort.value?.join('、')}，这与专业可持续性有关。`, `願意長期訓練 ${profile.skillComfort.value?.join('、')}，這與專業可持續性有關。`, `Willingness to train ${profile.skillComfort.value?.join(', ')} supports subject sustainability.`))
    const risks: string[] = []
    if (academic.confidence < .7) risks.push(localized(locale, `学术位置来自低置信度证据（${evidenceText(profile, 'academicScore', academic.detail)}），院校梯队为临时判断。`, `學術位置來自低置信度證據（${evidenceText(profile, 'academicScore', academic.detail)}），院校梯隊為臨時判斷。`, `Academic positioning relies on lower-confidence evidence (${evidenceText(profile, 'academicScore', academic.detail)}), so school tiers are provisional.`))
    if (!profile.englishTest.value?.overall) risks.push(localized(locale, '语言尚无可验证分数；无法确认是否已达到项目门槛。', '語言尚無可驗證分數；無法確認是否已達到項目門檻。', 'There is no verifiable English score, so program threshold readiness cannot yet be confirmed.'))
    if (profile.scholarshipNeed.value === 'required') risks.push(localized(locale, '奖学金是成行硬约束；任何超预算选项都只能作条件性方案。', '獎學金是成行硬約束；任何超預算選項都只能作條件性方案。', 'Scholarship support is a hard condition; any over-budget option can only be conditional.'))
    if (profile.subjectPerformance.value && profile.subjectPerformance.value !== 'all-strong') risks.push(localized(locale, `专业先修状态为“${profile.subjectPerformance.value}”，优先级高于无目的地增加活动数量。`, `專業先修狀態為「${profile.subjectPerformance.value}」，優先級高於無目的地增加活動數量。`, `Prerequisite status is "${profile.subjectPerformance.value}"; addressing it outranks adding unfocused activities.`))
    const unknowns = reportReadiness(profile).weakEvidence.slice(0, 6).map(field => localized(locale, `${field} 仍为推断或低置信度信息`, `${field} 仍為推斷或低置信度資訊`, `${field} remains inferred or lower-confidence evidence`))
    const academicBaseline=[curriculumLabel(profile.curriculum.value,locale),academicScoreLabel(profile.academicScore.value,locale)].filter(Boolean).join(' ')
    const english=profile.englishTest.value
    const englishBaseline=english?`${english.name}${english.overall?` ${english.overall}`:''}`:''
    const subject=this.programFor(profile,locale)
    const destinations=(profile.countries.value||[]).filter(value=>value!=='unsure').map(value=>destinationLabel(value,locale)).join(locale==='en'?', ':'、')
    const lens=profile.priorityTradeoffs.value
    const selectionFocus=lens==='brand'
      ? localized(locale,'在专业门槛合格的前提下，提高学校品牌、综合声誉与跨地区认可度的排序权重','在專業門檻合格的前提下，提高學校品牌、綜合聲譽與跨地區認可度的排序權重','increase the weight of institution brand, overall reputation and cross-market recognition once subject fit clears the bar')
      :lens==='cost'
        ?localized(locale,'先排除超出可执行成本的项目，再在预算内比较专业实力与培养方式','先排除超出可執行成本的項目，再在預算內比較專業實力與培養方式','remove financially unworkable options first, then compare subject strength and learning model within budget')
        :lens==='fit'
          ?localized(locale,'优先比较细分专业实力、课程结构与培养方式，综合排名只在专业适配接近时参与排序','優先比較細分專業實力、課程結構與培養方式，綜合排名只在專業適配接近時參與排序','prioritise specialisation strength, curriculum and learning model, using overall rank only when subject fit is close')
          :localized(locale,'让品牌型、专业实力型与可执行型项目分别承担组合角色','讓品牌型、專業實力型與可執行型項目分別承擔組合角色','assign distinct roles to brand-led, subject-led and execution-led options')
    const longTermFocus=profile.postStudyGoal.value==='work'
      ?localized(locale,'行业连接、实习机会与毕业后的就业衔接','產業連結、實習機會與畢業後的就業銜接','industry links, internships and transition into employment')
      :profile.postStudyGoal.value==='research'
        ?localized(locale,'学术训练、研究方法与读研衔接','學術訓練、研究方法與讀研銜接','academic training, research methods and graduate-study preparation')
        :profile.postStudyGoal.value==='residency'
          ?localized(locale,'学制、毕业后工作路径及需按申请季核验的政策条件','學制、畢業後工作路徑及需按申請季核驗的政策條件','degree structure, post-study work routes and policy conditions that require application-cycle verification')
          :localized(locale,'专业辨识度、学校品牌与跨地区就业适用性','專業辨識度、學校品牌與跨地區就業適用性','subject recognition, institution brand and portability across employment markets')
    const baseline=[academicBaseline,englishBaseline].filter(Boolean).join('、')
    const summary=localized(
      locale,
      `以${baseline||'当前学术与语言表现'}和“${subject}”方向为基线，你目前${position}。针对${destinations||'已选目的地'}，选校应${selectionFocus}；结合“${postStudyGoalLabel(profile.postStudyGoal.value,locale)}”目标，还需要重点核验${longTermFocus}。`,
      `以${baseline||'目前學術與語言表現'}和「${subject}」方向為基準，你目前${position}。針對${destinations||'已選目的地'}，選校應${selectionFocus}；結合「${postStudyGoalLabel(profile.postStudyGoal.value,locale)}」目標，還需要重點核驗${longTermFocus}。`,
      `With ${baseline||'the current academic and English baseline'} and ${subject} as the working direction, you are ${position.toLowerCase()}. For ${destinations||'the selected destinations'}, the shortlist should ${selectionFocus}; given the goal of ${postStudyGoalLabel(profile.postStudyGoal.value,locale).toLowerCase()}, it should also test ${longTermFocus}.`,
    )
    return { position, summary, strengths, risks, unknowns }
  }

  private decisionSummary(profile: StudentProfile, recommendations: SchoolRecommendation[], locale: Locale) {
    const lens = profile.priorityTradeoffs.value || 'balanced'
    const priorityLens = lens === 'brand' ? localized(locale,'学校综合品牌优先；专业必须合格，但品牌差距会显著影响顺序。','學校綜合品牌優先；專業必須合格，但品牌差距會顯著影響順序。','Institution brand leads; subject fit must still clear the bar, but brand differences materially affect order.') : lens === 'fit' ? localized(locale,'细分专业、学科实力与培养方式优先；综合排名不会压过显著更强的专业证据。','細分專業、學科實力與培養方式優先；綜合排名不會壓過顯著更強的專業證據。','Specialisation, subject strength and learning model lead; overall rank does not override materially stronger subject evidence.') : lens === 'cost' ? localized(locale,'成本安全优先；在预算内先比较细分专业与学术可达性。','成本安全優先；在預算內先比較細分專業與學術可達性。','Cost security leads; within feasible options, specialisation and academic reach decide the order.') : localized(locale,'组合分工：保留品牌型、专业实力型与可执行型项目，不把它们压成同一种“最好”。','組合分工：保留品牌型、專業實力型與可執行型項目，不把它們壓成同一種「最好」。','Portfolio roles: retain brand-led, subject-led and execution-led options rather than forcing one definition of best.')
    const top = recommendations[0]
    const second = recommendations[1]
    const subject=proposedSubjectAnchors(profile).join(' / ')||requestedSubjectTerms(profile).join(' / ')
    const headline = top ? localized(locale, `围绕“${subject}”的当前首选判断：${top.school.name} · ${top.program}。它不是因为学校名字反复出现，而是因为“${top.specializationFit.matched[0] || '具体项目'}”在你选择的取舍下更有决定性。`, `圍繞「${subject}」的目前首選判斷：${top.school.name} · ${top.program}。它不是因為學校名字反覆出現，而是因為「${top.specializationFit.matched[0] || '具體項目'}」在你選擇的取捨下更有決定性。`, `Current lead for ${subject}: ${top.school.name} · ${top.program}. It leads not because the institution is repeatedly reused, but because ${top.specializationFit.matched[0] || 'the exact program'} is more decisive under your stated trade-off.`) : localized(locale,`当前先围绕“${subject}”进入“候选研究”阶段：具体专业证据尚不足以负责任地排出最终顺序，不会用宽泛相邻专业代替。`,`目前先圍繞「${subject}」進入「候選研究」階段：具體專業證據尚不足以負責任地排出最終順序，不會用寬泛相鄰專業代替。`,`The plan is in candidate-research mode for ${subject}: exact-program evidence is not yet sufficient for a responsible final order, and broad adjacent subjects will not be substituted.`)
    const portfolioLogic = top && second ? localized(locale, `${top.school.name} 排在 ${second.school.name} 前的原因：${top.whyAboveAlternatives}`, `${top.school.name} 排在 ${second.school.name} 前的原因：${top.whyAboveAlternatives}`, `Why ${top.school.name} ranks above ${second.school.name}: ${top.whyAboveAlternatives}`) : priorityLens
    return { headline, priorityLens, portfolioLogic, decisiveEvidence: top ? [top.specializationFit.explanation, top.subjectStrengthEvidence, top.brandEvidence, top.activityLeverage] : [] }
  }

  private activityStrategy(profile: StudentProfile, locale: Locale) {
    const activities = profile.activityEvidence.value || []
    const activityNames = activities.length ? activities.map(item=>item.officialName).join(locale==='en'?', ':'、') : localized(locale,'尚无结构化活动证据','尚無結構化活動證據','no structured activity evidence yet')
    const systemFor = (destination: string) => destination === 'United States' ? 'holistic' as const : destination === 'United Kingdom' ? 'subject-focused' as const : ['Australia','Hong Kong','Singapore'].includes(destination) ? 'academic-led' as const : destination === 'Japan' ? 'route-specific' as const : destination === 'Canada' ? 'mixed' as const : destination === 'Europe' ? 'program-specific' as const : 'mixed' as const
    return (profile.countries.value || []).filter(value=>value!=='unsure').map(destination => {
      const system = systemFor(destination)
      if (system === 'holistic') return { destination, system, admissionRole: localized(locale,'持续投入、影响力、责任和个人叙事可成为整体审查的重要组成，但不能替代成绩与课程强度。','持續投入、影響力、責任和個人敘事可成為整體審查的重要組成，但不能替代成績與課程強度。','Sustained engagement, impact, responsibility and narrative can materially support holistic review, but do not replace grades and rigor.'), scholarshipRole: localized(locale,'有外部评审、选择性或可验证影响的成果更可能支持竞争性奖学金材料；具体标准必须逐校核对。','有外部評審、選擇性或可驗證影響的成果更可能支持競爭性獎學金材料；具體標準必須逐校核對。','Externally assessed, selective or demonstrably impactful outcomes are more useful for competitive scholarships; criteria remain institution-specific.'), portfolioRole: localized(locale,'创作、研究或媒体产出可进入补充材料，但只在学校允许且能增加新信息时提交。','創作、研究或媒體產出可進入補充材料，但只在學校允許且能增加新資訊時提交。','Creative, research or media outputs may support supplements only where accepted and genuinely additive.'), recommendedUse: [activityNames, localized(locale,'按“动机—行动—影响—反思”组织，不只列获奖名称。','按「動機—行動—影響—反思」組織，不只列獲獎名稱。','Frame motivation, action, impact and reflection—not only award names.')], evidenceLimits: localized(locale,'除非院校官网明确说明，否则不声称某校偏爱某一竞赛或夏校。','除非院校官網明確說明，否則不聲稱某校偏愛某一競賽或夏校。','No university-specific preference for a competition or summer school is claimed without official evidence.') }
      if (system === 'subject-focused') return { destination, system, admissionRole: localized(locale,'与目标学科直接相关的阅读、研究、竞赛、课程或作品可证明学术动机与能力；泛化志愿活动通常作用较弱。','與目標學科直接相關的閱讀、研究、競賽、課程或作品可證明學術動機與能力；泛化志願活動通常作用較弱。','Subject-relevant reading, research, competitions, courses or work can evidence academic motivation and readiness; generic activities usually carry less weight.'), scholarshipRole: localized(locale,'奖学金可能看学术卓越、国际生资格或专项条件，不能从普通录取逻辑直接推断。','獎學金可能看學術卓越、國際生資格或專項條件，不能從普通錄取邏輯直接推斷。','Scholarships may use academic excellence, international eligibility or scheme-specific criteria and cannot be inferred from standard admission logic.'), portfolioRole: localized(locale,'仅当课程明确要求或允许作品集/书面作品时使用；否则转化为个人陈述或面试中的学科证据。','僅當課程明確要求或允許作品集／書面作品時使用；否則轉化為個人陳述或面試中的學科證據。','Use a portfolio only where the course requires or accepts it; otherwise translate outputs into subject evidence for the statement or interview.'), recommendedUse: [activityNames, localized(locale,'突出方法、学科问题、阅读/研究延展和你自己的判断。','突出方法、學科問題、閱讀／研究延展和你自己的判斷。','Emphasise method, subject questions, further reading/research and your own judgment.')], evidenceLimits: localized(locale,'竞赛名称本身不自动等于学术潜力；相关性、难度与反思更重要。','競賽名稱本身不自動等於學術潛力；相關性、難度與反思更重要。','A competition name alone does not equal academic potential; relevance, challenge and reflection matter more.') }
      const academicLed = system === 'academic-led'
      return { destination, system, admissionRole: academicLed ? localized(locale,'常规本科录取通常以学历成绩、先修课和语言为主；活动更多用于作品集、面试、奖学金或选择性项目，而不是普遍替代分数。','常規本科錄取通常以學歷成績、先修課和語言為主；活動更多用於作品集、面試、獎學金或選擇性項目，而不是普遍替代分數。','Standard undergraduate admission is usually led by qualification results, prerequisites and English; activities more often support portfolios, interviews, scholarships or selective programs than replace scores.') : localized(locale,'学术门槛仍是基础，活动在补充申请、奖学金、Co-op/职业叙事或竞争性项目中可能增加区分度。','學術門檻仍是基礎，活動在補充申請、獎學金、Co-op／職業敘事或競爭性項目中可能增加區分度。','Academic thresholds remain foundational; activities can add differentiation in supplements, scholarships, co-op/career narratives or competitive programs.'), scholarshipRole: localized(locale,'只把有可验证结果、领导责任或专业相关产出的经历用于奖学金；仍需按具体项目规则核验。','只把有可驗證結果、領導責任或專業相關產出的經歷用於獎學金；仍需按具體項目規則核驗。','Use experiences with verifiable outcomes, responsibility or subject-relevant output for scholarships, subject to scheme-specific rules.'), portfolioRole: localized(locale,'传媒、设计、影视或交互方向可将作品转化为申请/面试证据，但当前推荐项目若未要求作品集，不应凭空增加材料。','傳媒、設計、影視或互動方向可將作品轉化為申請／面試證據，但目前推薦項目若未要求作品集，不應憑空增加材料。','Media, design, screen or interactive outputs can support applications or interviews, but should not be submitted where a program does not request them.'), recommendedUse: [activityNames, localized(locale,'先保证成绩和先修，再把最相关的一项经历写成专业选择证据。','先保證成績和先修，再把最相關的一項經歷寫成專業選擇證據。','Protect grades and prerequisites first, then turn the most relevant activity into evidence for the subject choice.')], evidenceLimits: localized(locale,'当前判断是申请体系层级作用，不是对某所大学“认可某竞赛”的无来源断言。','目前判斷是申請體系層級作用，不是對某所大學「認可某競賽」的無來源斷言。','This is an application-system assessment, not an unsupported claim that a university recognises a particular competition.') }
    })
  }

  private countryStrategy(profile: StudentProfile, recs: SchoolRecommendation[], researchCandidates: ResearchCandidate[], locale: Locale): CountryStrategy[] {
    const roles: Record<string, [string, string, string]> = {
      Australia: [localized(locale, '主申执行线', '主申執行線', 'Primary execution line'), localized(locale, '澳洲是你明确保留的目的地；项目结构、产业城市和入学路径可与实践/就业偏好联动。', '澳洲是你明確保留的目的地；項目結構、產業城市和入學路徑可與實踐/就業偏好聯動。', 'Australia is explicitly retained; program structure, industry cities and entry routes can connect with applied or employment preferences.'), localized(locale, '总成本、具体专业认证和毕业后政策必须按入学年度重新核验。', '總成本、具體專業認證和畢業後政策必須按入學年度重新核驗。', 'Total cost, accreditation and post-study policy must be rechecked for the intake year.')],
      Japan: [localized(locale, '专业强校与路径分流线', '專業強校與路徑分流線', 'Subject-strength and route-specific line'), localized(locale, '日本同时保留顶尖综合大学与学科强校；排序会区分学校品牌、专业实力以及英语或日语授课路径。', '日本同時保留頂尖綜合大學與學科強校；排序會區分學校品牌、專業實力以及英語或日語授課路徑。', 'Japan retains both comprehensive leaders and subject-specialist institutions; ranking separates institution brand, subject strength, and English- or Japanese-taught routes.'), localized(locale, '国际生选拔、EJU／共通测试／校内考、语言门槛、费用和截止日期必须按具体学部与招生路径核验。', '國際生選拔、EJU／共通測試／校內考、語言門檻、費用和截止日期必須按具體學部與招生路徑核驗。', 'International selection, EJU/Common Test/university examinations, language thresholds, fees and deadlines must be verified for the exact faculty and admissions route.')],
      'United Kingdom': [localized(locale, '专业聚焦线', '專業聚焦線', 'Subject-focused line'), localized(locale, '紧凑学制与早期专业化适合方向已较清晰且重视时间效率的学生。', '緊湊學制與早期專業化適合方向已較清晰且重視時間效率的學生。', 'Compact degrees and early specialization fit students with clearer subject direction and a preference for time efficiency.'), localized(locale, '专业转向弹性较小，课程先修错配的代价更高。', '專業轉向彈性較小，課程先修錯配的代價更高。', 'Less flexibility to change subject makes prerequisite mismatch more costly.')],
      Canada: [localized(locale, '就业与探索平衡线', '就業與探索平衡線', 'Employment and exploration balance'), localized(locale, 'Co-op、实习与相对宽的课程选择可以平衡职业验证和学术质量。', 'Co-op、實習與相對寬的課程選擇可以平衡職業驗證和學術質量。', 'Co-op, internships and broader course choice can balance career validation with academic quality.'), localized(locale, '费用和毕业后路径因省份、学校与政策时点而异。', '費用和畢業後路徑因省份、學校與政策時點而異。', 'Costs and post-study pathways vary by province, institution and policy date.')],
      Europe: [localized(locale, '成本与英文项目分散线', '成本與英文項目分散線', 'Cost and English-taught diversification'), localized(locale, '欧洲大陆的英文本科、应用型或高强度理工项目可承担成本和培养模式分散。', '歐洲大陸的英文本科、應用型或高強度理工項目可承擔成本和培養模式分散。', 'English-taught, applied and intensive STEM programs can diversify cost and teaching model.'), localized(locale, '语言、容量限制、住房和各国政策差异必须项目级核验。', '語言、容量限制、住房和各國政策差異必須項目級核驗。', 'Language, capacity limits, housing and national policy differences require program-level checks.')],
    }
    const generic: [string, string, string] = [localized(locale, '用户确认目的地', '使用者確認目的地', 'User-confirmed destination'), localized(locale, '该地区由你明确选入，因此报告只在其中挑选有来源的记录。', '該地區由你明確選入，因此報告只在其中挑選有來源的記錄。', 'You explicitly selected this destination, so the report only draws from sourced records within it.'), localized(locale, '学校级种子数据不能替代项目级要求与政策核验。', '學校級種子資料不能替代項目級要求與政策核驗。', 'School-level seed data cannot replace program requirements and policy verification.')]
    return (profile.countries.value || []).filter(value => value !== 'unsure').map(destination => {
      const role = roles[destination] || generic
      const {verifiedProgramTotal:exactCount,comparisonCount}=verifiedProgramsForDestination(recs,researchCandidates,destination)
      const evidence = [evidenceText(profile, 'countries', destination), evidenceText(profile, 'countryReasons', (profile.countryReasons.value || []).join(', ')), localized(locale, `当前已核验 ${exactCount} 个精确本科项目身份，其中 ${comparisonCount} 个已具备进入完整比较层的证据；其余继续补费用与申请字段，不再显示为“没有项目”。`, `目前已核驗 ${exactCount} 個精確本科項目身分，其中 ${comparisonCount} 個已具備進入完整比較層的證據；其餘繼續補費用與申請欄位，不再顯示為「沒有項目」。`, `${exactCount} exact undergraduate program identities are verified; ${comparisonCount} currently have enough evidence for full comparison. The remainder stay in fee and requirement completion rather than appearing as “no programs”.`)]
      const dentistryRoute=dentistryIntent(profile)
        ? destination==='United States'
          ? localized(locale,'美国本科通常不直接授予牙医执业学位：本报告只可把本科项目标为 pre-dental 准备路径，之后仍需完成先修、DAT，并申请 DDS/DMD；普通生物或生物医学专业不等于“牙医项目”。','美國本科通常不直接授予牙醫執業學位：本報告只可把本科項目標為 pre-dental 準備路徑，之後仍需完成先修、DAT，並申請 DDS/DMD；普通生物或生物醫學專業不等於「牙醫項目」。','US undergraduate study normally does not confer the professional dental qualification. An undergraduate option may only be labelled a pre-dental preparation route before prerequisites, the DAT and DDS/DMD admission; a biology or biomedical major is not a dentistry program.')
          : localized(locale,'该目的地只保留官网明确命名的 Dentistry、Dental Surgery、BDS 或等效直接专业路径；若未核验到，不用生命科学替代，而是明确列为项目数据缺口。','該目的地只保留官網明確命名的 Dentistry、Dental Surgery、BDS 或等效直接專業路徑；若未核驗到，不用生命科學替代，而是明確列為項目資料缺口。','Only officially named Dentistry, Dental Surgery, BDS or equivalent direct professional routes are retained here. If none is verified, the report records an explicit program-data gap instead of substituting life science.')
        :''
      return {
        country: destination,
        role: role[0],
        rationale: dentistryRoute?`${role[1]} ${dentistryRoute}`:role[1],
        risks: exactCount ? role[2] : localized(locale, '该地区仍保留在策略中；当前需要继续核验具体专业页，不能把项目数据不足解读为学生没有合适学校。', '該地區仍保留在策略中；目前需要繼續核驗具體專業頁，不能把項目資料不足解讀為學生沒有合適學校。', 'This destination remains in the strategy. Exact program pages still need review; incomplete program data must not be interpreted as a lack of suitable universities.'),
        evidence,
        verifiedProgramCount: exactCount,
        fullyComparedProgramCount: comparisonCount,
      }
    })
  }

  private courseSelectionAdvice(profile:StudentProfile,recommendations:SchoolRecommendation[],researchCandidates:ResearchCandidate[],locale:Locale):CourseSelectionAdvice|undefined{
    const nextCurriculum=profile.nextCurriculum.value||profile.curriculum.value
    if(!['Grade 9','Grade 10'].includes(profile.grade.value||'')||!['IB','A-Level'].includes(nextCurriculum||''))return undefined
    const options=profile.nextYearCourseOptions.value||[]
    const interests=new Set(profile.majorInterests.value||[])
    const recommended:string[]=[]
    const avoid:string[]=[]
    const rationale:string[]=[]
    const decisionReasons=new Map<string,string>()
    const subjectResults=Array.isArray(profile.subjectResults.value)?profile.subjectResults.value:[]
    const resultFor=(subject:string)=>subjectResults.find(item=>item.subject===subject)
    const resultSignal=(result:ReturnType<typeof resultFor>)=>result?`${result.subject}${result.level?` ${result.level}`:''} ${result.result} (${result.status})`:''
    const course=(ib:string,alevel:string,legacy:string)=>options.includes(nextCurriculum==='IB'?ib:alevel)?(nextCurriculum==='IB'?ib:alevel):legacy
    const add=(course:string,reason:string)=>{if(options.includes(course)&&!recommended.includes(course)){recommended.push(course);rationale.push(reason)}}
    if(interests.has('engineering')||interests.has('computing')){
      add(nextCurriculum==='IB'?'math-aa-hl':'alevel-math',localized(locale,'工程与计算机方向通常需要最强可持续的数学准备；具体学校是否要求 HL、进阶数学或物理仍按项目核验。','工程與電腦方向通常需要最強可持續的數學準備；具體學校是否要求 HL、進階數學或物理仍按項目核驗。','Engineering and computing usually require the strongest sustainable mathematics preparation; exact HL, Further Mathematics and Physics requirements remain program-specific.'))
      add(course('ib-physics-hl','alevel-physics','physics'),localized(locale,'物理能保留更广的工程入口，并提供建模与实验基础。','物理能保留更廣的工程入口，並提供建模與實驗基礎。','Physics preserves broader engineering options and supports modelling and experimental preparation.'))
      add(course('ib-computer-science-hl','alevel-computer-science','computer-science'),localized(locale,'计算机课程可验证兴趣，但通常不能替代大学对数学的先修要求。','電腦課程可驗證興趣，但通常不能替代大學對數學的先修要求。','Computer Science can evidence interest but usually does not replace university mathematics prerequisites.'))
    }
    if(interests.has('lifescience')){add(course('ib-chemistry-hl','alevel-chemistry','chemistry'),localized(locale,'化学是许多生命科学、医学相关或生物化学路径的关键保留项。','化學是許多生命科學、醫學相關或生物化學路徑的關鍵保留項。','Chemistry preserves many life-science, medicine-related and biochemistry routes.'));add(course('ib-biology-hl','alevel-biology','biology'),localized(locale,'生物提供学科连续性，但医学与生命科学的具体组合要求必须逐校核对。','生物提供學科連續性，但醫學與生命科學的具體組合要求必須逐校核對。','Biology supports subject continuity, while exact medicine and life-science combinations must be checked per institution.'))}
    if(interests.has('business')){add(nextCurriculum==='IB'?'math-aa-hl':'alevel-math',localized(locale,'经济、金融、商业分析等定量方向通常更看重数学，而不是是否选了商业管理。','經濟、金融、商業分析等定量方向通常更看重數學，而不是是否選了商業管理。','Quantitative economics, finance and business analytics usually value mathematics more than taking Business Management itself.'));add(course('ib-economics-hl','alevel-economics','economics'),localized(locale,'经济学可以测试定量与社会分析兴趣，但不能替代数学先修。','經濟學可以測試定量與社會分析興趣，但不能替代數學先修。','Economics can test quantitative and social-analysis interest but does not replace mathematics prerequisites.'))}
    if(interests.has('humanities')||interests.has('social')||interests.has('creative')){add(course('ib-language-a-hl','alevel-literature','literature'),localized(locale,'高强度阅读与写作能支持人文、社会科学、传播与部分艺术理论方向。','高強度閱讀與寫作能支持人文、社會科學、傳播與部分藝術理論方向。','Sustained reading and writing supports humanities, social sciences, communication and some art-theory routes.'));if(interests.has('creative'))add(course('ib-visual-arts-hl','alevel-art-design','visual-arts'),localized(locale,'如果目标项目需要作品集，视觉艺术可提供持续创作与反馈环境；仍需按具体专业核对作品集格式。','如果目標項目需要作品集，視覺藝術可提供持續創作與回饋環境；仍需按具體專業核對作品集格式。','Where target programs require a portfolio, Visual Arts can provide sustained making and critique; exact portfolio formats remain program-specific.'))}
    if(profile.courseWorkloadPreference.value==='grade-security')for(const course of options)if(!recommended.includes(course)&&['alevel-further-math','math-aa-hl'].includes(course))avoid.push(course)
    for(const selected of recommended){
      const subject=selected.includes('math')?'Mathematics':selected.includes('physics')?'Physics':selected.includes('chemistry')?'Chemistry':selected.includes('biology')?'Biology':selected.includes('computer-science')?'Computer Science':selected.includes('economics')?'Economics':selected.includes('literature')||selected.includes('language-a')?'English':selected.includes('visual-arts')||selected.includes('art-design')?'Visual Arts':''
      const evidence=subject?resultFor(subject):undefined
      if(evidence)decisionReasons.set(selected,localized(locale,`这门课保留了当前专业入口，且已纳入逐科成绩证据：${resultSignal(evidence)}。最终层级仍需同时核对学校分班门槛和目标项目先修。`,`這門課保留了目前專業入口，且已納入逐科成績證據：${resultSignal(evidence)}。最終層級仍需同時核對學校分班門檻和目標項目先修。`,`This course protects the current subject route and now uses subject-level attainment evidence: ${resultSignal(evidence)}. The final level still requires both the school placement rule and exact-program prerequisite check.`))
    }
    const teacherAssessment=(profile.teacherAssessment.value||'').trim()
    if(teacherAssessment){
      const caution=/overload|inconsistent|uneven|stress|organisation|organization|deadline|波动|吃力|压力|拖延|不稳定|負荷|壓力|不穩定/i.test(teacherAssessment)
      rationale.push(caution
        ? localized(locale,'教师反馈提示当前负荷或稳定性需要关注，因此建议先保留目标专业的关键先修课，再用真实成绩决定是否增加高强度课程。','教師回饋提示目前負荷或穩定性需要關注，因此建議先保留目標專業的關鍵先修課，再用真實成績決定是否增加高強度課程。','Teacher feedback flags workload or consistency risk. Keep the prerequisites that protect the intended major first, then use actual attainment before adding further rigor.')
        : localized(locale,'教师评估支持当前学习基础，但仍需用最近成绩、作业质量和学校分班规则验证课程强度是否可持续。','教師評估支持目前學習基礎，但仍需用最近成績、作業品質和學校分班規則驗證課程強度是否可持續。','Teacher assessment supports the current academic foundation, but recent attainment, work quality and school placement rules must still validate sustainable rigor.'))
    }else rationale.push(localized(locale,'尚缺教师对分科潜力与负荷承受度的评估；在最终选课前应由任课老师或升学指导复核。','尚缺教師對分科潛力與負荷承受度的評估；在最終選課前應由任課老師或升學指導複核。','A teacher view on subject potential and workload tolerance is still missing; a subject teacher or counselor should review the final combination.'))
    const counselorAssessment=(profile.counselorAssessment.value||'').trim()
    if(counselorAssessment&&!/^none(?:-yet)?$/i.test(counselorAssessment)){
      const caution=/overload|inconsistent|risk|concern|weak|波动|不稳定|吃力|风险|負荷|風險|不穩定/i.test(counselorAssessment)
      rationale.push(caution
        ? localized(locale,'升学指导评估提示课程负荷、稳定性或申请定位风险；选课先满足目标专业硬先修，再控制总难度并设置学期复核点。','升學指導評估提示課程負荷、穩定性或申請定位風險；選課先滿足目標專業硬先修，再控制總難度並設置學期覆核點。','Counselor assessment flags workload, consistency or positioning risk. Meet hard prerequisites first, control total rigor and set a term review point.')
        : localized(locale,'升学指导评估已作为学校背景与申请定位的校准证据；最终组合仍需由任课老师确认分科可持续性。','升學指導評估已作為學校背景與申請定位的校準證據；最終組合仍需由任課老師確認分科可持續性。','Counselor assessment calibrates school context and application positioning; subject teachers must still confirm sustainable attainment.'))
    }
    const courseEvidence=(profile.nextYearCourseEvidence.value||'').trim()
    if(courseEvidence&&!/^unsure$/i.test(courseEvidence))rationale.push(localized(locale,`候选课程判断已纳入学生提供的近期成绩、教师意见或分班规则：“${courseEvidence}”。正式决定前仍应核对原始成绩与学校政策。`,`候選課程判斷已納入學生提供的近期成績、教師意見或分班規則：「${courseEvidence}」。正式決定前仍應核對原始成績與學校政策。`,`The recommendation incorporates the student's recent attainment, teacher view or placement rule: “${courseEvidence}”. Verify the underlying result and school policy before final selection.`))
    const prerequisiteTargets=[
      ...recommendations.map(item=>({school:item.school,programName:item.program,programUrl:item.programRecord?.programUrl})),
      ...researchCandidates.flatMap(candidate=>(candidate.exactPrograms||[]).slice(0,2).map(program=>({school:candidate.school,programName:program.officialName,programUrl:program.programUrl}))),
    ].filter((item,index,all)=>item.programUrl&&all.findIndex(other=>other.school.id===item.school.id&&other.programUrl===item.programUrl)===index).slice(0,8)
    const prerequisiteChecks=prerequisiteTargets.map(target=>{
      const identity=programIdentitiesForSchool(target.school.id).find(item=>item.programUrl===target.programUrl)
      if(!identity)return {schoolName:target.school.name,programName:target.programName,status:'missing-evidence' as const,detail:localized(locale,'尚未将该候选项目与精确官方项目身份对齐，暂不用通用先修结论代替。','尚未將該候選項目與精確官方項目身份對齊，暫不用通用先修結論代替。','The candidate is not yet aligned to an exact official program identity; no generic prerequisite is substituted.')}
      const evidence=requirementEvidenceForProgramIdentity(target.school.id,identity).find(item=>item.field==='subject-prerequisites')
      if(!evidence)return {schoolName:target.school.name,programName:target.programName,status:'missing-evidence' as const,detail:localized(locale,'项目级先修证据尚未完成，最终选课前必须由升学指导打开官网核对。','項目級先修證據尚未完成，最終選課前必須由升學指導打開官網核對。','Program-level prerequisite evidence is incomplete; a counselor must check the official page before final course selection.')}
      if(evidence.status==='official-not-published')return {schoolName:target.school.name,programName:target.programName,status:'not-published' as const,detail:evidence.detail,sourceUrl:evidence.sourceUrl,checkedAt:evidence.checkedAt}
      return {schoolName:target.school.name,programName:target.programName,status:'verified' as const,detail:evidence.detail,sourceUrl:evidence.sourceUrl,checkedAt:evidence.checkedAt}
    })
    rationale.forEach(reason=>{const course=options.find(option=>reason.toLowerCase().includes(option.replace(/-/g,' ').split(' ')[0]))||recommended.find(option=>!decisionReasons.has(option));if(course)decisionReasons.set(course,reason)})
    const evidenceUsed=[...subjectResults.map(resultSignal),profile.nextYearCourseEvidence.value,profile.teacherAssessment.value,profile.counselorAssessment.value,profile.subjectPerformance.value,profile.courseWorkloadPreference.value].filter((value):value is string=>Boolean(value&&!['unsure','unknown','none'].includes(value)))
    const courseDecisions=options.map(course=>({
      course,
      verdict:avoid.includes(course)?'avoid-overload' as const:recommended.includes(course)?(['math-aa-hl','alevel-math','physics','chemistry'].includes(course)?'protects-options' as const:'recommended' as const):'conditional' as const,
      reason:decisionReasons.get(course)||(
        avoid.includes(course)
          ? localized(locale,'当前老师反馈、成绩稳定性或负荷偏好不足以支持把这门高强度课程作为默认选择；先守住目标专业必需课。','目前老師回饋、成績穩定性或負荷偏好不足以支持把這門高強度課程作為預設選擇；先守住目標專業必需課。','Current teacher evidence, attainment stability or workload preference does not support making this advanced course the default; protect essential prerequisites first.')
          : localized(locale,'这门课在学校真实选项中，但当前专业方向和项目级先修证据不足以把它列为必选；由成绩、兴趣验证与课程组合负荷决定。','這門課在學校真實選項中，但目前專業方向和項目級先修證據不足以把它列為必選；由成績、興趣驗證與課程組合負荷決定。','This is a real school option, but current subject direction and program-level prerequisite evidence do not make it essential; decide from attainment, subject validation and total workload.')),
      evidenceUsed,
    }))
    return {curriculum:nextCurriculum as 'IB'|'A-Level',recommended,avoid,rationale,questionsToResolve:[localized(locale,'确认学校实际开课、分班门槛与老师对可持续成绩的判断。','確認學校實際開課、分班門檻與老師對可持續成績的判斷。','Confirm actual school availability, placement rules and teacher judgment of sustainable attainment.'),localized(locale,'用目标专业的官方先修要求做最终校验，不能只凭通用经验。','用目標專業的官方先修要求做最終校驗，不能只憑通用經驗。','Run the final check against official prerequisites for the exact target programs, not general convention alone.') ],prerequisiteChecks,courseDecisions}
  }

  private developmentOpportunities(profile:StudentProfile,locale:Locale){
    if(!['Grade 9','Grade 10'].includes(profile.grade.value||''))return []
    const terms=requestedSubjectTerms(profile)
    const prefersProjects=profile.learningStyle.value?.some(value=>['project','startup'].includes(value))
    const protectsGrades=profile.courseWorkloadPreference.value==='grade-security'||profile.learningConstraints.value?.includes('constant-competition')
    const capacity=profile.activityCapacity.value
    const access=new Set(profile.activityAccess.value||[])
    const accessFit=(item:typeof verifiedDevelopmentOpportunities[number])=>{
      if(access.has('limited')||access.has('online-only'))return item.costSignal==='free-or-local'||item.id==='local-research-mentorship'||item.id==='sdg-local-project'
      if(item.category==='community-project')return access.has('local-partner')||access.has('school-mentor')||access.has('university-mentor')
      if(['first-robotics','conrad-challenge','technovation-girls','diamond-challenge'].includes(item.id))return access.has('team-access')||access.has('school-mentor')
      return true
    }
    const commitmentFit=(item:typeof verifiedDevelopmentOpportunities[number])=>capacity==='light'?item.commitment!=='multi-month':capacity==='seasonal'?item.category==='summer-program'||item.commitment==='short':true
    const ranked=verifiedDevelopmentOpportunities.map(item=>{const fitReasons:string[]=[];const score=
      terms.reduce((score,term)=>score+(item.fit.toLowerCase().includes(term)?3:0),0)
      +(item.category==='community-project'&&profile.highlights.value?.includes('leadership')?2:0)
      +(prefersProjects&&item.commitment==='multi-month'?2:0)
      +(protectsGrades&&item.commitment==='short'?2:0)
      +(item.gradeFit?.includes(profile.grade.value as 'Grade 9'|'Grade 10')?1:0)
      +(profile.scholarshipNeed.value==='required'&&item.costSignal==='free-or-local'?2:0)
      -(profile.scholarshipNeed.value==='required'&&item.costSignal==='high'?3:0)
      +(accessFit(item)?2:-4)+(commitmentFit(item)?1:-3)
      if(terms.some(term=>item.fit.toLowerCase().includes(term)))fitReasons.push(localized(locale,'与当前专业探索方向直接相关。','與目前專業探索方向直接相關。','Directly relevant to the current subject exploration.'))
      if(accessFit(item))fitReasons.push(localized(locale,'与已确认的导师、团队或本地资源条件相容。','與已確認的導師、團隊或本地資源條件相容。','Compatible with the confirmed mentor, team or local access.'))
      if(commitmentFit(item))fitReasons.push(localized(locale,'预计投入强度与每周可持续时间相符。','預計投入強度與每週可持續時間相符。','Expected commitment fits the sustainable weekly capacity.'))
      if(item.costSignal==='free-or-local'&&profile.scholarshipNeed.value==='required')fitReasons.push(localized(locale,'在资金约束下优先采用低成本或本地实施路径。','在資金約束下優先採用低成本或本地實施路徑。','A lower-cost or locally governed route is preferred under the funding constraint.'))
      return {item,score,fitReasons}
    }).filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.item.name.localeCompare(b.item.name))
    const selected:typeof ranked=[]
    for(const row of ranked){
      if(selected.length>=5)break
      if(selected.filter(value=>value.item.category===row.item.category).length>=2)continue
      selected.push(row)
    }
    return selected.map(({item,score,fitReasons},index)=>({...item,fitScore:score,fitReasons,recommendedWindow:index===0?localized(locale,'未来 2 周确认资格与资源；随后按官方周期倒排。','未來 2 週確認資格與資源；隨後按官方週期倒排。','Confirm eligibility and access in the next two weeks, then plan backward from the official cycle.'):localized(locale,'完成第一主线的可行性检查后再启动，避免同时铺开。','完成第一主線的可行性檢查後再啟動，避免同時鋪開。','Start only after the first strand passes its feasibility check; avoid launching everything at once.'),firstDeliverable:item.category==='community-project'?localized(locale,'一页问题定义、合作方确认与可衡量目标。','一頁問題定義、合作方確認與可衡量目標。','A one-page problem definition, partner confirmation and measurable outcome.'):item.category==='summer-program'?localized(locale,'资格、费用/资助、申请材料与替代方案对照表。','資格、費用／資助、申請材料與替代方案對照表。','An eligibility, cost/aid, application-material and alternative comparison.'):localized(locale,'官方规则核对、个人角色说明与首个可审查产出。','官方規則核對、個人角色說明與首個可審查產出。','Official-rule check, individual-role statement and first reviewable output.'),admissionsUse:(profile.countries.value||[]).map(destination=>({system:(['United States','United Kingdom','Singapore','Japan'].includes(destination)?destination:'Australia / Hong Kong / Canada') as NonNullable<typeof item.admissionsUse>[number]['system'],role:destination==='United States'?localized(locale,'可进入整体审查，但必须呈现持续性、个人贡献、成果和反思。','可進入整體審查，但必須呈現持續性、個人貢獻、成果和反思。','Can enter holistic review when continuity, individual contribution, outcome and reflection are documented.'):destination==='United Kingdom'?localized(locale,'仅在与目标学科直接相关时用于证明学术探索和方法能力。','僅在與目標學科直接相關時用於證明學術探索和方法能力。','Use only when directly relevant to the target subject and evidencing academic exploration or method.'):destination==='Singapore'?localized(locale,'可能支持奖学金、面试或综合材料，不能替代学术门槛。','可能支持獎學金、面試或綜合材料，不能替代學術門檻。','May support scholarships, interviews or holistic materials; cannot replace academic thresholds.'):destination==='Japan'?localized(locale,'先确认具体招生路径是否使用活动、研究计划、作品或面试证据。','先確認具體招生路徑是否使用活動、研究計畫、作品或面試證據。','First confirm whether the exact admissions route uses activities, a research plan, work samples or interview evidence.'):localized(locale,'通常作为奖学金、面试、作品集或补充材料；以项目官方要求为准。','通常作為獎學金、面試、作品集或補充材料；以項目官方要求為準。','Usually supports scholarships, interviews, portfolios or supplementary review, subject to the exact program rules.')})),why:localized(locale,`${item.why} 本次排序同时考虑了你的年级、专业方向、学习方式、时间负荷、可获得资源与资金约束；不是“参加即加分”。`,`${item.why} 本次排序同時考慮了你的年級、專業方向、學習方式、時間負荷、可獲得資源與資金約束；不是「參加即加分」。`,`${item.why} This ordering also reflects grade, subject direction, learning style, workload, available support and funding constraints—not automatic admission credit.`)}))
  }

  private timeline(profile: StudentProfile, recommendations:SchoolRecommendation[], researchCandidates:ResearchCandidate[], locale: Locale): TimelineItem[] {
    const year = profile.entryYear.value || new Date().getFullYear() + 1
    const items: TimelineItem[] = []
    if(['Grade 9','Grade 10'].includes(profile.grade.value||'')){
      const courseAdvice=this.courseSelectionAdvice(profile,recommendations,researchCandidates,locale)
      items.push({month:localized(locale,'现在–下一次选课确认','現在–下一次選課確認','Now–next course confirmation'),priority:'high',title:localized(locale,'先锁定不会过早关闭专业入口的课程组合','先鎖定不會過早關閉專業入口的課程組合','Protect subject options before narrowing the major'),action:localized(locale,`围绕 ${this.programFor(profile,locale)}，结合学校真实开课、当前分科表现和老师评估确认下一学年课程；高难度课程只有在能稳定完成时才有价值。`,`圍繞 ${this.programFor(profile,locale)}，結合學校真實開課、目前分科表現和老師評估確認下一學年課程；高難度課程只有在能穩定完成時才有價值。`,`For ${this.programFor(profile,locale)}, confirm next-year courses against actual school offerings, subject performance and teacher assessment. Advanced courses help only when performance is sustainable.`),taskType:'academic-records',deliverables:[localized(locale,`候选组合：${courseAdvice?.recommended.map(value=>courseChoiceLabel(value,locale)).join(' · ')||'待确认'}`,`候選組合：${courseAdvice?.recommended.map(value=>courseChoiceLabel(value,locale)).join(' · ')||'待確認'}`,`Candidate combination: ${courseAdvice?.recommended.map(value=>courseChoiceLabel(value,locale)).join(' · ')||'to confirm'}`),localized(locale,'学校开课与分班规则截图/文件','學校開課與分班規則截圖／文件','School offering and placement-rule evidence'),localized(locale,'任课老师对难度与稳定性的书面意见','任課老師對難度與穩定性的書面意見','Subject-teacher view on rigor and consistency')],evidenceStatus:'planning-window'})
      const primaryOpportunity=this.developmentOpportunities(profile,locale)[0]
      items.push({month:localized(locale,'未来 8–12 周','未來 8–12 週','Next 8–12 weeks'),priority:'high',title:primaryOpportunity?localized(locale,`启动第一活动主线：${primaryOpportunity.name}`,`啟動第一活動主線：${primaryOpportunity.name}`,`Launch the first evidence strand: ${primaryOpportunity.name}`):localized(locale,'完成一次专业方向验证项目','完成一次專業方向驗證項目','Complete one subject-validation project'),action:primaryOpportunity?`${primaryOpportunity.why} ${primaryOpportunity.recommendedWindow}`:localized(locale,'从真实问题出发，保留研究/设计过程、导师反馈、最终产出和反思；先验证是否愿意长期投入，再决定是否参加竞赛或夏校。','從真實問題出發，保留研究／設計過程、導師回饋、最終產出和反思；先驗證是否願意長期投入，再決定是否參加競賽或夏校。','Start from a real problem and retain the process, mentor feedback, final output and reflection. Test sustained interest before choosing a competition or summer program.'),taskType:'exploration',deliverables:primaryOpportunity?[primaryOpportunity.firstDeliverable||'',primaryOpportunity.expectedEvidence||''].filter(Boolean):undefined,sourceUrl:primaryOpportunity?.sourceUrl,checkedAt:primaryOpportunity?.checkedAt,evidenceStatus:'planning-window'})
      items.push({month:localized(locale,'本学年余下时间','本學年餘下時間','Remainder of this academic year'),priority:'medium',title:localized(locale,'只选择能形成证据链的竞赛或公益项目','只選擇能形成證據鏈的競賽或公益項目','Choose activities that can form an evidence chain'),action:localized(locale,'最多保留 1–2 条主线：专业相关、持续投入、有外部或合作方反馈、成果可以核验。避免堆积一次性证书。','最多保留 1–2 條主線：專業相關、持續投入、有外部或合作方回饋、成果可以核驗。避免堆積一次性證書。','Keep at most one or two main strands: subject-relevant, sustained, externally reviewed or partner-confirmed, with verifiable output. Avoid accumulating one-off certificates.'),evidenceStatus:'planning-window'})
      items.push({month:localized(locale,'暑期项目决定前 6–10 周','暑期項目決定前 6–10 週','6–10 weeks before a summer decision'),priority:'medium',title:localized(locale,'比较夏校、竞赛与本地项目的真实回报','比較夏校、競賽與本地項目的真實回報','Compare the real return of summer programs, competitions and local projects'),action:localized(locale,'同时比较资格、费用/资助、时间、导师或团队资源、预期产出和低成本替代方案；品牌名称本身不构成申请优势。','同時比較資格、費用／資助、時間、導師或團隊資源、預期產出和低成本替代方案；品牌名稱本身不構成申請優勢。','Compare eligibility, cost/aid, time, mentor or team access, expected output and lower-cost alternatives. A brand name alone is not an application advantage.'),taskType:'exploration',deliverables:[localized(locale,'机会对照表：资格、日期、成本、产出、替代方案','機會對照表：資格、日期、成本、產出、替代方案','Opportunity comparison: eligibility, date, cost, output and alternative'),localized(locale,'学生本人选择理由与预期学习问题','學生本人選擇理由與預期學習問題','Student rationale and intended learning question')],evidenceStatus:'planning-window'})
      items.push({month:localized(locale,'下一学年上学期','下一學年上學期','First term next academic year'),priority:'high',title:localized(locale,'用真实成绩和课堂反馈重新校准选课','用真實成績和課堂回饋重新校準選課','Recalibrate courses using real attainment'),action:localized(locale,'比较新课程的测验、作业质量、投入时间和教师反馈；必要时尽早调整，不把“最难组合”误认为“最优组合”。','比較新課程的測驗、作業品質、投入時間和教師回饋；必要時儘早調整，不把「最難組合」誤認為「最優組合」。','Compare assessment results, work quality, time demand and teacher feedback. Adjust early where needed; the hardest combination is not automatically the best one.'),evidenceStatus:'planning-window'})
      items.push({month:localized(locale,'每学期结束后 2 周内','每學期結束後 2 週內','Within two weeks after each term'),priority:'high',title:localized(locale,'用真实结果重算专业方向与课程负荷','用真實結果重算專業方向與課程負荷','Recalculate subject direction and workload using actual results'),action:localized(locale,'把分科成绩、教师反馈、项目投入时间和成果质量放在同一张复盘表中；若兴趣或表现不支持原方向，允许尽早调整。','把分科成績、教師回饋、項目投入時間和成果品質放在同一張複盤表中；若興趣或表現不支持原方向，允許儘早調整。','Review subject grades, teacher feedback, project time and output quality together. Adjust early if interest or performance no longer supports the initial direction.'),taskType:'academic-records',deliverables:[localized(locale,'分科表现与工作量复盘','分科表現與工作量復盤','Subject attainment and workload review'),localized(locale,'保留、调整或放弃方向的证据化决定','保留、調整或放棄方向的證據化決定','Evidence-based keep, change or stop decision')],evidenceStatus:'planning-window'})
      items.push({month:localized(locale,'10 年级末–11 年级初','10 年級末–11 年級初','End of Grade 10–start of Grade 11'),priority:'medium',title:localized(locale,'把国家兴趣收敛成招生路径清单','把國家興趣收斂成招生路徑清單','Turn country interest into an admissions-route map'),action:localized(locale,`针对 ${profile.countries.value?.join('、')} 分别确认课程先修、语言/标化、作品集或面试、费用与申请季；此时才形成第一版具体院校池。`,`針對 ${profile.countries.value?.join('、')} 分別確認課程先修、語言／標準化考試、作品集或面試、費用與申請季；此時才形成第一版具體院校池。`,`For ${profile.countries.value?.join(', ')}, confirm prerequisites, language/testing, portfolio or interview, costs and application cycle before forming the first exact-school pool.`),taskType:'exploration',deliverables:[localized(locale,'每个国家 3–6 个精确项目及官方链接','每個國家 3–6 個精確項目及官方連結','Three to six exact programs per destination with official links'),localized(locale,'先修、语言/标化、作品集/面试与费用核对','先修、語言／標準化考試、作品集／面試與費用核對','Prerequisite, language/testing, portfolio/interview and cost checks')],evidenceStatus:'planning-window'})
      return items
    }
    if(['Grade 11','Grade 12','Graduated / gap year'].includes(profile.grade.value||'')){
      const applicationTargets=[
        ...recommendations.map(recommendation=>({school:recommendation.school,programName:recommendation.program,programUrl:recommendation.programRecord?.programUrl})),
        ...researchCandidates.filter(candidate=>targetInstitutionMatch(profile,candidate.school)).flatMap(candidate=>(candidate.exactPrograms||[]).slice(0,3).map(program=>({school:candidate.school,programName:program.officialName,programUrl:program.programUrl}))),
      ].filter((target,index,all)=>target.programUrl&&all.findIndex(other=>other.school.id===target.school.id&&other.programUrl===target.programUrl)===index)
      const namedWithoutExactProgram=(profile.targetInstitutions.value||[]).filter(name=>name!=='none').map(name=>allSchools.find(school=>targetInstitutionMatch({...profile,targetInstitutions:{...profile.targetInstitutions,value:[name]}},school))).filter((school):school is SchoolRecord=>Boolean(school&&!applicationTargets.some(target=>target.school.id===school.id)))
      for(const school of namedWithoutExactProgram){
        const candidates=programIdentitiesForSchool(school.id).map(program=>({program,fit:catalogProgramFit(profile,program,locale)})).filter(item=>item.fit.score>=55).sort((a,b)=>b.fit.score-a.fit.score).slice(0,3)
        if(candidates.length)candidates.forEach(({program})=>applicationTargets.push({school,programName:program.officialName,programUrl:program.programUrl}))
        else items.push({month:localized(locale,'现在–2 周','現在–2 週','Now–2 weeks'),priority:'high',title:`${school.name} · ${localized(locale,'精确专业待锁定','精確專業待鎖定','exact program to lock')}`,action:localized(locale,'该校是学生或升学指导明确指定的必查院校，但尚未找到与当前方向直接匹配的精确本科项目。先确认专业名称和招生路径，不能用院校通用截止日代替。','該校是學生或升學指導明確指定的必查院校，但尚未找到與目前方向直接匹配的精確本科項目。先確認專業名稱和招生路徑，不能用院校通用截止日代替。','This is a mandatory-check institution named by the student or counselor, but no exact undergraduate program currently matches the intended field. Lock the exact program and route first; an institution-wide deadline cannot substitute.'),schoolName:school.name,programName:localized(locale,'待确认精确本科项目','待確認精確本科項目','Exact undergraduate program to confirm'),taskType:'school-deadline',deliverables:[localized(locale,'官方专业全名与项目链接','官方專業全名與項目連結','Official program title and URL'),localized(locale,'授课语言、申请路径与入学季','授課語言、申請路徑與入學季','Teaching language, route and intake')],internalTarget:localized(locale,'专业未锁定前不冻结该校材料清单或申请截止日。','專業未鎖定前不凍結該校材料清單或申請截止日。','Do not freeze materials or deadlines before the exact program is locked.'),sourceUrl:school.source.url,checkedAt:school.source.checkedAt,evidenceStatus:'awaiting-publication',requirementChecks:(['academic','subject-prerequisites','language','portfolio-interview','application-rounds'] as const).map(field=>({field,status:'missing' as const,detail:localized(locale,'需在锁定精确专业后核对。','需在鎖定精確專業後核對。','Check after locking the exact program.')}))})
      }
      for(const target of applicationTargets){
        const identity=programIdentitiesForSchool(target.school.id).find(item=>item.programUrl===target.programUrl)
        const evidence=identity?requirementEvidenceForProgramIdentity(target.school.id,identity):[]
        const requirementChecks=(['academic','subject-prerequisites','language','portfolio-interview','application-rounds'] as const).map(field=>{
          const row=evidence.find(item=>item.field===field)
          return row
            ? {field,status:row.status==='verified-applicable'?'verified' as const:row.status==='official-not-published'?'not-published' as const:'missing' as const,detail:row.detail,sourceUrl:row.sourceUrl,checkedAt:row.checkedAt}
            : {field,status:'missing' as const,detail:localized(locale,'该项目字段尚无可引用的官方证据，不能用院校通用说明代替。','該項目欄位尚無可引用的官方證據，不能用院校通用說明代替。','No citable official evidence is attached to this exact program field; institution-wide wording is not substituted.')}
        })
        const deadline=evidence.find(item=>item.field==='application-rounds'&&item.status==='verified-applicable')
        if(!deadline){
          const unpublished=evidence.find(item=>item.field==='application-rounds'&&item.status==='official-not-published')
          const routeCheck=target.school.country==='Japan'?localized(locale,'英语／日语路径与 EJU／校内考类别','英語／日語路徑與 EJU／校內考類別','English / Japanese route and EJU / university-exam category'):target.school.country==='United States'?localized(locale,'Common App／院校申请入口与标化政策','Common App／院校申請入口與標準化考試政策','Common App / institution route and testing policy'):target.school.country==='United Kingdom'?localized(locale,'UCAS 截止与独立考试／面试节点','UCAS 截止與獨立考試／面試節點','UCAS deadline and separate test / interview dates'):target.school.country==='Singapore'?localized(locale,'院校独立申请入口与项目测试／面试节点','院校獨立申請入口與項目測試／面試節點','Institution application and program test / interview dates'):localized(locale,'官方申请路径与时区','官方申請路徑與時區','Official application route and time zone')
          items.push({month:localized(locale,`${year-1} 申请季发布后`,`${year-1} 申請季發布後`, `When the ${year-1} cycle is published`),priority:'high',title:`${target.school.name} · ${target.programName}`,action:unpublished?.detail||localized(locale,'当前数据库尚无该精确项目的可引用申请轮次；不沿用旧申请季日期。升学指导需要把它保留在发布监测清单中。','當前資料庫尚無該精確項目的可引用申請輪次；不沿用舊申請季日期。升學指導需要把它保留在發布監測清單中。','No citable application round is attached to this exact program; prior-cycle dates are not reused. Keep it on the counselor publication-monitoring list.'),schoolName:target.school.name,programName:target.programName,taskType:'school-deadline',deliverables:[routeCheck,localized(locale,'申请、补件、送分与作品集截止日','申請、補件、送分與作品集截止日','Application, supplement, score and portfolio deadlines')],internalTarget:localized(locale,'日期发布后 5 个工作日内完成核对，并设置官方截止前 4 周的校内截止日。','日期發布後 5 個工作日內完成核對，並設置官方截止前 4 週的校內截止日。','Verify within five working days of publication and set an internal deadline four weeks before the official close.'),sourceUrl:unpublished?.sourceUrl||identity?.programUrl,checkedAt:unpublished?.checkedAt,evidenceStatus:'awaiting-publication',requirementChecks})
          continue
        }
        const field=(name:'academic'|'subject-prerequisites'|'language'|'portfolio-interview')=>evidence.find(item=>item.field===name&&item.status==='verified-applicable')?.detail
        const deliverables=[
          field('academic')?localized(locale,'成绩单／预测分与学历材料','成績單／預測分與學歷材料','Transcript, predicted grades and qualification records'):undefined,
          field('language')?localized(locale,'语言成绩或官方豁免依据','語言成績或官方豁免依據','English result or official waiver evidence'):undefined,
          field('portfolio-interview')?localized(locale,'作品集／面试准备','作品集／面試準備','Portfolio / interview preparation'):undefined,
          localized(locale,'申请表、项目要求的文书与推荐材料','申請表、項目要求的文書與推薦材料','Application, program-required writing and recommendations'),
        ].filter((value):value is string=>Boolean(value))
        const destinationDeliverables=target.school.country==='United States'
          ? [localized(locale,'Common App／院校申请表与活动列表','Common App／院校申請表與活動列表','Common App / institution form and activity list'),localized(locale,'逐校补充文书与推荐信状态','逐校補充文書與推薦信狀態','School supplements and recommendation status'),localized(locale,'SAT／ACT 送分政策逐校确认','SAT／ACT 送分政策逐校確認','School-specific SAT / ACT reporting policy check')]
          : target.school.country==='United Kingdom'
            ? [localized(locale,'UCAS 选择、课程相关个人陈述证据与学校推荐','UCAS 選擇、課程相關個人陳述證據與學校推薦','UCAS choice, course-related statement evidence and school reference'),localized(locale,'预测分与任何独立考试／面试准备','預測分與任何獨立考試／面試準備','Predicted grades and any separate test / interview preparation')]
            : target.school.country==='Singapore'
              ? [localized(locale,'院校独立申请表、课程成绩与资格证明','院校獨立申請表、課程成績與資格證明','Institution application, subject results and qualification evidence'),localized(locale,'项目要求的测试、面试、短文或活动证明','項目要求的測試、面試、短文或活動證明','Program-required test, interview, writing or activity evidence')]
              : target.school.country==='Japan'
                ? [localized(locale,'确认英语／日语授课路径与国际生选拔类别','確認英語／日語授課路徑與國際生選拔類別','Confirm English / Japanese-taught route and international selection category'),localized(locale,'逐项目核对 EJU／共通测试／校内考、语言与面试材料','逐項目核對 EJU／共通測試／校內考、語言與面試材料','Program-level EJU / Common Test / university examination, language and interview checks')]
                : []
        deliverables.push(...destinationDeliverables.filter(value=>!deliverables.includes(value)))
        items.push({month:localized(locale,'按官方申请轮次','按官方申請輪次','Per official application round'),priority:'high',title:`${target.school.name} · ${target.programName}`,action:deadline.detail,schoolName:target.school.name,programName:target.programName,taskType:'school-deadline',deliverables,internalTarget:localized(locale,'建议在官方截止前 4 周完成可提交版本；送分、推荐信和作品集若有独立规则，以项目官方说明为准。','建議在官方截止前 4 週完成可提交版本；送分、推薦信和作品集若有獨立規則，以項目官方說明為準。','Target a submission-ready version four weeks before the official deadline; separate score, reference and portfolio rules follow the official program instructions.'),sourceUrl:deadline.sourceUrl,checkedAt:deadline.checkedAt,evidenceStatus:'verified-date',requirementChecks})
      }
      if(!items.length)items.push({month:localized(locale,`${year-1} 申请季发布后`,` ${year-1} 申請季發布後`, `When the ${year-1} cycle is published`),priority:'high',title:localized(locale,'锁定每所目标校的正式截止日期','鎖定每所目標校的正式截止日期','Lock official deadlines for every target program'),action:localized(locale,'当前推荐项目尚未形成可引用的申请轮次证据，不沿用上一申请季日期。发布后记录项目、申请路径、时区、材料到达规则、考试送分和补件截止日期。','目前推薦項目尚未形成可引用的申請輪次證據，不沿用上一申請季日期。發布後記錄項目、申請路徑、時區、材料到達規則、考試送分和補件截止日期。','No citable application-round evidence is yet attached to the current shortlist, so prior-cycle dates are not reused. Once published, record program, route, time zone, material-receipt rule, score delivery and supplement deadline.'),evidenceStatus:'awaiting-publication'})
      const countryWork:Record<string,{title:[string,string,string];deliverables:[string,string,string][]}>={
        'United States':{title:['美国申请工作流','美國申請工作流','United States application workstream'],deliverables:[['Common App／院校申请表、活动列表与主文书','Common App／院校申請表、活動列表與主文書','Common App / institution form, activity list and main essay'],['逐校补充文书、推荐信与校内截止','逐校補充文書、推薦信與校內截止','School supplements, recommendations and internal deadlines'],['逐校确认 SAT／ACT 政策与送分节点','逐校確認 SAT／ACT 政策與送分節點','School-specific SAT / ACT policy and score-reporting dates']]},
        'United Kingdom':{title:['英国 UCAS 工作流','英國 UCAS 工作流','United Kingdom UCAS workstream'],deliverables:[['UCAS 课程选择与课程相关个人陈述证据','UCAS 課程選擇與課程相關個人陳述證據','UCAS course choices and course-related statement evidence'],['预测分、学校推荐与资格材料','預測分、學校推薦與資格材料','Predicted grades, school reference and qualification records'],['独立考试、作品集或面试节点逐项目核对','獨立考試、作品集或面試節點逐項目核對','Program-level test, portfolio or interview dates']]},
        Singapore:{title:['新加坡院校独立申请工作流','新加坡院校獨立申請工作流','Singapore institution-application workstream'],deliverables:[['逐校申请账户、资格材料与课程成绩','逐校申請帳戶、資格材料與課程成績','Institution accounts, qualification records and subject results'],['项目要求的短文、活动证明、测试或面试','項目要求的短文、活動證明、測試或面試','Program writing, activity evidence, test or interview'],['官方开放、提交、补件与结果节点','官方開放、提交、補件與結果節點','Official opening, submission, supplement and decision dates']]},
        Japan:{title:['日本国际生路径工作流','日本國際生路徑工作流','Japan international-route workstream'],deliverables:[['逐校确认英语／日语授课与国际生选拔类别','逐校確認英語／日語授課與國際生選拔類別','Confirm English / Japanese teaching and international selection route'],['EJU／共通测试／校内考、语言与面试要求','EJU／共通測試／校內考、語言與面試要求','EJU / Common Test / university examination, language and interview requirements'],['申请、考试、结果与入学手续的官方日期','申請、考試、結果與入學手續的官方日期','Official application, examination, result and enrollment dates']]},
      }
      for(const destination of profile.countries.value||[]){
        const work=countryWork[destination]
        if(!work)continue
        items.push({month:localized(locale,`${year-1} 申请季前持续维护`,`${year-1} 申請季前持續維護`,`Maintain before the ${year-1} application cycle`),priority:'high',title:localized(locale,...work.title),action:localized(locale,'把每所目标校放入同一张执行表，但保留各自项目、考试、材料和时区，不用国家通用日期替代学校官网。','把每所目標校放入同一張執行表，但保留各自項目、考試、材料和時區，不用國家通用日期替代學校官網。','Keep every named school in one execution table while preserving its own program, tests, materials and time zone; country-level dates never replace official school evidence.'),taskType:'writing',deliverables:work.deliverables.map(value=>localized(locale,...value)),internalTarget:localized(locale,'每次官方申请季更新后 5 个工作日内复核；每所学校设置早于官方截止 4 周的内部完成线。','每次官方申請季更新後 5 個工作日內複核；每所學校設置早於官方截止 4 週的內部完成線。','Review within five working days of each official cycle update and set an internal completion date four weeks before each official deadline.'),evidenceStatus:'planning-window'})
      }
    }
    if (profile.assessmentConfidence.value !== 'official' && profile.assessmentConfidence.value !== 'predicted') items.push({ month: localized(locale, '现在–4 周', '現在–4 週', 'Now–4 weeks'), priority: 'high', title: localized(locale, '把成绩估计升级为可验证基线', '把成績估計升級為可驗證基準', 'Upgrade estimated results into a verifiable baseline'), action: localized(locale, `用成绩单、校方预测或最近三学期记录替换“${profile.academicScore.value}”，并重算院校梯队。`, `用成績單、校方預測或最近三學期記錄替換「${profile.academicScore.value}」，並重算院校梯隊。`, `Replace "${profile.academicScore.value}" with a transcript, school prediction or last-three-term record, then recalculate tiers.`),taskType:'academic-records',deliverables:[localized(locale,'最近三学期成绩单','最近三學期成績單','Last three terms of transcripts'),localized(locale,'学校预测分或教师确认','學校預測分或教師確認','School prediction or teacher confirmation')] })
    if (!profile.englishTest.value?.overall) items.push({ month: localized(locale, '未来 6–10 周', '未來 6–10 週', 'Next 6–10 weeks'), priority: 'high', title: localized(locale, '建立语言分项基线', '建立語言分項基準', 'Establish an English subscore baseline'), action: localized(locale, `完成一次全真模考或正式考试，优先处理 ${profile.englishDetails.value || '尚未诊断的分项'}；不把“准备中”当作已达标。`, `完成一次全真模考或正式考試，優先處理 ${profile.englishDetails.value || '尚未診斷的分項'}；不把「準備中」當作已達標。`, `Complete a full mock or official test and prioritize ${profile.englishDetails.value || 'the undiagnosed subskills'}; do not treat preparation as a threshold result.`),taskType:'testing',deliverables:[localized(locale,'一次完整分项成绩','一次完整分項成績','One complete subscore result'),localized(locale,'目标项目语言门槛对照表','目標項目語言門檻對照表','Target-program language threshold table')] })
    if (profile.subjectPerformance.value !== 'all-strong') items.push({ month: localized(locale, '未来 1 个学期', '未來 1 個學期', 'Next academic term'), priority: 'high', title: localized(locale, '优先修复专业先修证据', '優先修復專業先修證據', 'Repair subject prerequisite evidence first'), action: localized(locale, `针对 ${profile.majorInterests.value?.join('、')} 逐项核对数学/物理/化学/作品集要求，将“${profile.subjectPerformance.value}”转成具体选课或提分计划。`, `針對 ${profile.majorInterests.value?.join('、')} 逐項核對數學/物理/化學/作品集要求，將「${profile.subjectPerformance.value}」轉成具體選課或提分計劃。`, `For ${profile.majorInterests.value?.join(', ')}, check mathematics, physics, chemistry or portfolio requirements and turn "${profile.subjectPerformance.value}" into a concrete course or grade-improvement plan.`) })
    items.push({ month: localized(locale, '未来 2–4 个月', '未來 2–4 個月', 'Next 2–4 months'), priority: 'high', title: localized(locale, '为专业方向建立一条证据链', '為專業方向建立一條證據鏈', 'Build one evidence chain for the subject direction'), action: localized(locale, `围绕 ${this.programFor(profile, locale)} 完成一个有问题、过程、产出和反思的项目；对照你偏好的 ${profile.learningStyle.value?.join('、')} 学习方式验证是否适合。`, `圍繞 ${this.programFor(profile, locale)} 完成一個有問題、過程、產出和反思的項目；對照你偏好的 ${profile.learningStyle.value?.join('、')} 學習方式驗證是否適合。`, `Complete a project in ${this.programFor(profile, locale)} with a question, process, output and reflection; use your ${profile.learningStyle.value?.join(', ')} preferences to test fit.`) })
    items.push({ month: localized(locale, '未来 3–5 个月', '未來 3–5 個月', 'Next 3–5 months'), priority: 'medium', title: localized(locale, '对目标国家逐项做项目级核验', '對目標國家逐項做項目級核驗', 'Run program-level checks within every target destination'), action: localized(locale, `仅研究 ${profile.countries.value?.join('、')}；记录具体专业、校区、先修、语言、学费学年、官方截止日期与核验日期。`, `僅研究 ${profile.countries.value?.join('、')}；記錄具體專業、校區、先修、語言、學費學年、官方截止日期與核驗日期。`, `Research only ${profile.countries.value?.join(', ')}; record exact program, campus, prerequisites, language, fee year, official deadline and verification date.`) })
    const destinationMaterial:Record<string,[string,string,string]>= {
      'United States':['美国：主文书、活动表与逐校补充材料','美國：主文書、活動表與逐校補充材料','US: main essay, activity list and school supplements'],
      'United Kingdom':['英国：UCAS 课程相关证据与推荐材料','英國：UCAS 課程相關證據與推薦材料','UK: UCAS subject evidence and reference materials'],
      Canada:['加拿大：逐校申请、课程成绩、补充材料与奖学金要求','加拿大：逐校申請、課程成績、補充材料與獎學金要求','Canada: institution applications, subject results, supplements and scholarship requirements'],
      Singapore:['新加坡：逐校申请表、成绩、短文与测试／面试材料','新加坡：逐校申請表、成績、短文與測試／面試材料','Singapore: institution forms, results, writing and test/interview materials'],
      Japan:['日本：选拔路径、EJU／校内考、语言与理由书／面试材料','日本：選拔路徑、EJU／校內考、語言與理由書／面試材料','Japan: route, EJU/university exams, language and statement/interview materials'],
      Australia:['澳大利亚：逐校申请、课程成绩、语言与奖学金材料','澳大利亞：逐校申請、課程成績、語言與獎學金材料','Australia: institution applications, subject results, English and scholarship materials'],
      'Hong Kong':['中国香港：逐校申请、课程成绩、活动证明与测试／面试材料','中國香港：逐校申請、課程成績、活動證明與測試／面試材料','Hong Kong: institution applications, subject results, activity evidence and test/interview materials'],
      Europe:['欧洲：按具体项目准备申请平台、资格、语言与项目材料','歐洲：按具體項目準備申請平台、資格、語言與項目材料','Europe: prepare platform, qualification, language and program materials for each exact program'],
    }
    const destinationDeliverables=(profile.countries.value||[]).map(destination=>localized(locale,...(destinationMaterial[destination]||[`${destination}：按具体项目准备材料`,`${destination}：按具體項目準備材料`,`${destination}: prepare exact-program materials`] as [string,string,string])))
    items.push({ month: localized(locale, `${year - 1} 年申请季前`, `${year - 1} 年申請季前`, `Before the ${year - 1} application cycle`), priority: 'high', title: localized(locale, '将现有准备缺口转成申请证据', '將現有準備缺口轉成申請證據', 'Convert current preparation gaps into application evidence'), action: localized(locale, `当前已有：${profile.applicationReadiness.value?.join('、')}。按国家系统补齐成绩单/预测分、推荐人、活动清单、文书素材与作品证据。`, `目前已有：${profile.applicationReadiness.value?.join('、')}。按國家系統補齊成績單／預測分、推薦人、活動清單、文書素材與作品證據。`, `Already available: ${profile.applicationReadiness.value?.join(', ')}. Fill transcript/prediction, recommenders, activity list, writing material and project evidence for each application system.`),taskType:'writing',deliverables:destinationDeliverables })
    items.push({ month: localized(locale, '提交前 8–12 周', '提交前 8–12 週', '8–12 weeks before submission'), priority: 'medium', title: localized(locale, '压力测试预算与梯队', '壓力測試預算與梯隊', 'Stress-test budget and tier balance'), action: localized(locale, `以 ${profile.budget.value?.currency} ${profile.budget.value?.amount.toLocaleString()} / 年和“${valueLabel(profile.budgetFlexibility.value, locale)}”为准，移除不可实施项目；奖学金不得在未获授前当作已到位资金。`, `以 ${profile.budget.value?.currency} ${profile.budget.value?.amount.toLocaleString()} / 年和「${valueLabel(profile.budgetFlexibility.value, locale)}」為準，移除不可實施項目；獎學金不得在未獲授前當作已到位資金。`, `Use ${profile.budget.value?.currency} ${profile.budget.value?.amount.toLocaleString()} per year and "${valueLabel(profile.budgetFlexibility.value, locale)}" to remove infeasible programs; never count an unawarded scholarship as available funding.`) })
    if(['Grade 11','Grade 12','Graduated / gap year'].includes(profile.grade.value||'')){
      const schoolDeadlines=items.filter(item=>item.taskType==='school-deadline')
      const otherItems=items.filter(item=>item.taskType!=='school-deadline').slice(0,8)
      return [...schoolDeadlines,...otherItems]
    }
    return items.slice(0,8)
  }

  renderMarkdown(report: PlanningReport, currency: Currency, convert: (amount: number, from: Currency, to: Currency) => number) {
    const r = report
    const isEn = r.locale === 'en'
    const isTw = r.locale === 'zh-TW'
    const word = (cn:string,tw:string,en:string)=>localized(r.locale,cn,tw,en)
    const tier = (value: SchoolRecommendation['tier']) => ({reach:word('冲刺','衝刺','Reach'),match:word('核心匹配','核心匹配','Core match'),safety:word('稳健','穩健','Safer')})[value]
    const budgetStatus = (value: SchoolRecommendation['budgetStatus']) => ({within:word('预算内','預算內','Within'),stretch:word('有条件','有條件','Conditional'),over:word('超上限','超上限','Over ceiling')})[value]
    const specialization = (value:SchoolRecommendation['specializationFit']['level'])=>({exact:word('精确命中','精確命中','Exact'),strong:word('强相关','強相關','Strong'),broad:word('宽口径','寬口徑','Broad')})[value]
    const academicEligibility=(value:SchoolRecommendation['eligibility']['academic'])=>({reach:word('有挑战','有挑戰','Reach'),aligned:word('基本对齐','基本對齊','Aligned'),comfortable:word('相对充足','相對充足','Comfortable'),uncertain:word('待确认','待確認','Uncertain')})[value]
    const englishEligibility=(value:SchoolRecommendation['eligibility']['english'])=>({met:word('语言总分与分项已达参考','語言總分與分項已達參考','English overall and components met'),gap:word('语言有缺口','語言有缺口','English gap'),unverified:word('语言类型／分项待验证','語言類型／分項待驗證','English test / components unverified')})[value]
    const portfolioEligibility=(value:SchoolRecommendation['eligibility']['portfolio'])=>({ready:word('作品集已具备','作品集已具備','Portfolio ready'),gap:word('作品集缺口','作品集缺口','Portfolio gap'),'not-required':word('未要求作品集','未要求作品集','Portfolio not required')})[value]
    const eligibility = (item: SchoolRecommendation) => `${academicEligibility(item.eligibility.academic)} / ${englishEligibility(item.eligibility.english)} / ${portfolioEligibility(item.eligibility.portfolio)}`
    const systemLabel=(value:string)=>({holistic:word('整体审查','整體審查','Holistic review'),'subject-focused':word('学科导向','學科導向','Subject-focused'),'academic-led':word('学术门槛主导','學術門檻主導','Academic-led'),mixed:word('混合审查','混合審查','Mixed review'),'program-specific':word('项目特定','項目特定','Program-specific'),'route-specific':word('招生路径特定','招生路徑特定','Route-specific')})[value]||value
    const activityTypeLabel=(value:string)=>({competition:word('竞赛','競賽','Competition'),research:word('科研','科研','Research'),'summer-school':word('夏校','夏校','Summer school'),internship:word('实习','實習','Internship'),leadership:word('领导力','領導力','Leadership'),portfolio:word('作品集／创作','作品集／創作','Portfolio / creative work'),community:word('社区项目','社區項目','Community project'),sport:word('体育','體育','Sport'),other:word('其他经历','其他經歷','Other experience')})[value]||value
    const activityOutputLabel=(value:string)=>({'research-publication':word('论文／发表','論文／發表','paper / publication'),'screen-work':word('影像作品','影像作品','screen work'),podcast:word('播客','播客','podcast'),'digital-product':word('数字产品','數位產品','digital product'),'audience-impact':word('传播／受众成果','傳播／受眾成果','audience impact'),portfolio:word('作品集','作品集','portfolio'),'report-document':word('研究／政策报告','研究／政策報告','research / policy report'),dataset:word('问卷／数据集','問卷／資料集','survey / dataset'),presentation:word('正式汇报／展示','正式匯報／展示','formal presentation')})[value]||value
    const priority = (value: TimelineItem['priority']) => isEn ? ({ high: 'High', medium: 'Medium', low: 'Low' }[value]) : ({ high: '高', medium: '中', low: '低' }[value])
    const impact = (value: RecommendationFactor['impact']) => ({decisive:word('决定性','決定性','Decisive'),strong:word('强','強','Strong'),supporting:word('支持','支持','Supporting'),constraint:word('约束','約束','Constraint'),unknown:word('待确认','待確認','Unknown')})[value]
    const institution = (school: SchoolRecord) => {
      const name = institutionNameParts(school, r.locale)
      return name.secondary ? `${name.primary}<br><small>${name.secondary}</small>` : name.primary
    }
    const institutionByName = (schoolName: string) => {
      const school = allSchools.find(item => item.name === schoolName || item.aliases.includes(schoolName))
      return school ? institution(school) : schoolName
    }
    const lines = [
      `# ${r.title}`,
      '', `## ${word('年级阶段规划模式','年級階段規劃模式','Grade-specific planning mode')}`,
      '', `**${r.gradeSpecificPlan.headline}**`, '', r.gradeSpecificPlan.objective,
      '', `### ${word('本次判断采用的信息','本次判斷採用的資訊','Inputs used')}`,
      ...r.gradeSpecificPlan.inputsUsed.map(item=>`- ${item}`),
      '', `### ${word('升学指导复核清单','升學指導複核清單','Counselor review checklist')}`,
      ...r.gradeSpecificPlan.counselorChecks.map(item=>`- ${item}`),
      '', `### ${word('学生证据审计','學生證據審計','Student evidence audit')}`,
      ...r.gradeSpecificPlan.evidenceAudit.flatMap(item=>[`- **${item.area} · ${item.status}** — ${item.evidence}`,`  - ${word('规划影响','規劃影響','Planning impact')}: ${item.planningImpact}`,...(item.destinationEffects||[]).map(effect=>`  - **${effect.destination}**: ${effect.effect}`),`  - ${word('下一步','下一步','Next action')}: ${item.nextAction}`]),
      '', `**${word('下一决策门','下一決策門','Next decision gate')}：** ${r.gradeSpecificPlan.nextDecisionGate}`,
      `_${word('生成于','生成於','Generated')} ${new Date(r.createdAt).toLocaleString(r.locale)} · ${word('目标入学','目標入學','Target entry')} ${r.profile.entryYear.value||word('待确认','待確認','to confirm')} · ${word('显示币种','顯示幣種','Display currency')} ${currency}_`, '',
      `## ${word('结论先行','結論先行','Decision first')}`, r.decisionSummary.headline, '',
      `**${word('本次取舍如何改变排序','本次取捨如何改變排序','How your trade-off changes ranking')}：** ${r.decisionSummary.priorityLens}`, '',
      `**${word('组合逻辑','組合邏輯','Portfolio logic')}：** ${r.decisionSummary.portfolioLogic}`, '',
      ...r.decisionSummary.decisiveEvidence.map(item=>`- ${item}`), '',
      `## ${word('A. 学生背景、竞争位置与关键任务','A. 學生背景、競爭位置與關鍵任務','A. Background, competitive position and priorities')}`,
      `**${word('当前竞争位置','目前競爭位置','Current competitive position')}：** ${r.diagnosis.position}`, '', r.diagnosis.summary, '',
      `**${word('可放大的优势','可放大的優勢','Strengths to amplify')}**`, ...r.diagnosis.strengths.map(item => `- ${item}`), '',
      `**${word('最优先解决的风险','最優先解決的風險','Risks to address first')}**`, ...(r.diagnosis.risks.length ? r.diagnosis.risks : ['—']).map(item => `- ${item}`), '',
      `**${word('仍需确认的证据','仍需確認的證據','Evidence still to confirm')}**`, ...(r.diagnosis.unknowns.length ? r.diagnosis.unknowns : ['—']).map(item => `- ${item}`), '',
      `## ${word('B. 多国联申角色','B. 多國聯申角色','B. Multi-country portfolio roles')}`,
      ...r.countryStrategy.flatMap(country => [`### ${country.country} — ${country.role}`, country.rationale, '', `**${word('来自画像的证据','來自畫像的證據','Profile evidence')}：** ${country.evidence.join(' · ')}`, '', `**${word('取舍与风险','取捨與風險','Trade-off and risk')}：** ${country.risks}`, '']),
      `## ${word('C. 项目比较与推荐顺序','C. 項目比較與推薦順序','C. Program comparison and recommended order')}`,
      ...(r.recommendations.length ? [
        `| ${word('顺序','順序','Order')} | ${word('院校与官方专业','院校與官方專業','Institution and official program')} | ${word('细分方向','細分方向','Specialisation')} | ${word('学科实力','學科實力','Subject')} | ${word('综合品牌','綜合品牌','Brand')} | ${word('资格状态','資格狀態','Eligibility')} |`,
        '|---:|---|---|---|---|---|',
        ...r.recommendations.map((item,index) => `| ${index+1} · ${tier(item.tier)} | ${institution(item.school)}<br>[${item.program}](${item.programRecord?.programUrl}) | ${specialization(item.specializationFit.level)}: ${item.specializationFit.matched.join(' / ') || word('宽口径','寬口徑','broad')} | ${item.subjectStrengthEvidence} | ${item.brandEvidence} | ${eligibility(item)} |`),
        '',
        ...r.recommendations.flatMap(item => [
          `### ${institution(item.school)} · ${tier(item.tier)}`,
          `**[${item.program}](${item.programRecord?.programUrl})** · ${item.programRecord?.degreeType} · ${item.programRecord?.campus} · ${item.programRecord?.duration} · ${item.programRecord?.intake.join(' / ')}`, '',
          `> ${item.decisionHeadline}`, '',
          `**${word('为什么它排在相邻选项之前','為什麼它排在相鄰選項之前','Why it ranks above nearby options')}：** ${item.whyAboveAlternatives}`, '',
          `**${word('学生优先级 × 项目证据','學生優先級 × 項目證據','Student priority × program evidence')}**`,
          ...item.priorityFit.map(value=>`- **${value.label} · ${value.level}** — ${value.detail}`), '',
          `**${word('课程与培养','課程與培養','Curriculum and learning')}**`, item.programRecord?.localizedSummary[r.locale] || '', ...((item.programRecord?.curriculumHighlights || []).map(highlight => `- ${highlight[r.locale]}`)), '',
          `**${word('活动证据如何使用','活動證據如何使用','How activity evidence can be used')}：** ${item.activityLeverage}`, '',
          `**${word('学术、语言与作品集资格','學術、語言與作品集資格','Academic, English and portfolio eligibility')}**`, ...((item.programRecord?.academicRequirements || []).map(requirement => `- ${requirement.label}：${requirement.detail} ([${word('官方要求','官方要求','official requirement')}](${requirement.sourceUrl}))`)), ...((item.programRecord?.languageRequirements || []).map(requirement => `- ${requirement.label}：${requirement.detail} ([${word('官方要求','官方要求','official requirement')}](${requirement.sourceUrl}))`)), `- Portfolio: ${item.programRecord?.portfolioRequired === true ? word('要求','要求','required') : item.programRecord?.portfolioRequired === false ? word('未列为入学要求','未列為入學要求','not listed as an entry requirement') : word('按路径变化','按路徑變化','varies by pathway')}`, '',
          `**${word('行业、实习与职业出口','行業、實習與職業出口','Industry, internship and careers')}**`, ...((item.programRecord?.industryLinks || []).map(link => `- ${link[r.locale]}`)), ...(item.programRecord?.internship ? [`- ${item.programRecord.internship[r.locale]}`] : []), `- ${item.programRecord?.careerOutcomes.join(' · ')}`, '',
          `**${word('判断依据（不显示内部打分）','判斷依據（不顯示內部打分）','Decision evidence (internal scores hidden)')}**`, ...item.factors.map(factor => `- **${factor.label} · ${impact(factor.impact)}** — ${factor.detail}`), '',
          `**${word('什么会改变它的排序','什麼會改變它的排序','What would change its rank')}**`, ...item.whatChangesRank.map(value=>`- ${value}`), '',
          `**${word('风险与失效条件','風險與失效條件','Risks and invalidation conditions')}**`, ...item.risks.map(risk => `- ${risk}`), '',
          `**${word('费用可行性','費用可行性','Cost feasibility')}：** ${budgetStatus(item.budgetStatus)} · ${item.programRecord?.tuition.currency} ${Math.round(this.programAnnualTotal(item.programRecord!)).toLocaleString()} / ${currency} ${Math.round(convert(this.programAnnualTotal(item.programRecord!), item.programRecord!.tuition.currency, currency)).toLocaleString()} ${word('每年估算','每年估算','estimated per year')}`, '',
          `**${word('提交前核验','提交前核驗','Pre-submission check')}：** ${item.programRecord?.applicationDeadline || word('核对入学季、学历换算、学费与截止日期。','核對入學季、學歷換算、學費與截止日期。','Verify intake, qualification equivalency, tuition and deadlines.')}`, '',
          `${word('数据状态','資料狀態','Data status')}：${item.programRecord?.verification} · ${word('项目核验','項目核驗','program checked')} ${item.programRecord?.sourceCheckedAt} · ${word('费用学年','費用學年','fee year')} ${item.programRecord?.tuition.academicYear}`, 
          `${word('生成时官方页状态','生成時官方頁狀態','Official-page status at generation')}：${(() => { const verification=r.runtimeVerification.find(value=>value.programId===item.programRecord?.id); return verification ? `${verification.status} · ${verification.fetchedAt || word('未刷新','未更新','not refreshed')} · ${verification.note}` : word('未记录本次刷新','未記錄本次更新','no refresh result recorded') })()}`, '',
        ]),
      ] : [word('当前尚未完成足够的具体专业核验，因此先进入候选研究阶段；这不表示学生没有合适院校。','目前尚未完成足夠的具體專業核驗，因此先進入候選研究階段；這不表示學生沒有合適院校。','There is not yet enough exact-program verification for a final order, so the plan moves into candidate research. This does not mean the student has no suitable universities.'), '']),
      ...((r.researchCandidates||[]).length ? [`### ${word('精确项目的初步分层与下一轮核验','精確項目的初步分層與下一輪核驗','Preliminary tiers and next verification for exact programs')}`,...(r.researchCandidates||[]).flatMap(item=>[`- **${institution(item.school)} · ${item.destination}** — ${item.rationale} ${item.nextCheck}`,...(item.exactPrograms||[]).slice(0,5).map(program=>{
        const assessment=program.preliminaryAssessment
        const tier=assessment?.tier==='reach'?word('初步冲刺','初步衝刺','preliminary reach'):assessment?.tier==='match'?word('初步核心匹配','初步核心匹配','preliminary core match'):assessment?.tier==='safety'?word('初步稳健','初步穩健','preliminary safer'):word('暂不分类','暫不分類','unclassified')
        return `  - [${program.displayName||program.officialName}](${program.programUrl}) · ${program.degreeType} · ${tier}${assessment?` · ${assessment.confidence=== 'medium'?word('中置信度','中置信度','medium confidence'):word('低置信度','低置信度','low confidence')} ${Math.round(assessment.confidenceScore*100)}% · ${word('证据','證據','evidence')} ${assessment.evidenceCoverage.completed}/${assessment.evidenceCoverage.total}`:` · ${word('学术选择性依据不足，不纳入顶部档位','學術選擇性依據不足，不納入頂部檔位','insufficient academic-selectivity evidence; excluded from top tiers')}`}`
      }),...(!(item.exactPrograms||[]).length?[`  - [${word('官方招生入口','官方招生入口','official admissions')}](${item.school.source.url})`]:[])]),''] : []),
      `## ${word('D. 活动、竞赛、夏校与成果如何影响申请','D. 活動、競賽、夏校與成果如何影響申請','D. How activities, competitions, summer schools and outcomes affect applications')}`,
      `### ${word('已记录的证据','已記錄的證據','Recorded evidence')}`,
      ...((r.profile.activityEvidence.value || []).length ? (r.profile.activityEvidence.value || []).map(item => `- **${item.officialName} · ${activityTypeLabel(item.type)}** — ${[item.result&&`${word('结果','結果','result')}: ${item.result}`,item.duration&&`${word('持续时间','持續時間','duration')}: ${item.duration}`,item.role&&`${word('角色','角色','role')}: ${item.role}`,item.outputs.length&&`${word('产出','產出','outputs')}: ${item.outputs.map(activityOutputLabel).join(' / ')}`,item.organizer&&`${word('主办方','主辦方','organizer')}: ${item.organizer}`,item.verificationUrl&&`[${word('验证链接','驗證連結','verification link')}](${item.verificationUrl})`].filter(Boolean).join(' · ')}`) : [`- ${word('尚未记录可核对的活动名称、成果与产出。','尚未記錄可核對的活動名稱、成果與產出。','No activity name, result and output are recorded in a reviewable form yet.')}`]), '',
      ...r.activityStrategy.flatMap(item=>[`### ${item.destination} · ${systemLabel(item.system)}`,`**${word('录取作用','錄取作用','Admission role')}：** ${item.admissionRole}`, '', `**${word('奖学金作用','獎學金作用','Scholarship role')}：** ${item.scholarshipRole}`, '', `**${word('作品/面试作用','作品／面試作用','Portfolio/interview role')}：** ${item.portfolioRole}`, '', ...item.recommendedUse.map(value=>`- ${value}`), '', `_${item.evidenceLimits}_`, '']),
      ...(r.programAudit.length ? [`## ${word('E. 接近但被排除的项目','E. 接近但被排除的項目','E. Near-miss and excluded programs')}`, ...r.programAudit.map(item => `- **${institutionByName(item.schoolName)} — ${item.programName}**：${item.reason}`), ''] : []),
      ...(r.dataGaps.length ? [`## ${word('数据覆盖缺口','資料覆蓋缺口','Data coverage gaps')}`, ...r.dataGaps.map(item => `- ${item}`), ''] : []),
      ...(r.courseSelectionAdvice?[`## ${word('F. 下一学年选课建议','F. 下一學年選課建議','F. Next-year course selection')}`,`**${word('建议保留','建議保留','Recommended')}：** ${r.courseSelectionAdvice.recommended.map(value=>courseChoiceLabel(value,r.locale)).join(' / ')||word('先确认学校可选课程','先確認學校可選課程','confirm actual school options first')}`,...r.courseSelectionAdvice.rationale.map(item=>`- ${item}`),'',`### ${word('目标项目先修核对','目標項目先修核對','Target-program prerequisite checks')}`,...r.courseSelectionAdvice.prerequisiteChecks.flatMap(item=>[`- **${institutionByName(item.schoolName)} · ${item.programName}** — ${item.status}: ${item.detail}${item.sourceUrl?` ([${word('官方来源','官方來源','official source')}](${item.sourceUrl}))`:''}`]),'']:[]),
      ...(r.developmentOpportunities?.length?[`## ${word('G. 竞赛、夏校与公益活动建议','G. 競賽、夏校與公益活動建議','G. Competition, summer and community opportunities')}`,...r.developmentOpportunities.flatMap(item=>[`### [${item.name}](${item.sourceUrl})`,`${item.why}`,...(item.fitReasons||[]).map(reason=>`- ${word('匹配依据','匹配依據','Fit evidence')}: ${reason}`),...(item.recommendedWindow?[`- ${word('建议启动','建議啟動','Recommended start')}: ${item.recommendedWindow}`]:[]),...(item.firstDeliverable?[`- ${word('首个交付物','首個交付物','First deliverable')}: ${item.firstDeliverable}`]:[]),`- ${word('适用条件','適用條件','Eligibility')}: ${item.eligibility}`,`- ${word('时间','時間','Timing')}: ${item.timing}`,...(item.expectedEvidence?[`- ${word('应留下的证据','應留下的證據','Evidence to retain')}: ${item.expectedEvidence}`]:[]),...(item.accessNotes?[`- ${word('可行性核对','可行性核對','Access check')}: ${item.accessNotes}`]:[]),...(item.admissionsUse||[]).map(use=>`- **${use.system}**: ${use.role}`),`- ${word('证据边界','證據邊界','Evidence boundary')}: ${item.evidenceBoundary}`,`- ${word('核验日期','核驗日期','Checked')}: ${item.checkedAt}`,''] )]:[]),
      ...(r.applicationPlan?.length?[`## ${word('逐校逐项目倒排表','逐校逐項目倒排表','School-by-program workback plan')}`,...r.applicationPlan.flatMap(row=>[`### ${institutionByName(row.schoolName)} · ${row.programName}`,`- ${word('官方节点','官方節點','Official timing')}: ${row.officialDeadline}`,...(row.officialMilestones||[]).map(milestone=>`- **${milestone.date} · ${word('官方日期','官方日期','official date')}** — ${milestone.label}`),...(row.executionSteps||[]).map(step=>`- **${step.timing} · ${step.owner==='student'?word('学生','學生','student'):step.owner==='counselor'?word('升学指导','升學指導','counselor'):word('共同协作','共同協作','shared')} · ${step.basis==='official-evidence'?word('官方证据','官方證據','official evidence'):word('内部规划','內部規劃','internal planning')}** — ${step.action}`),''])]:[]),
      `## ${word('H. 分年级行动路线','H. 分年級行動路線','H. Grade-specific roadmap')}`, ...r.timeline.map(item => `- **${item.month} · ${priority(item.priority)}: ${item.title}** — ${item.action}${item.sourceUrl?` ([${word('官方来源','官方來源','official source')}](${item.sourceUrl})${item.checkedAt?`, ${item.checkedAt}`:''})`:''}`), '',
      `## ${word('G. 费用可行性（约束，不是主结论）','G. 費用可行性（約束，不是主結論）','G. Cost feasibility (constraint, not the main conclusion)')}`,
      localized(r.locale, `已确认年度预算为 ${r.profile.budget.value?.currency} ${r.profile.budget.value?.amount.toLocaleString()}，口径为${valueLabel(r.profile.budgetScope.value, r.locale)}，弹性为${valueLabel(r.profile.budgetFlexibility.value, r.locale)}。预算只负责排除不可执行项目或在你选择“成本优先”时改变排序，不替代专业与学术判断。`, `已確認年度預算為 ${r.profile.budget.value?.currency} ${r.profile.budget.value?.amount.toLocaleString()}，口徑為${valueLabel(r.profile.budgetScope.value, r.locale)}，彈性為${valueLabel(r.profile.budgetFlexibility.value, r.locale)}。預算只負責排除不可執行項目或在你選擇「成本優先」時改變排序，不替代專業與學術判斷。`, `Confirmed annual budget: ${r.profile.budget.value?.currency} ${r.profile.budget.value?.amount.toLocaleString()}, scope: ${valueLabel(r.profile.budgetScope.value, r.locale)}, flexibility: ${valueLabel(r.profile.budgetFlexibility.value, r.locale)}. Budget excludes infeasible options or changes order when cost is selected as the priority; it does not replace subject or academic judgment.`), '',
      r.exchangeRates ? `${word('汇率快照','匯率快照','Exchange-rate snapshot')}：${r.exchangeRates.source} · ${r.exchangeRates.status} · ${new Date(r.exchangeRates.updatedAt).toLocaleDateString(r.locale)} · ${word('仅用于规划估算','僅用於規劃估算','planning estimate only')}` : `${word('汇率快照','匯率快照','Exchange-rate snapshot')}：${word('未随报告保存','未隨報告保存','not stored with this report')}`, '',
      `## ${word('H. 免责声明','H. 免責聲明','H. Disclaimer')}`,
      localized(r.locale, `本报告仅用于教育规划参考，不构成录取概率、移民、法律或财务建议。排名用于拆分“综合品牌”与“学科实力”，不等同教学质量或录取保证。项目要求、费用、截止日期、签证与毕业后政策会变化；每条记录显示来源与核验日期，提交前仍必须以院校和政府官网为准。生成日期：${today()}。`, `本報告僅用於教育規劃參考，不構成錄取機率、移民、法律或財務建議。排名用於拆分「綜合品牌」與「學科實力」，不等同教學質量或錄取保證。項目要求、費用、截止日期、簽證與畢業後政策會變化；每條記錄顯示來源與核驗日期，提交前仍必須以院校和政府官網為準。生成日期：${today()}。`, `For educational planning only. This is not an admission probability, immigration, legal or financial opinion. Rankings separate institution brand from subject strength; they are not teaching-quality or admission guarantees. Requirements, fees, deadlines, visas and post-study policies change. Every record shows its source and check date, and must still be confirmed on official university and government sites before submission. Generated ${today()}.`),
    ]
    void isTw
    return lines.join('\n')
  }
}

export interface PlanningProvider { id: string; isAvailable(): boolean; generate(profile: StudentProfile, locale: Locale): Promise<PlanningReport> }
export class CodeBuddyProvider implements PlanningProvider { id = 'codebuddy'; isAvailable() { return false } async generate(profile: StudentProfile, locale: Locale): Promise<PlanningReport> { void profile; void locale; throw new Error('CodeBuddy credentials are not configured.') } }
export class OpenAICompatibleProvider implements PlanningProvider { id = 'openai-compatible'; constructor(private endpoint = '', private key = '') {} isAvailable() { return Boolean(this.endpoint && this.key) } async generate(profile: StudentProfile, locale: Locale): Promise<PlanningReport> { void profile; void locale; throw new Error('External provider calls are disabled until explicitly configured.') } }
