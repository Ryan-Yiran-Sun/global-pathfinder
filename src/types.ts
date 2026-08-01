export type Locale = 'zh-CN' | 'zh-TW' | 'en'
export type ThemeMode = 'light' | 'dark' | 'system'
export type Currency = 'CNY' | 'USD' | 'GBP' | 'CAD' | 'AUD' | 'HKD' | 'SGD' | 'EUR' | 'CHF' | 'SEK' | 'NOK' | 'DKK' | 'BRL' | 'JPY' | 'AED'
export type FieldStatus = 'unknown' | 'inferred' | 'confirmed'
export type RiskLevel = 'ambitious' | 'balanced' | 'conservative'
export type PlanningStage = 'academic' | 'budget' | 'major' | 'preference' | 'ready'
export type QuestionKind = 'single' | 'multi' | 'number' | 'text'
export type ProfileField =
  | 'grade' | 'entryYear' | 'curriculum' | 'academicScore' | 'subjects' | 'englishTest'
  | 'academicTrend' | 'courseRigor' | 'subjectPerformance' | 'assessmentConfidence'
  | 'subjectResults'
  | 'standardizedTests' | 'testPlan' | 'englishDetails' | 'highlights' | 'activityEvidence' | 'activityDetails'
  | 'academicEvidence' | 'teacherAssessment' | 'nextYearCourseOptions' | 'courseWorkloadPreference'
  | 'nextCurriculum' | 'nextYearCourseEvidence' | 'evidenceDocuments' | 'counselorAssessment'
  | 'activityCapacity' | 'activityAccess'
  | 'residency' | 'residencyStatus' | 'budget' | 'budgetScope' | 'budgetFlexibility' | 'fundingPlan'
  | 'scholarshipNeed' | 'postStudyGoal' | 'priorities' | 'priorityTradeoffs'
  | 'majorStatus' | 'majorInterests' | 'proposedMajors' | 'careerInterests' | 'majorConstraints'
  | 'workStyle' | 'skillComfort' | 'learningStyle' | 'learningConstraints' | 'environment'
  | 'countries' | 'countryReasons' | 'excludedCountries' | 'locationConstraints' | 'schoolPreferences' | 'targetInstitutions'
  | 'riskLevel' | 'alternatePathways' | 'timeline' | 'applicationReadiness' | 'decisionConcerns'

export interface TrackedValue<T> {
  value: T | null
  status: FieldStatus
  updatedAt?: string
  rawEvidence?: string
  confidence?: number
  source?: 'choice' | 'free-text' | 'derived'
  skipped?: boolean
}
export interface Money { amount: number; currency: Currency; period: 'year' | 'total'; includesLiving: boolean; academicYear?: string }
export interface TestScore { name: string; overall?: number; reading?: number; writing?: number; listening?: number; speaking?: number; estimated?: boolean }
export interface SubjectResult {
  subject: string
  result: string
  scale?: string
  term?: string
  level?: string
  status: 'official' | 'predicted' | 'teacher-estimate' | 'self-reported'
  rawEvidence: string
  confidence: number
}
export type ActivityType = 'competition' | 'research' | 'summer-school' | 'internship' | 'leadership' | 'portfolio' | 'community' | 'sport' | 'other'
export interface ActivityEvidence {
  id: string
  type: ActivityType
  officialName: string
  organizer?: string
  scope?: 'international' | 'national' | 'regional' | 'school' | 'unknown'
  result?: string
  selectivity?: string
  duration?: string
  role?: string
  outputs: string[]
  subjectTags: string[]
  verificationUrl?: string
  checkedAt?: string
  rawEvidence: string
  confidence: number
}
export interface LocalEvidenceDocument {
  id: string
  name: string
  category: 'transcript' | 'teacher-assessment' | 'activity-record' | 'course-options' | 'other'
  mimeType: string
  size: number
  addedAt: string
  extractedText?: string
  parseStatus: 'text-extracted' | 'metadata-only'
}

