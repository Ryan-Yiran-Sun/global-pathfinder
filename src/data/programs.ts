import type { LocalizedText, ProgramFocus, ProgramRecord, RankingEvidence, SchoolRecord } from '../types'
import { reviewedSchools } from './schools'

const checkedAt = '2026-07-23'
const l = (cn: string, tw: string, en: string): LocalizedText => ({ 'zh-CN': cn, 'zh-TW': tw, en })
const source = (label: string, url: string, scope: string) => ({ label, url, checkedAt, scope })
const living = (min: number, max: number, url: string) => ({
  min, max, currency: 'AUD' as const, academicYear: '2026 planning estimate', period: 'year' as const,
  verification: 'estimate' as const,
  source: source('Australian Government Study Australia cost guidance', url, 'Planning range only; personal housing and lifestyle costs vary.'),
})
const english65 = (url: string) => [{
  type: 'language' as const, label: 'IELTS Academic', detail: 'Overall 6.5; no component below 6.0.', minimumOverall: 6.5,
  minimumComponents: { reading: 6, writing: 6, listening: 6, speaking: 6 }, sourceUrl: url,
}]
const rank = (dimension: RankingEvidence['dimension'], publisher: string, edition: string, label: LocalizedText, sourceUrl: string, options: Partial<RankingEvidence> = {}): RankingEvidence => ({
  dimension, publisher, edition, label, sourceUrl, checkedAt, confidence: .9,
  caveat: l('排名是声誉与研究等指标的外部信号，不等于本科教学质量或个人录取概率。', '排名是聲譽與研究等指標的外部信號，不等於本科教學質量或個人錄取機率。', 'Rankings are external reputation/research signals, not undergraduate teaching quality or an individual admission probability.'),
  ...options,
})
const focus = (id: ProgramFocus['id'], officialLabel: string, aliases: string[], strength: ProgramFocus['strength'], detail: LocalizedText, url?: string): ProgramFocus => ({ id, officialLabel, aliases, strength, detail, url })
const qsSubjectUrl = 'https://www.topuniversities.com/university-subject-rankings/communication-media-studies'
const reputationBySchool: Record<string, ProgramRecord['reputation']> = {
  qut: {
    institution: [rank('institution', 'QS', 'World University Rankings 2027', l('综合大学信号：QS 2027 全球 #240', '綜合大學信號：QS 2027 全球 #240', 'Institution signal: QS 2027 world #240'), 'https://www.topuniversities.com/universities/queensland-university-technology-qut', { rank: 240, confidence: .88 })],
    subject: [rank('subject', 'QS', 'World University Rankings by Subject 2026', l('Media and Communication：澳洲第 1、全球并列第 19', 'Media and Communication：澳洲第 1、全球並列第 19', 'Media and Communication: #1 in Australia, =19 globally'), 'https://www.qut.edu.au/study/communication', { subject: 'Communication & Media Studies', rank: 19, localRank: 1, confidence: .98 })],
  },
  rmit: {
    institution: [rank('institution', 'QS', 'World University Rankings 2027', l('综合大学信号：QS 2027 全球并列 #119、澳洲第 10', '綜合大學信號：QS 2027 全球並列 #119、澳洲第 10', 'Institution signal: QS 2027 =119 globally, #10 in Australia'), 'https://www.rmit.edu.au/about/reputation-and-rankings', { rank: 119, localRank: 10, confidence: .98 })],
    subject: [rank('subject', 'QS', 'World University Rankings by Subject 2026', l('Communication & Media Studies：全球 51–100 档', 'Communication & Media Studies：全球 51–100 檔', 'Communication & Media Studies: global 51–100 band'), 'https://www.rmit.edu.au/about/reputation-and-rankings', { subject: 'Communication & Media Studies', band: '51-100', confidence: .95 })],
  },
  uts: {
    institution: [rank('institution', 'QS', 'World University Rankings 2027', l('综合品牌采用 UTS 官方排名页作为当前核验入口', '綜合品牌採用 UTS 官方排名頁作為目前核驗入口', 'Institution brand uses the current UTS official rankings page as the verified entry point'), 'https://www.uts.edu.au/about/why-uts/ratings-and-rankings', { confidence: .84 })],
    subject: [rank('subject', 'QS', 'World University Rankings by Subject 2026', l('学科排名存在官方 2026 入口；当前记录不推断未在页面中明确显示的名次', '學科排名存在官方 2026 入口；目前記錄不推斷未在頁面中明確顯示的名次', 'An official 2026 subject-ranking entry exists; no unseen rank is inferred'), 'https://www.uts.edu.au/about/why-uts/ratings-and-rankings', { subject: 'Communication & Media Studies', confidence: .76 })],
  },
  deakin: {
    institution: [rank('institution', 'Deakin University', 'Current official rankings page', l('综合品牌以 Deakin 官方排名入口为证据，未在本地写入无法复核的精确名次', '綜合品牌以 Deakin 官方排名入口為證據，未在本地寫入無法複核的精確名次', 'Institution brand is sourced to Deakin’s official rankings page; no unverified exact rank is stored'), 'https://www.deakin.edu.au/about-deakin/why-deakin/our-university-rankings', { confidence: .75 })],
    subject: [],
  },
  macquarie: {
    institution: [rank('institution', 'QS', 'World University Rankings 2027', l('综合大学信号：QS 2027 全球 #126、澳洲第 11', '綜合大學信號：QS 2027 全球 #126、澳洲第 11', 'Institution signal: QS 2027 world #126, #11 in Australia'), 'https://www.mq.edu.au/about/about-the-university/mq-story/at-a-glance/reputation-and-rankings', { rank: 126, localRank: 11, confidence: .98 })],
    subject: [rank('subject', 'QS', 'World University Rankings by Subject 2026', l('Communication & Media Studies 以 QS 2026 排名入口为准；当前不写入未明确核验的名次', 'Communication & Media Studies 以 QS 2026 排名入口為準；目前不寫入未明確核驗的名次', 'Communication & Media Studies uses the QS 2026 ranking entry; no unverified rank is inserted'), qsSubjectUrl, { subject: 'Communication & Media Studies', confidence: .72 })],
  },
  melbourne: {
    institution: [rank('institution', 'QS', 'World University Rankings 2026', l('综合大学信号：QS 2026 全球并列 #22', '綜合大學信號：QS 2026 全球並列 #22', 'Institution signal: QS 2026 =22 globally'), 'https://www.topuniversities.com/universities/university-melbourne', { rank: 22, confidence: .98 })],
    subject: [rank('subject', 'QS', 'World University Rankings by Subject 2026', l('官方学位页显示 Arts and Humanities 澳洲第 1；这是宽学科背景，不是传媒细分名次', '官方學位頁顯示 Arts and Humanities 澳洲第 1；這是寬學科背景，不是傳媒細分名次', 'The official degree page shows Arts and Humanities #1 in Australia; this is broad-field context, not a communication-specific rank'), 'https://study.unimelb.edu.au/find/courses/undergraduate/bachelor-of-arts/', { subject: 'Arts and Humanities (broad field)', localRank: 1, confidence: .96 })],
  },
}

