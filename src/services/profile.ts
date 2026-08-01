import type { FieldStatus, ProfileCoverage, ProfileField, StudentProfile, TrackedValue } from '../types'
import { questions } from '../data/questions'

const empty = <T>(): TrackedValue<T> => ({ value: null, status: 'unknown' })
export const arrayProfileFields = new Set<ProfileField>([
  'subjects', 'courseRigor', 'subjectResults', 'standardizedTests', 'highlights',
  'activityEvidence', 'academicEvidence', 'evidenceDocuments', 'nextYearCourseOptions',
  'activityAccess', 'fundingPlan', 'priorities', 'majorInterests', 'proposedMajors',
  'careerInterests', 'majorConstraints', 'skillComfort', 'learningStyle',
  'learningConstraints', 'environment', 'countries', 'countryReasons',
  'excludedCountries', 'locationConstraints', 'schoolPreferences', 'targetInstitutions',
  'alternatePathways', 'applicationReadiness', 'decisionConcerns',
])
export const createProfile = (): StudentProfile => ({
  id: crypto.randomUUID(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  grade: empty(), entryYear: empty(), curriculum: empty(), academicScore: empty(), subjects: empty(), englishTest: empty(),
  academicTrend: empty(), courseRigor: empty(), subjectPerformance: empty(), subjectResults: empty(), assessmentConfidence: empty(),
  standardizedTests: empty(), testPlan: empty(), englishDetails: empty(), highlights: empty(), activityEvidence: empty(), activityDetails: empty(),
  academicEvidence: empty(), evidenceDocuments: empty(), teacherAssessment: empty(), counselorAssessment: empty(), nextCurriculum: empty(), nextYearCourseOptions: empty(), nextYearCourseEvidence: empty(), courseWorkloadPreference: empty(), activityCapacity: empty(), activityAccess: empty(),
  residency: empty(), residencyStatus: empty(), budget: empty(), budgetScope: empty(), budgetFlexibility: empty(), fundingPlan: empty(),
  scholarshipNeed: empty(), postStudyGoal: empty(), priorities: empty(), priorityTradeoffs: empty(),
  majorStatus: empty(), majorInterests: empty(), proposedMajors: empty(), careerInterests: empty(), majorConstraints: empty(),
  workStyle: empty(), skillComfort: empty(), learningStyle: empty(), learningConstraints: empty(), environment: empty(),
  countries: empty(), countryReasons: empty(), excludedCountries: empty(), locationConstraints: empty(), schoolPreferences: empty(), targetInstitutions: empty(),
  riskLevel: empty(), alternatePathways: empty(), timeline: empty(), applicationReadiness: empty(), decisionConcerns: empty(),
})

export const hydrateProfile = (saved?: Partial<StudentProfile> | null): StudentProfile => {
  const fresh = createProfile()
  if (!saved) return fresh
  const hydrated = { ...fresh, ...saved }
  // Older sessions stored "unsure" in structured fields. Preserve the
  // answered/skipped metadata, but restore every runtime value shape.
  for (const field of arrayProfileFields) {
    if (!Array.isArray(hydrated[field].value)) {
      hydrated[field] = { ...hydrated[field], value: null } as never
    }
  }
  return hydrated
}

export const updateProfileField = <K extends ProfileField>(profile: StudentProfile, field: K, value: StudentProfile[K]['value'], status: FieldStatus = 'confirmed', evidence?: Partial<TrackedValue<unknown>>): StudentProfile => ({
  ...profile, [field]: { ...profile[field], value, status, updatedAt: new Date().toISOString(), ...evidence }, updatedAt: new Date().toISOString(),
})

const coreFields: ProfileField[] = [
  'grade','entryYear','curriculum','academicScore','subjects','academicTrend','englishTest','highlights',
  'budget','budgetScope','budgetFlexibility','scholarshipNeed','postStudyGoal','priorities','priorityTradeoffs',
  'majorStatus','majorInterests','proposedMajors','careerInterests','workStyle','skillComfort','learningStyle',
  'environment','countries','countryReasons','excludedCountries','riskLevel','timeline',
]
const criticalFieldsBase: ProfileField[] = ['grade','entryYear','curriculum','academicScore','subjects','academicTrend','englishTest','budget','budgetScope','budgetFlexibility','postStudyGoal','priorities','priorityTradeoffs','majorStatus','majorInterests','proposedMajors','careerInterests','skillComfort','countries','countryReasons','riskLevel','timeline']

export const applicableFields = (profile: StudentProfile): ProfileField[] => {
  const fields = questions
    .filter(question => !question.condition || question.condition(profile))
    .map(question => question.field)
  if (profile.majorInterests.value?.length) fields.push('proposedMajors')
  return [...new Set(fields)]
}

export const profileCoverage = (profile: StudentProfile): ProfileCoverage => {
  const readiness = reportReadiness(profile)
  const depthScore = applicableFields(profile).reduce((sum, key) => sum + (profile[key].status === 'confirmed' ? 1 : profile[key].status === 'inferred' ? .55 : 0), 0)
  return {
    coreAnswered: readiness.answered,
    coreRequired: readiness.required,
    corePercent: Math.round(readiness.answered / readiness.required * 100),
    depthAnswered: readiness.applicableAnswered,
    depthTotal: readiness.applicableRequired,
    depthPercent: Math.round(depthScore / Math.max(readiness.applicableRequired, 1) * 100),
  }
}

export const profileCompleteness = (profile: StudentProfile) => profileCoverage(profile).corePercent

export const isAnswered = (profile:StudentProfile,field:ProfileField) => profile[field].status !== 'unknown'
const hasConfirmedValue = (profile:StudentProfile,field:ProfileField) => {
  const tracked=profile[field]
  if(tracked.status!=='confirmed'||tracked.value===null||tracked.skipped)return false
  if(typeof tracked.value==='string'&&['unsure','unknown'].includes(tracked.value))return false
  if(Array.isArray(tracked.value)&&(!tracked.value.length||tracked.value.some(value=>value==='unsure')))return false
  return true
}

export const profileStage = (profile: StudentProfile) => {
  const earlyCourseFields:ProfileField[]=['Grade 9','Grade 10'].includes(profile.grade.value||'')
    ? ['nextCurriculum','activityCapacity','activityAccess',...(['IB','A-Level'].includes(profile.nextCurriculum.value||profile.curriculum.value||'')?['nextYearCourseOptions','nextYearCourseEvidence','courseWorkloadPreference'] as ProfileField[]:[])]
    : []
  const academic = ['grade','entryYear','curriculum','academicScore','subjects','academicTrend','courseRigor','subjectPerformance','subjectResults','assessmentConfidence','academicEvidence',...(profile.academicEvidence.value?.includes('teacher-comment')?['teacherAssessment' as ProfileField]:[]),'counselorAssessment','englishTest','englishDetails','highlights',...((profile.highlights.value || []).some(value=>!['building','unsure'].includes(value))?['activityEvidence' as ProfileField]:[]),'activityDetails',...earlyCourseFields,...(profile.curriculum.value==='AP / US High School'||profile.countries.value?.includes('United States')?['standardizedTests' as ProfileField,'testPlan' as ProfileField]:[])] as ProfileField[]
  const budget = ['residency','residencyStatus','budget','budgetScope','budgetFlexibility','fundingPlan','scholarshipNeed','postStudyGoal','priorities','priorityTradeoffs'] as ProfileField[]
  const major = ['majorStatus','majorInterests','careerInterests','majorConstraints','workStyle','skillComfort','learningStyle','learningConstraints',...(profile.majorStatus.value==='exploring'?['proposedMajors' as ProfileField]:[])] as ProfileField[]
  const preference = ['environment','countries','countryReasons','excludedCountries','locationConstraints','schoolPreferences','targetInstitutions','riskLevel','alternatePathways','timeline','applicationReadiness','decisionConcerns'] as ProfileField[]
  const done = (fields: ProfileField[]) => fields.every(field => isAnswered(profile,field))
  if (!done(academic)) return 'academic'
  if (!done(budget)) return 'budget'
  if (!done(major)) return 'major'
  if (!done(preference)) return 'preference'
  return 'ready'
}

export const criticalFields = ():ProfileField[] => criticalFieldsBase

export const reportReadiness = (profile:StudentProfile) => {
  const critical = criticalFields()
  const missingCritical = critical.filter(field => !hasConfirmedValue(profile,field))
  const applicable = applicableFields(profile)
  const missingApplicable = applicable.filter(field => !isAnswered(profile, field))
  const answered = coreFields.filter(field=>isAnswered(profile,field)).length
  const weakEvidence = applicable.filter(field=>profile[field].status==='inferred' || (profile[field].confidence ?? 1) < .65)
  const conflicts:string[]=[]
  const selected=profile.countries.value||[]; const excluded=profile.excludedCountries.value||[]
  if(selected.some(country=>excluded.includes(country))) conflicts.push('target_country_also_excluded')
  if(profile.budget.value && profile.budget.value.amount<=0) conflicts.push('invalid_budget')
  return {
    ready: missingCritical.length===0 && answered===coreFields.length && missingApplicable.length===0 && conflicts.length===0,
    answered,
    required:coreFields.length,
    applicableAnswered:applicable.length-missingApplicable.length,
    applicableRequired:applicable.length,
    missingCritical,
    missingApplicable,
    weakEvidence,
    conflicts,
  }
}