export interface StudentProfile {
  id: string
  createdAt: string
  updatedAt: string
  grade: TrackedValue<string>
  entryYear: TrackedValue<number>
  curriculum: TrackedValue<string>
  academicScore: TrackedValue<string>
  subjects: TrackedValue<string[]>
  englishTest: TrackedValue<TestScore>
  academicTrend: TrackedValue<string>
  courseRigor: TrackedValue<string[]>
  subjectPerformance: TrackedValue<string>
  subjectResults: TrackedValue<SubjectResult[]>
  assessmentConfidence: TrackedValue<string>
  standardizedTests: TrackedValue<TestScore[]>
  testPlan: TrackedValue<string>
  englishDetails: TrackedValue<string>
  highlights: TrackedValue<string[]>
  activityEvidence: TrackedValue<ActivityEvidence[]>
  activityDetails: TrackedValue<string>
  academicEvidence: TrackedValue<string[]>
  evidenceDocuments: TrackedValue<LocalEvidenceDocument[]>
  teacherAssessment: TrackedValue<string>
  counselorAssessment: TrackedValue<string>
  nextCurriculum: TrackedValue<string>
  nextYearCourseOptions: TrackedValue<string[]>
  nextYearCourseEvidence: TrackedValue<string>
  courseWorkloadPreference: TrackedValue<string>
  activityCapacity: TrackedValue<string>
  activityAccess: TrackedValue<string[]>
  residency: TrackedValue<string>
  residencyStatus: TrackedValue<string>
  budget: TrackedValue<Money>
  budgetScope: TrackedValue<string>
  budgetFlexibility: TrackedValue<string>
  fundingPlan: TrackedValue<string[]>
  scholarshipNeed: TrackedValue<string>
  postStudyGoal: TrackedValue<string>
  priorities: TrackedValue<string[]>
  priorityTradeoffs: TrackedValue<string>
  majorStatus: TrackedValue<string>
  majorInterests: TrackedValue<string[]>
  proposedMajors: TrackedValue<string[]>
  careerInterests: TrackedValue<string[]>
  majorConstraints: TrackedValue<string[]>
  workStyle: TrackedValue<string>
  skillComfort: TrackedValue<string[]>
  learningStyle: TrackedValue<string[]>
  learningConstraints: TrackedValue<string[]>
  environment: TrackedValue<string[]>
  countries: TrackedValue<string[]>
  countryReasons: TrackedValue<string[]>
  excludedCountries: TrackedValue<string[]>
  locationConstraints: TrackedValue<string[]>
  schoolPreferences: TrackedValue<string[]>
  targetInstitutions: TrackedValue<string[]>
  riskLevel: TrackedValue<RiskLevel>
  alternatePathways: TrackedValue<string[]>
  timeline: TrackedValue<string>
  applicationReadiness: TrackedValue<string[]>
  decisionConcerns: TrackedValue<string[]>
}

export interface LocalizedText { 'zh-CN': string; 'zh-TW': string; en: string }
export interface Choice { id: string; label: LocalizedText; value: string }
export interface InterviewQuestion {
  id: string
  stage: PlanningStage
  field: ProfileField
  kind: QuestionKind
  prompt: LocalizedText
  context?: LocalizedText
  choices: Choice[]
  priority: number
  required?: boolean
  condition?: (profile: StudentProfile) => boolean
}

export interface ConversationMessage {
  id: string
  role: 'agent' | 'student'
  text: string
  createdAt: string
  questionId?: string
}

export type VerificationStatus = 'verified' | 'estimate' | 'needs-review'
export interface SchoolSource { label: string; url: string; checkedAt: string; scope: string }
export interface InstitutionIdentity {
  status: 'verified' | 'unresolved'
  registryName: string
  registryUrl: string
  officialHomepage?: string
  finalUrl?: string
  city?: string
  administrativeRegion?: string
  countryCode?: string
  rorId?: string
  openAlexId?: string
  checkedAt: string
  websiteStatus: 'reachable' | 'reachable-via-official-alternate' | 'unreachable' | 'not-checked'
  httpStatus?: number
  accessEvidence?: Array<{ url: string; role: 'homepage' | 'official-alternate'; status: 'reachable' | 'unreachable'; httpStatus?: number; checkedAt: string }>
  confidence: number
  note: string
}
export interface SchoolRecord {
  id: string
  name: string
  aliases: string[]
  country: string
  region: string
  city: string
  type: 'research' | 'comprehensive' | 'specialist' | 'applied'
  strengths: string[]
  curricula: string[]
  academicThreshold: string
  languageThreshold: string
  tuition: { min: number; max: number; currency: Currency; academicYear: string }
  living: { min: number; max: number; currency: Currency; academicYear: string }
  tags: string[]
  deadlines?: string
  source: SchoolSource
  verification: VerificationStatus
  institutionIdentity?: InstitutionIdentity
  programDataStatus?: 'verified' | 'partial' | 'not-verified'
  disclaimer: string
}