export const reviewedPrograms: ProgramRecord[] = [
  {
    id: 'melbourne-ba-media-communications', schoolId: 'melbourne', officialName: 'Bachelor of Arts — Media and Communications major',
    localizedSummary: l('这不是独立的“传媒本科”，而是墨尔本大学 Bachelor of Arts 中的 Media and Communications 主修，聚焦媒体产业、新传播技术及其对政治、社会和文化的影响。', '這不是獨立的「傳媒本科」，而是墨爾本大學 Bachelor of Arts 中的 Media and Communications 主修，聚焦媒體產業、新傳播技術及其對政治、社會和文化的影響。', 'This is not a standalone media bachelor: it is the Media and Communications major within the Bachelor of Arts, focused on media industries, communication technologies and their political, social and cultural effects.'),
    degreeLevel: 'undergraduate', degreeType: 'Bachelor of Arts', country: 'Australia', city: 'Melbourne', campus: 'Parkville', duration: '3 years full-time', intake: ['March', 'July'],
    subjectAreas: ['communication', 'media', 'media studies', 'creative', 'humanities', 'social'], specializations: ['media and communications', 'media industries', 'communication technologies', 'media politics', 'media culture'],
    focusProfiles: [focus('communication-media','Media and Communications',['communication','media studies','media industries'],'signature',l('官方主修直接研究媒体产业、传播技术与社会文化影响，偏研究与批判分析。', '官方主修直接研究媒體產業、傳播技術與社會文化影響，偏研究與批判分析。', 'The official major directly studies media industries, communication technologies and social-cultural impact, with a more analytical and critical orientation.'),'https://study.unimelb.edu.au/find/courses/major/media-and-communications/')],
    reputation: reputationBySchool.melbourne,
    curriculumHighlights: [l('媒体产业的关键变化、新传播技术与全球媒体环境', '媒體產業的關鍵變化、新傳播技術與全球媒體環境', 'Key developments in media industries, new communication technologies and global media contexts'), l('分析媒体对政治、社会与文化的影响，并通过 BA 结构保留跨学科选课', '分析媒體對政治、社會與文化的影響，並透過 BA 結構保留跨學科選課', 'Analysis of media impacts on politics, society and culture, with interdisciplinary breadth through the BA structure')],
    learningFeatures: ['theory', 'research', 'flexible', 'internship', 'urban'], careerOutcomes: ['communications adviser', 'media researcher', 'content strategist', 'policy and cultural-sector roles', 'publishing and media professional'],
    industryLinks: [l('Bachelor of Arts 官方页列出实习、志愿服务、田野工作和学科实习等职业准备机会；不代表该主修自动分配岗位。', 'Bachelor of Arts 官方頁列出實習、志願服務、田野工作和學科實習等職業準備機會；不代表該主修自動分配崗位。', 'The official Bachelor of Arts page lists internships, volunteering, fieldwork and discipline-specific placements; this does not mean the major automatically allocates a placement.')],
    internship: l('可通过 Bachelor of Arts 的学生经验与学科实习路径获取实践，具体科目、名额与申请条件需当年核对。', '可透過 Bachelor of Arts 的學生經驗與學科實習路徑獲取實踐，具體科目、名額與申請條件需當年核對。', 'Practical experience can be pursued through Bachelor of Arts student-experience and discipline-placement routes; units, places and eligibility vary by year.'),
    portfolioRequired: false, requiredSubjects: [], academicSelectivity: 2.05,
    academicRequirements: [{ type: 'academic', label: '2026 international entry-score guide', detail: 'The international Bachelor of Arts view displays an entry-score guide of 83.00; qualification-specific equivalencies and selection remain applicant-specific.', sourceUrl: 'https://study.unimelb.edu.au/find/courses/undergraduate/bachelor-of-arts/entry-requirements/' }],
    languageRequirements: english65('https://study.unimelb.edu.au/find/courses/undergraduate/bachelor-of-arts/entry-requirements/'),
    tuition: { min: 38004, max: 56252, currency: 'AUD', academicYear: '2026 indicative first-year range', period: 'year', verification: 'verified', source: source('University of Melbourne Bachelor of Arts international fees', 'https://study.unimelb.edu.au/find/courses/undergraduate/bachelor-of-arts/fees/', 'International 2026 indicative first-year fee range shown as AUD 38,004–56,252; actual tuition depends on enrolled subjects.') },
    livingCost: living(25000, 34000, 'https://www.studyaustralia.gov.au/en/life-in-australia/living-and-education-costs'),
    applicationDeadline: 'Check the Bachelor of Arts international key dates for the intended March or July intake.', programUrl: 'https://study.unimelb.edu.au/find/courses/major/media-and-communications/', admissionsUrl: 'https://study.unimelb.edu.au/how-to-apply/undergraduate-study/international-applications', sourceCheckedAt: checkedAt, verification: 'verified', confidence: .97,
    caveats: [l('该路径的学位名称是 Bachelor of Arts，Media and Communications 是主修；申请、学费和入学要求首先按 BA 层级管理。', '該路徑的學位名稱是 Bachelor of Arts，Media and Communications 是主修；申請、學費和入學要求首先按 BA 層級管理。', 'The award is Bachelor of Arts and Media and Communications is the major; application, fee and entry rules are administered at BA level.')],
  },
  {
    id: 'qut-communication-media-industries', schoolId: 'qut', officialName: 'Bachelor of Communication (Media and Communication Industries)',
    localizedSummary: l('聚焦数字平台、媒体产业、受众分析与传播策略，并以行业问题顶点项目验证研究与提案能力。', '聚焦數位平台、媒體產業、受眾分析與傳播策略，並以行業問題頂點項目驗證研究與提案能力。', 'Explores digital platforms, media industries, audience analysis and communication strategy, culminating in an industry-facing capstone.'),
    degreeLevel: 'undergraduate', degreeType: 'Bachelor of Communication', country: 'Australia', city: 'Brisbane', campus: 'Kelvin Grove', duration: '3 years full-time', intake: ['February', 'July'],
    subjectAreas: ['communication', 'media', 'digital-media', 'creative'], specializations: ['media industries', 'digital platforms', 'audience analytics', 'social media strategy', 'journalism', 'screen industries', 'promotional communication'],
    focusProfiles: [focus('communication-media','Media and Communication Industries',['communication','media industries','media studies'],'signature',l('项目主线直接覆盖媒体产业、平台、受众与传播策略。','項目主線直接覆蓋媒體產業、平台、受眾與傳播策略。','The degree directly centres media industries, platforms, audiences and communication strategy.'),'https://www.qut.edu.au/courses/bachelor-of-communication-media-and-communication-industries?international'),focus('digital-social','Digital platforms and social media strategy',['digital media','social media','audience analytics'],'strong',l('数字平台、互联网与数据、受众分析构成明确课程证据。','數位平台、互聯網與數據、受眾分析構成明確課程證據。','Digital platforms, internet/data and audience analysis form a clear curriculum strand.')),focus('journalism','Journalism exposure',['journalism'],'available',l('新闻方向出现在课程与行业接触中，但不是该项目唯一主轴。','新聞方向出現在課程與行業接觸中，但不是該項目唯一主軸。','Journalism appears in study and industry exposure but is not the sole program axis.'))],
    reputation: reputationBySchool.qut,
    curriculumHighlights: [l('媒体产业、互联网与数据、受众分析、数字平台与传播伦理', '媒體產業、互聯網與數據、受眾分析、數位平台與傳播倫理', 'Media industries, internet and data, audience analysis, digital platforms and communication ethics'), l('毕业年研究真实媒体行业问题并完成专业视频提案', '畢業年研究真實媒體行業問題並完成專業影片提案', 'Final-year research into a live media-industry challenge and professional video pitch')],
    learningFeatures: ['project', 'industry', 'internship', 'flexible', 'urban', 'research'], careerOutcomes: ['digital communication specialist', 'content producer', 'audience researcher', 'media adviser', 'social media manager'],
    industryLinks: [l('官网列举的过往实习/行业接触包括 Nine News、Network Ten、Metro Arts 与 Queensland Writers Centre。', '官網列舉的過往實習／行業接觸包括 Nine News、Network Ten、Metro Arts 與 Queensland Writers Centre。', 'The official page cites past placements including Nine News, Network Ten, Metro Arts and Queensland Writers Centre.')],
    internship: l('可通过选修、实习、WIL 与国际研学积累行业经验；具体名额与安排需按学年确认。', '可透過選修、實習、WIL 與國際研學累積行業經驗；具體名額與安排需按學年確認。', 'Internship, WIL and international-study options are available; availability must be confirmed for the intake.'),
    portfolioRequired: false, requiredSubjects: ['English or equivalent assumed knowledge'], academicSelectivity: 1.15,
    academicRequirements: [{ type: 'academic', label: 'Selection rank reference', detail: 'Domestic ATAR/selection-rank threshold displayed as 70.00 for Semester 1, 2026; international qualifications are assessed by country.', sourceUrl: 'https://www.qut.edu.au/courses/bachelor-of-communication-media-and-communication-industries?international#requirements' }],
    languageRequirements: english65('https://www.qut.edu.au/courses/bachelor-of-communication-media-and-communication-industries?international#requirements'),
    tuition: { min: 41600, max: 41600, currency: 'AUD', academicYear: '2027', period: 'year', verification: 'verified', source: source('QUT official course fees', 'https://www.qut.edu.au/courses/bachelor-of-communication-media-and-communication-industries?international#fees', 'International full-time tuition shown as AUD 41,600 for 2027.') },
    livingCost: living(22000, 30000, 'https://www.studyaustralia.gov.au/en/life-in-australia/living-and-education-costs'),
    applicationDeadline: 'Varies by applicant route and intake; verify in the international application portal.', programUrl: 'https://www.qut.edu.au/courses/bachelor-of-communication-media-and-communication-industries?international', admissionsUrl: 'https://www.qut.edu.au/study/applying/international-applying', sourceCheckedAt: checkedAt, verification: 'verified', confidence: .96,
    caveats: [l('国际学历门槛按申请人完成的课程与国家逐项评估，不能直接用澳洲 ATAR 代替。', '國際學歷門檻按申請人完成的課程與國家逐項評估，不能直接用澳洲 ATAR 代替。', 'International qualification thresholds are country-specific; the domestic ATAR reference is not a direct conversion.')],
  },
  {
    id: 'uts-communication-digital-social-media', schoolId: 'uts', officialName: 'Bachelor of Communication in Digital and Social Media',
    localizedSummary: l('把传播基础与数字受众、媒体指标、UX 研究、创意编程和原型设计结合，适合希望连接内容、平台与技术的学生。', '把傳播基礎與數位受眾、媒體指標、UX 研究、創意編程和原型設計結合，適合希望連接內容、平台與技術的學生。', 'Combines communication foundations with digital audiences, media metrics, UX research, creative coding and prototyping.'),
    degreeLevel: 'undergraduate', degreeType: 'Bachelor of Communication', country: 'Australia', city: 'Sydney', campus: 'UTS City campus', duration: '3 years full-time', intake: ['Autumn', 'Spring'],
    subjectAreas: ['communication', 'media', 'digital-media', 'social-media', 'creative', 'computing'], specializations: ['digital media industries', 'social media', 'audience metrics', 'UX research', 'creative coding'],
    focusProfiles: [focus('digital-social','Digital and Social Media',['digital media','social media','audience metrics'],'signature',l('专业名称和核心课程都直接指向数字与社交媒体。','專業名稱和核心課程都直接指向數位與社交媒體。','Both the official degree title and core curriculum directly target digital and social media.')),focus('interactive-media','UX research and creative coding',['interactive media','UX','creative coding'],'strong',l('UX 研究、创意编程与原型设计形成内容与技术交叉路径。','UX 研究、創意編程與原型設計形成內容與技術交叉路徑。','UX research, creative coding and prototyping create a content-technology pathway.')),focus('communication-media','Communication foundations',['communication','media industries'],'strong',l('传播理论与数字媒体产业提供宽口径传播基础。','傳播理論與數位媒體產業提供寬口徑傳播基礎。','Communication theory and digital-media industries provide a broad foundation.'))],
    reputation: reputationBySchool.uts,
    curriculumHighlights: [l('传播与社会、传播技术、数字媒体产业、数字受众与媒体指标', '傳播與社會、傳播技術、數位媒體產業、數位受眾與媒體指標', 'Communication and society, communication technology, digital media industries, audiences and metrics'), l('UX 研究、创意编程、设计原型与数字创新', 'UX 研究、創意編程、設計原型與數位創新', 'UX research, creative coding, design prototyping and digital innovation')],
    learningFeatures: ['project', 'industry', 'internship', 'urban', 'flexible', 'technology'], careerOutcomes: ['social media strategist', 'digital producer', 'UX researcher', 'audience analyst', 'digital communication specialist'],
    industryLinks: [l('官网确认课程可通过选修加入行业实习，并强调产业连接；具体合作单位需在当年课程安排中核验。', '官網確認課程可透過選修加入行業實習，並強調產業連結；具體合作單位需在當年課程安排中核驗。', 'The official page confirms an industry-based internship can be taken as an elective and highlights industry connections.')],
    internship: l('可选行业实习，不应假设所有学生自动获得岗位。', '可選行業實習，不應假設所有學生自動獲得崗位。', 'An industry-based internship is optional; placement is not assumed or guaranteed.'),
    portfolioRequired: false, requiredSubjects: [], academicSelectivity: 1.25,
    academicRequirements: [{ type: 'academic', label: 'International admission', detail: 'International applicants must meet qualification-specific admission requirements; the page links to current admissions guidance.', sourceUrl: 'https://www.uts.edu.au/courses/bachelor-of-communication-in-digital-and-social-media#admissions' }],
    languageRequirements: english65('https://www.uts.edu.au/for-students/international/essential-information/english-language-requirements'),
    tuition: { min: 45905, max: 45905, currency: 'AUD', academicYear: '2026 equivalent', period: 'year', verification: 'estimate', source: source('UTS official course page', 'https://www.uts.edu.au/courses/bachelor-of-communication-in-digital-and-social-media', 'Official page shows AUD 137,715 indicative total international tuition; annual figure is total divided by the stated three-year duration.') },
    livingCost: living(26000, 34000, 'https://www.studyaustralia.gov.au/en/life-in-australia/living-and-education-costs'),
    applicationDeadline: 'See UTS important dates for the selected session and applicant route.', programUrl: 'https://www.uts.edu.au/courses/bachelor-of-communication-in-digital-and-social-media', admissionsUrl: 'https://www.uts.edu.au/for-students/admissions-entry/how-to-apply/international-applicants', sourceCheckedAt: checkedAt, verification: 'verified', confidence: .92,
    caveats: [l('年度学费由官网三年总学费等分，仅用于预算比较；实际按学分和年度调整。', '年度學費由官網三年總學費等分，僅用於預算比較；實際按學分和年度調整。', 'Annual tuition is derived from the official three-year total for comparison; actual charges vary by load and year.')],
  },
  {
    id: 'rmit-bachelor-media', schoolId: 'rmit', officialName: 'Bachelor of Media',
    localizedSummary: l('以工作室制连接影视、广播、播客、社交与互动媒体制作，同时保留媒体历史、理论与文化分析。', '以工作室制連接影視、廣播、播客、社交與互動媒體製作，同時保留媒體歷史、理論與文化分析。', 'A studio-based degree spanning film, television, radio, podcasts, social and interactive media alongside critical media analysis.'),
    degreeLevel: 'undergraduate', degreeType: 'Bachelor of Media', country: 'Australia', city: 'Melbourne', campus: 'Melbourne City', duration: '3 years full-time or 2.5 years accelerated', intake: ['February', 'July'],
    subjectAreas: ['media', 'communication', 'creative', 'screen-media', 'digital-media'], specializations: ['cinema studies', 'pop culture', 'film and video', 'radio and podcasting', 'social and interactive media'],
    focusProfiles: [focus('screen-production','Film, video, radio and podcast production',['screen','film','television','broadcast','podcast','media production'],'signature',l('工作室制制作、录音录像、剪辑、广播和跨平台创作是项目核心。','工作室製作、錄音錄影、剪輯、廣播和跨平台創作是項目核心。','Studio production, recording, editing, broadcast and cross-platform making are central.')),focus('interactive-media','Social and interactive media',['interactive media','social media'],'strong',l('社交与互动媒体是明确方向，但数字分析和 UX 不是主要课程标签。','社交與互動媒體是明確方向，但數位分析和 UX 不是主要課程標籤。','Social and interactive media is explicit, though analytics and UX are not the main framing.')),focus('communication-media','Media studies and culture',['media studies','communication'],'strong',l('制作训练与媒体历史、理论、文化分析并重。','製作訓練與媒體歷史、理論、文化分析並重。','Production is balanced with media history, theory and cultural analysis.'))],
    reputation: reputationBySchool.rmit,
    curriculumHighlights: [l('剧本、声音与影像录制、剪辑、广播和跨平台内容制作', '劇本、聲音與影像錄製、剪輯、廣播和跨平台內容製作', 'Scripting, sound and image recording, editing, broadcasting and cross-platform production'), l('工作室创作与媒体历史、理论、文化和伦理分析并重', '工作室創作與媒體歷史、理論、文化和倫理分析並重', 'Studio production integrated with historical, theoretical, cultural and ethical media analysis')],
    learningFeatures: ['project', 'studio', 'industry', 'internship', 'urban', 'small'], careerOutcomes: ['producer', 'content creator', 'media strategist', 'editor', 'screenwriter', 'social media producer'],
    industryLinks: [l('官网列举 Channel 31、3RRR、ABC、SBS、Network 10/9/7、ACMI 与 Melbourne International Film Festival 等合作或实习案例。', '官網列舉 Channel 31、3RRR、ABC、SBS、Network 10/9/7、ACMI 與 Melbourne International Film Festival 等合作或實習案例。', 'The official page cites collaborations or attachments with Channel 31, 3RRR, ABC, SBS, Networks 10/9/7, ACMI and MIFF.')],
    internship: l('包含 40–120 小时专业工作实习/行业项目机会，具体安排以课程当年开放为准。', '包含 40–120 小時專業工作實習／行業項目機會，具體安排以課程當年開放為準。', 'Includes opportunities for a 40–120 hour professional work attachment and industry-linked projects, subject to availability.'),
    portfolioRequired: false, requiredSubjects: [], academicSelectivity: 1.05,
    academicRequirements: [{ type: 'academic', label: 'Academic eligibility', detail: 'Recognised secondary qualification; the international route states no prerequisite subjects for this qualification.', sourceUrl: 'https://www.rmit.edu.au/study-with-us/levels-of-study/undergraduate-study/bachelor-degrees/bachelor-of-media-bp221#admissions' }],
    languageRequirements: english65('https://www.rmit.edu.au/study-with-us/levels-of-study/undergraduate-study/bachelor-degrees/bachelor-of-media-bp221#admissions'),
    tuition: { min: 43200, max: 43200, currency: 'AUD', academicYear: '2027', period: 'year', verification: 'verified', source: source('RMIT official program page', 'https://www.rmit.edu.au/study-with-us/levels-of-study/undergraduate-study/bachelor-degrees/bachelor-of-media-bp221', 'International tuition shown as AUD 43,200 annual for 2027.') },
    livingCost: living(25000, 33000, 'https://www.studyaustralia.gov.au/en/life-in-australia/living-and-education-costs'),
    applicationDeadline: 'Check the international application calendar for the February or July intake.', programUrl: 'https://www.rmit.edu.au/study-with-us/levels-of-study/undergraduate-study/bachelor-degrees/bachelor-of-media-bp221', admissionsUrl: 'https://www.rmit.edu.au/study-with-us/international-students/apply-to-rmit-international-students', sourceCheckedAt: checkedAt, verification: 'verified', confidence: .96,
    caveats: [l('官网仍显示旧课程名称 Bachelor of Communication (Media) 的计划记录；申请时需确认入学年份对应的现行课程代码与名称。', '官網仍顯示舊課程名稱 Bachelor of Communication (Media) 的計劃記錄；申請時需確認入學年份對應的現行課程代碼與名稱。', 'The page still references a legacy Bachelor of Communication (Media) plan; confirm the current course code/name for the intended intake.')],
  },
  {
    id: 'deakin-bachelor-communication', schoolId: 'deakin', officialName: 'Bachelor of Communication',
    localizedSummary: l('可在广告、数字与社交媒体、新闻或公关中选择主修，并通过就业力课程和行业实习把内容能力转成职业证据。', '可在廣告、數位與社交媒體、新聞或公關中選擇主修，並透過就業力課程和行業實習把內容能力轉成職業證據。', 'Offers majors in advertising, digital and social media, journalism or public relations, backed by employability units and internship options.'),
    degreeLevel: 'undergraduate', degreeType: 'Bachelor of Communication', country: 'Australia', city: 'Melbourne / Geelong', campus: 'Burwood or Waurn Ponds', duration: '3 years full-time', intake: ['March', 'July', 'November'],
    subjectAreas: ['communication', 'media', 'digital-media', 'journalism', 'public-relations', 'creative'], specializations: ['advertising', 'digital and social media', 'journalism', 'public relations'],
    focusProfiles: [focus('advertising-pr','Advertising / Public Relations majors',['advertising','public relations','PR'],'signature',l('广告与公关均为可选择的正式主修。','廣告與公關均為可選擇的正式主修。','Advertising and public relations are both formal majors.')),focus('journalism','Journalism major',['journalism'],'signature',l('新闻学是正式主修，并可连接实习和多媒体内容制作。','新聞學是正式主修，並可連接實習和多媒體內容製作。','Journalism is a formal major linked to internship and multimedia content.')),focus('digital-social','Digital and Social Media major',['digital media','social media'],'signature',l('数字与社交媒体是正式主修，而非宽泛选修。','數位與社交媒體是正式主修，而非寬泛選修。','Digital and social media is a formal major, not a broad elective.')),focus('communication-media','Flexible communication degree',['communication','media'],'strong',l('四个主修与开放选修提供较高的方向调整空间。','四個主修與開放選修提供較高的方向調整空間。','Four majors and open electives provide substantial directional flexibility.'))],
    reputation: reputationBySchool.deakin,
    curriculumHighlights: [l('印刷、数字、音频与视频内容，以及广告、公关、新闻或数字社交媒体主修', '印刷、數位、音訊與影片內容，以及廣告、公關、新聞或數位社交媒體主修', 'Print, digital, audio and video content with majors in advertising, PR, journalism or digital/social media'), l('就业力课程、开放选修与可组合第二主修/辅修', '就業力課程、開放選修與可組合第二主修／輔修', 'Employability sequence, open electives and flexible second-major/minor combinations')],
    learningFeatures: ['project', 'industry', 'internship', 'flexible', 'urban'], careerOutcomes: ['digital content specialist', 'journalist', 'public relations practitioner', 'advertising professional', 'communication adviser'],
    industryLinks: [l('官网称实习可从 600 多个雇主中选择，并列举 Edelman、Affirm Press 与 Sports Entertainment Network。', '官網稱實習可從 600 多個僱主中選擇，並列舉 Edelman、Affirm Press 與 Sports Entertainment Network。', 'The official page says internships can draw from 600+ employers and cites Edelman, Affirm Press and Sports Entertainment Network.')],
    internship: l('课程含就业力序列及 WIL/实习机会；具体岗位仍需申请或自行协调。', '課程含就業力序列及 WIL／實習機會；具體崗位仍需申請或自行協調。', 'The degree includes employability and WIL/internship routes; a specific placement still requires application or arrangement.'),
    portfolioRequired: false, requiredSubjects: [], academicSelectivity: .95,
    academicRequirements: [{ type: 'academic', label: 'International entry', detail: 'Country-specific qualification comparison is used; meeting the reference does not guarantee admission.', sourceUrl: 'https://www.deakin.edu.au/course/bachelor-communication-international#entry-requirements' }],
    languageRequirements: [{ type: 'language', label: 'IELTS Academic', detail: 'Overall 6.0; no band below 6.0, or approved equivalent.', minimumOverall: 6, minimumComponents: { reading: 6, writing: 6, listening: 6, speaking: 6 }, sourceUrl: 'https://www.deakin.edu.au/course/bachelor-communication-international#entry-requirements' }],
    tuition: { min: 40800, max: 40800, currency: 'AUD', academicYear: '2027 course information', period: 'year', verification: 'verified', source: source('Deakin official international course page', 'https://www.deakin.edu.au/course/bachelor-communication-international', 'Estimated international fee displayed as AUD 40,800 for one full-time year.') },
    livingCost: living(24000, 31000, 'https://www.studyaustralia.gov.au/en/life-in-australia/living-and-education-costs'),
    applicationDeadline: 'Intake-dependent; current page lists March, July and November availability.', programUrl: 'https://www.deakin.edu.au/course/bachelor-communication-international', admissionsUrl: 'https://www.deakin.edu.au/international-students/how-to-apply', sourceCheckedAt: checkedAt, verification: 'verified', confidence: .95,
    caveats: [l('校区与主修组合并非每个入学季都完全相同，必须在提交前核对具体校区和主修可用性。', '校區與主修組合並非每個入學季都完全相同，必須在提交前核對具體校區和主修可用性。', 'Campus and major availability can differ by intake and must be checked before submission.')],
  },
  {
    id: 'macquarie-media-communications', schoolId: 'macquarie', officialName: 'Bachelor of Media and Communications',
    localizedSummary: l('以内容创作为主线，覆盖影视、在线出版、交互媒体、广播播客与公关，并提供交互设计、新闻写作、公关社交媒体及影视制作主修。', '以內容創作為主線，覆蓋影視、線上出版、互動媒體、廣播播客與公關，並提供互動設計、新聞寫作、公關社交媒體及影視製作主修。', 'A content-creation degree spanning screen, online publishing, interactive media, radio/podcasting and PR, with four distinct majors.'),
    degreeLevel: 'undergraduate', degreeType: 'Bachelor of Media and Communications', country: 'Australia', city: 'Sydney', campus: 'North Ryde', duration: '3 years full-time', intake: ['February', 'July'],
    subjectAreas: ['media', 'communication', 'creative', 'digital-media', 'journalism', 'public-relations', 'screen-media'], specializations: ['interactive design', 'journalism and non-fiction writing', 'public relations and social media', 'screen practice and production'],
    focusProfiles: [focus('screen-production','Screen Practice and Production',['screen','film','media production'],'signature',l('影视实践与制作是四个正式主修之一。','影視實踐與製作是四個正式主修之一。','Screen Practice and Production is one of four formal majors.')),focus('journalism','Journalism and Non-Fiction Writing',['journalism','non-fiction writing'],'signature',l('新闻与非虚构写作是正式主修。','新聞與非虛構寫作是正式主修。','Journalism and Non-Fiction Writing is a formal major.')),focus('advertising-pr','Public Relations and Social Media',['public relations','social media'],'strong',l('公关与社交媒体合并为正式主修，适合品牌与平台传播。','公關與社交媒體合併為正式主修，適合品牌與平台傳播。','PR and social media form a formal major for brand and platform communication.')),focus('interactive-media','Interactive Design',['interactive design'],'signature',l('交互设计是正式主修，并有专业制作设施。','互動設計是正式主修，並有專業製作設施。','Interactive Design is a formal major supported by production facilities.')),focus('communication-media','Media and Communications',['communication','media'],'strong',l('内容创作为主线，并允许在四个细分主修间选择。','內容創作為主線，並允許在四個細分主修間選擇。','Content creation is the common spine, with four specialisation choices.'))],
    reputation: reputationBySchool.macquarie,
    curriculumHighlights: [l('电影与音乐视频、在线出版、互动网站、广播与播客、直播媒体及公关活动', '電影與音樂影片、線上出版、互動網站、廣播與播客、直播媒體及公關活動', 'Film and music video, online publishing, interactive websites, radio and podcasts, live media and PR campaigns'), l('四个主修允许在新闻、公关社交媒体、交互设计与影视制作之间精细分流', '四個主修允許在新聞、公關社交媒體、互動設計與影視製作之間精細分流', 'Four majors enable precise pathways in journalism, PR/social media, interactive design and screen production')],
    learningFeatures: ['project', 'industry', 'internship', 'flexible', 'campus', 'technology'], careerOutcomes: ['media producer', 'journalist', 'public relations specialist', 'social media strategist', 'screen practitioner', 'interactive media designer'],
    industryLinks: [l('官网说明学生可使用专业媒体中心、制作工作室、行业标准数字工作站与制作工具。', '官網說明學生可使用專業媒體中心、製作工作室、行業標準數位工作站與製作工具。', 'The official page highlights a professional media hub, production studios, industry-standard workstations and production tools.')],
    internship: l('官网明确提供与职业兴趣对齐的 media internship，并通过 PACE 体系连接实践经历；岗位不构成自动保证。', '官網明確提供與職業興趣對齊的 media internship，並透過 PACE 體系連接實踐經歷；崗位不構成自動保證。', 'The official page explicitly offers a media internship aligned to career interests and PACE-linked practical experience; placement is not guaranteed.'),
    portfolioRequired: false, requiredSubjects: [], academicSelectivity: 1.35,
    academicRequirements: [{ type: 'academic', label: 'International selection rank', detail: 'The 2026 course view displays an international selection-rank reference of 75; qualification equivalencies remain applicant-specific.', sourceUrl: 'https://www.mq.edu.au/study/find-a-course/courses/bachelor-of-media-and-communications#entry-requirements' }],
    languageRequirements: english65('https://www.mq.edu.au/study/admissions-and-entry/english-language-requirements'),
    tuition: { min: 42000, max: 42000, currency: 'AUD', academicYear: '2026', period: 'year', verification: 'verified', source: source('Macquarie official course page', 'https://www.mq.edu.au/study/find-a-course/courses/bachelor-of-media-and-communications', 'International 2026 view displays an estimated annual fee of AUD 42,000.') },
    livingCost: living(26000, 34000, 'https://www.studyaustralia.gov.au/en/life-in-australia/living-and-education-costs'),
    applicationDeadline: 'Verify the selected February or July session deadline in the international application portal.', programUrl: 'https://www.mq.edu.au/study/find-a-course/courses/bachelor-of-media-and-communications', admissionsUrl: 'https://admissions.mq.edu.au/index.cfm', sourceCheckedAt: checkedAt, verification: 'verified', confidence: .93,
    caveats: [l('国际选择分是官网规划参考，不是对 IB、A-Level、DSE 或其他体系的直接换算或录取保证。', '國際選擇分是官網規劃參考，不是對 IB、A-Level、DSE 或其他體系的直接換算或錄取保證。', 'The international selection rank is a planning reference, not a direct conversion or admission guarantee for IB, A-Level, DSE or other curricula.')],
  },
]

const schoolMap = new Map(reviewedSchools.map(school => [school.id, school]))

export const programSchool = (program: ProgramRecord): SchoolRecord => {
  const school = schoolMap.get(program.schoolId)
  if (!school) throw new Error(`Program ${program.id} references missing school ${program.schoolId}`)
  return school
}

export const programsForSchool = (schoolId: string) => reviewedPrograms.filter(program => program.schoolId === schoolId)