export interface MoneyRange {
  min: number
  max: number
  currency: Currency
  academicYear: string
  period: 'year' | 'total-program'
  verification: VerificationStatus
  source: SchoolSource
}

export interface ProgramRequirement {
  type: 'academic' | 'subject' | 'language' | 'portfolio' | 'other'
  label: string
  detail: string
  minimumOverall?: number
  minimumComponents?: Partial<Record<'reading' | 'writing' | 'listening' | 'speaking', number>>
  sourceUrl: string
}

export interface RankingEvidence {
  dimension: 'institution' | 'subject'
  publisher: string
  edition: string
  subject?: string
  rank?: number
  band?: string
  localRank?: number
  label: LocalizedText
  sourceUrl: string
  checkedAt: string
  confidence: number
  caveat: LocalizedText
}

export interface InstitutionRankingEvidence {
  id: string
  schoolId: string
  publisher: 'QS' | 'THE' | 'ARWU' | 'US News Global' | 'Leiden' | 'Other'
  rankingName: string
  editionYear: number
  publicationDate?: string
  dimension: 'overall' | 'subject' | 'employability' | 'sustainability' | 'regional' | 'national'
  subject?: string
  rankType: 'exact' | 'tied' | 'band' | 'not-ranked' | 'not-published'
  rank?: number
  band?: string
  score?: number
  countryRank?: number
  sourceUrl: string
  sourceName: string
  sourceInstitutionName: string
  sourceInstitutionUrl: string
  sourceEntityId?: string
  matchMethod: 'publisher-entity-exact' | 'publisher-entity-alias' | 'publisher-entity-manual'
  matchConfidence: number
  checkedAt: string
  accessMethod: 'direct-publisher-page' | 'publisher-download' | 'publisher-api' | 'institution-republication'
  confidence: number
  methodologyVersion?: string
  note: string
}

export interface InstitutionRankingCoverage {
  schoolId: string
  publisher: InstitutionRankingEvidence['publisher']
  rankingName: string
  targetYears: number[]
  verifiedYears: number[]
  status: 'complete' | 'partial' | 'not-started' | 'failed'
  checkedAt: string
  note: string
}

export interface ProgramFocus {
  id: 'communication-media' | 'digital-social' | 'journalism' | 'advertising-pr' | 'screen-production' | 'visual-communication' | 'interactive-media'
  officialLabel: string
  aliases: string[]
  strength: 'signature' | 'strong' | 'available' | 'adjacent'
  detail: LocalizedText
  url?: string
}

export interface UndergraduateProgramIdentity {
  id: string
  schoolId: string
  officialName: string
  degreeType: string
  subjectAreas: string[]
  programUrl: string
  sourceUrl: string
  sourceName: string
  checkedAt: string
  status: 'verified-identity' | 'unresolved'
  discoveryMethod: 'official-course-page' | 'official-course-catalog' | 'official-api'
  confidence: number
  note: string
  canonicalProgramKey?: string
  catalogAcademicYear?: string
  catalogSourceUrl?: string
  campus?: string
  teachingLanguage?: string[]
  attendanceMode?: 'full-time' | 'part-time' | 'both' | 'unknown'
  deliveryMode?: 'on-campus' | 'online' | 'hybrid' | 'unknown'
  currentStatus?: 'current' | 'future' | 'teach-out' | 'unknown'
}

export interface ProgramCatalogCoverage {
  schoolId: string
  catalogUrl: string
  catalogAcademicYear: string
  platform: string
  status: 'complete' | 'partial' | 'not-started' | 'failed'
  discoveredCount: number
  verifiedCount: number
  excludedCount: number
  checkedAt: string
  sourceUrls: string[]
  methodology: string
  note: string
  lifecycleStatus?: 'current' | 'merged' | 'closed' | 'non-degree-granting'
  successorSchoolId?: string
  successorName?: string
  lifecycleSourceUrl?: string
}

export interface ProgramDiscoverySummary {
  schoolId: string
  exactProgramCount: number
  sourceCount: number
  checkedAt: string
  status: 'discovery-only'
  note: string
}

export interface ProgramCostEvidence {
  id: string
  schoolId: string
  officialName: string
  programUrl: string
  canonicalProgramKey: string
  audience: 'international' | 'domestic' | 'both'
  status: 'verified-fixed' | 'verified-range' | 'verified-variable' | 'verified-indicative' | 'official-not-published' | 'not-applicable'
  currency?: Currency
  min?: number
  max?: number
  academicYear: string
  period: 'year' | 'semester' | 'total-program' | 'credit-point' | 'unit' | 'variable'
  standardStudyLoad?: string
  feeBasis: string
  rawStatement: string
  sourceUrl: string
  sourceName: string
  checkedAt: string
  accessMethod: 'direct-official-page' | 'official-api' | 'read-only-render-of-official-page' | 'reviewed-record'
  confidence: number
  nextReviewAt?: string
  note: string
}

export interface ProgramCostCoverage {
  schoolId: string
  status: 'complete' | 'partial' | 'not-started' | 'failed'
  catalogProgramCount: number
  evidenceCount: number
  fixedCount: number
  rangeCount: number
  variableCount: number
  indicativeCount?: number
  notPublishedCount: number
  excludedCount: number
  unresolvedCount: number
  checkedAt: string
  methodology: string
  note: string
}

export interface ProgramRequirementEvidence {
  id: string
  schoolId: string
  officialName: string
  programUrl: string
  canonicalProgramKey: string
  audience: 'international' | 'domestic' | 'both'
  curriculum?: string
  field: 'academic' | 'subject-prerequisites' | 'language' | 'portfolio-interview' | 'application-rounds'
  status: 'verified-applicable' | 'verified-not-applicable' | 'official-not-published'
  academicYear: string
  detail: string
  rawStatement: string
  sourceUrl: string
  sourceName: string
  checkedAt: string
  accessMethod: 'direct-official-page' | 'official-api' | 'read-only-render-of-official-page' | 'reviewed-record'
  confidence: number
  note: string
}

export interface ProgramRequirementCoverage {
  schoolId: string
  status: 'complete' | 'partial' | 'not-started' | 'failed'
  catalogProgramCount: number
  requiredFields: ProgramRequirementEvidence['field'][]
  applicableProgramCount: number
  notApplicableProgramCount: number
  evidenceCount: number
  unresolvedCount: number
  checkedAt: string
  methodology: string
  note: string
}

export interface ProgramRecord {
  id: string
  schoolId: string
  officialName: string
  localizedSummary: LocalizedText
  degreeLevel: 'undergraduate' | 'postgraduate'
  degreeType: string
  country: string
  city: string
  campus: string
  duration: string
  intake: string[]
  subjectAreas: string[]
  specializations: string[]
  focusProfiles: ProgramFocus[]
  reputation: { institution: RankingEvidence[]; subject: RankingEvidence[] }
  curriculumHighlights: LocalizedText[]
  learningFeatures: string[]
  careerOutcomes: string[]
  industryLinks: LocalizedText[]
  internship?: LocalizedText
  accreditation?: string[]
  portfolioRequired: boolean | 'varies'
  requiredSubjects: string[]
  academicSelectivity: number
  academicRequirements: ProgramRequirement[]
  languageRequirements: ProgramRequirement[]
  tuition: MoneyRange
  livingCost: MoneyRange
  applicationDeadline?: string
  programUrl: string
  admissionsUrl: string
  sourceCheckedAt: string
  verification: VerificationStatus
  confidence: number
  caveats: LocalizedText[]
}

export interface ExchangeRates {
  base: Currency
  rates: Record<Currency, number>
  updatedAt: string
  source: string
  sourceUrl: string
  status: 'live' | 'cached' | 'fallback'
}

export interface RecommendationFactor { label: string; impact: 'decisive' | 'strong' | 'supporting' | 'constraint' | 'unknown'; detail: string }
export interface PriorityFitItem { id: 'specialization' | 'subjectStrength' | 'institutionBrand' | 'learning' | 'career' | 'cost'; label: string; level: 'leading' | 'strong' | 'credible' | 'limited' | 'constraint'; detail: string }
export interface ActivitySystemAssessment {
  destination: string
  system: 'holistic' | 'subject-focused' | 'academic-led' | 'mixed' | 'program-specific' | 'route-specific'
  admissionRole: string
  scholarshipRole: string
  portfolioRole: string
  recommendedUse: string[]
  evidenceLimits: string
}
export interface ProgramRuntimeVerification {
  programId: string
  status: 'current' | 'changed' | 'unavailable' | 'not-refreshed'
  fetchedAt?: string
  sourceUrl: string
  httpStatus?: number
  fields: Partial<Record<'identity' | 'tuition' | 'language' | 'duration' | 'intake', 'confirmed' | 'changed' | 'not-detected'>>
  note: string
}
export interface SchoolRecommendation {
  school: SchoolRecord
  programRecord?: ProgramRecord
  tier: 'reach' | 'match' | 'safety'
  score: number
  reasons: string[]
  risks: string[]
  program: string
  factors: RecommendationFactor[]
  decisionHeadline: string
  priorityFit: PriorityFitItem[]
  specializationFit: { requested: string[]; matched: string[]; level: 'exact' | 'strong' | 'broad'; explanation: string }
  brandEvidence: string
  subjectStrengthEvidence: string
  activityLeverage: string
  eligibility: { academic: 'reach' | 'aligned' | 'comfortable' | 'uncertain'; english: 'met' | 'gap' | 'unverified'; portfolio: 'ready' | 'gap' | 'not-required' }
  whyAboveAlternatives: string
  whatChangesRank: string[]
  budgetStatus: 'within' | 'stretch' | 'over'
}
export interface ProgramExclusion {
  programId: string
  schoolName: string
  programName: string
  reason: string
  hardConstraint: boolean
}
export type RecommendationTier = 'reach' | 'match' | 'safety'
export type PreliminaryEvidenceField = 'identity' | 'academic' | 'subject-prerequisites' | 'language' | 'cost' | 'application-rounds'
export interface PreliminaryProgramAssessment {
  tier: RecommendationTier
  confidence: 'low' | 'medium'
  confidenceScore: number
  evidenceCoverage: {
    completed: number
    total: number
    fields: Record<PreliminaryEvidenceField, 'verified' | 'not-published' | 'missing'>
  }
  basis: string[]
  missing: string[]
}
export interface ResearchCandidate {
  school: SchoolRecord
  destination: string
  subjectDirection: string
  rationale: string
  nextCheck: string
  budgetSignal: 'likely-within' | 'needs-flexibility' | 'unknown'
  exactPrograms?: Array<Pick<UndergraduateProgramIdentity,'id'|'officialName'|'programUrl'|'degreeType'|'subjectAreas'> & { displayName?: string; costEvidence?: ProgramCostEvidence; fitScore?: number; fitReason?: string; preliminaryAssessment?: PreliminaryProgramAssessment }>
  catalogStatus?: ProgramCatalogCoverage['status']
  catalogCheckedAt?: string
  costCoverageStatus?: ProgramCostCoverage['status']
  institutionRankingEvidence?: string
  subjectRankingEvidence?: string
  selectionScore?: number
}
export interface CountryStrategy {
  country: string
  role: string
  rationale: string
  risks: string
  evidence: string[]
  /** Persisted at report generation time so restored reports do not lose catalog coverage counts. */
  verifiedProgramCount?: number
  fullyComparedProgramCount?: number
}
export interface TimelineItem {
  month: string
  priority: 'high' | 'medium' | 'low'
  title: string
  action: string
  schoolName?: string
  programName?: string
  taskType?: 'school-deadline' | 'testing' | 'academic-records' | 'recommendation' | 'writing' | 'portfolio' | 'finance' | 'exploration'
  deliverables?: string[]
  internalTarget?: string
  sourceUrl?: string
  checkedAt?: string
  evidenceStatus?: 'verified-date' | 'planning-window' | 'awaiting-publication'
  requirementChecks?: Array<{ field: 'academic' | 'subject-prerequisites' | 'language' | 'portfolio-interview' | 'application-rounds'; status: 'verified' | 'not-published' | 'missing'; detail: string; sourceUrl?: string; checkedAt?: string }>
}
export interface ApplicationPlanRow {
  country: string
  schoolName: string
  programName: string
  applicationRoute: string
  officialDeadline: string
  internalDeadline: string
  materials: string[]
  materialChecklist: Array<{
    id: 'academic-records' | 'testing' | 'activities' | 'recommendations' | 'writing' | 'portfolio-interview'
    label: string
    status: 'ready' | 'in-progress' | 'missing' | 'not-applicable'
    owner: 'student' | 'family' | 'counselor' | 'teacher' | 'shared'
    nextAction: string
  }>
  requirementChecks: NonNullable<TimelineItem['requirementChecks']>
  sourceUrl?: string
  checkedAt?: string
  evidenceStatus: 'verified-date' | 'awaiting-publication'
  officialMilestones: Array<{ date: string; label: string; sourceUrl?: string; checkedAt?: string }>
  executionSteps: Array<{
    phase: 'eligibility' | 'testing' | 'materials' | 'recommendations' | 'portfolio-interview' | 'submission'
    timing: string
    action: string
    basis: 'official-evidence' | 'internal-planning-window'
    owner?: 'student' | 'family' | 'counselor' | 'teacher' | 'shared'
  }>
}
export interface CoursePrerequisiteCheck {
  schoolName: string
  programName: string
  status: 'verified' | 'not-published' | 'missing-evidence'
  detail: string
  sourceUrl?: string
  checkedAt?: string
}
export interface CourseDecision {
  course: string
  verdict: 'protects-options' | 'recommended' | 'conditional' | 'avoid-overload'
  reason: string
  evidenceUsed: string[]
}
export interface CourseSelectionAdvice { curriculum: 'IB' | 'A-Level' | 'Other'; recommended: string[]; avoid: string[]; rationale: string[]; questionsToResolve: string[]; prerequisiteChecks: CoursePrerequisiteCheck[]; courseDecisions: CourseDecision[] }
export interface GradeSpecificPlan {
  mode: 'early-exploration' | 'application-execution'
  headline: string
  objective: string
  inputsUsed: string[]
  counselorChecks: string[]
  evidenceAudit: StudentEvidenceAuditItem[]
  nextDecisionGate: string
}
export interface StudentEvidenceAuditItem {
  area: 'academic' | 'subject-fit' | 'activities' | 'school-context' | 'constraints'
  status: 'strong' | 'usable' | 'weak' | 'missing'
  evidence: string
  planningImpact: string
  nextAction: string
  destinationEffects?: Array<{ destination: string; effect: string }>
}
export interface DevelopmentOpportunity {
  id: string
  category: 'competition' | 'summer-program' | 'community-project'
  name: string
  fit: string
  why: string
  eligibility: string
  timing: string
  sourceUrl: string
  checkedAt: string
  evidenceBoundary: string
  planningRole?: 'subject-depth' | 'subject-exploration' | 'external-assessment' | 'community-impact'
  expectedEvidence?: string
  accessNotes?: string
  gradeFit?: Array<'Grade 9' | 'Grade 10'>
  costSignal?: 'free-or-local' | 'variable' | 'high'
  commitment?: 'short' | 'term' | 'multi-month'
  fitScore?: number
  fitReasons?: string[]
  recommendedWindow?: string
  firstDeliverable?: string
  admissionsUse?: Array<{ system: 'United States' | 'United Kingdom' | 'Singapore' | 'Japan' | 'Australia / Hong Kong / Canada' | 'General'; role: string }>
}
export interface ReportReadiness {
  ready: boolean
  answered: number
  required: number
  applicableAnswered: number
  applicableRequired: number
  missingCritical: ProfileField[]
  missingApplicable: ProfileField[]
  weakEvidence: ProfileField[]
  conflicts: string[]
}
export interface ProfileCoverage {
  coreAnswered: number
  coreRequired: number
  corePercent: number
  depthAnswered: number
  depthTotal: number
  depthPercent: number
}
export interface PlanningReport {
  id: string
  isSample?: boolean
  createdAt: string
  profile: StudentProfile
  locale: Locale
  title: string
  diagnosis: { position: string; summary: string; strengths: string[]; risks: string[]; unknowns: string[] }
  decisionSummary: { headline: string; priorityLens: string; portfolioLogic: string; decisiveEvidence: string[] }
  countryStrategy: CountryStrategy[]
  recommendations: SchoolRecommendation[]
  researchCandidates?: ResearchCandidate[]
  activityStrategy: ActivitySystemAssessment[]
  runtimeVerification: ProgramRuntimeVerification[]
  exchangeRates?: ExchangeRates
  programAudit: ProgramExclusion[]
  dataGaps: string[]
  timeline: TimelineItem[]
  applicationPlan: ApplicationPlanRow[]
  gradeSpecificPlan: GradeSpecificPlan
  courseSelectionAdvice?: CourseSelectionAdvice
  developmentOpportunities?: DevelopmentOpportunity[]
  readiness: ReportReadiness
  markdown: string
}

export interface Settings {
  locale: Locale
  theme: ThemeMode
  currency: Currency
  provider: 'local' | 'codebuddy' | 'openai-compatible'
  providerEndpoint: string
  providerKey: string
  providerModel: string
}

declare global {
  interface Window {
    pathfinderDesktop?: { exportPdf: (name?: string) => Promise<{ canceled: boolean; filePath?: string }>; openExternal: (url: string) => Promise<void>; fetchRates: () => Promise<{ date:string; rates:Record<Currency,number> }>; fetchOfficialSource: (url:string) => Promise<{url:string;status:number;fetchedAt:string;text:string;lastModified?:string;etag?:string}>; readEvidenceAsset: (path:string) => Promise<string>; platform: string }
  }
}
