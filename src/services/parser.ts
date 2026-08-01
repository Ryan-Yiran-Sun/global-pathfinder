import type {
  ActivityEvidence,
  ActivityType,
  Currency,
  FieldStatus,
  InterviewQuestion,
  Locale,
  ProfileField,
  RiskLevel,
  StudentProfile,
  SubjectResult,
  TestScore,
} from '../types'
import { arrayProfileFields } from './profile'

export interface ParsedUpdate {
  field: ProfileField
  value: unknown
  status: FieldStatus
  confidence: number
  evidence: string
  source: 'choice' | 'free-text' | 'derived'
  skipped?: boolean
  replace?: boolean
}

export interface ParseAnswerResult {
  profile: StudentProfile
  updates: ParsedUpdate[]
  unresolved: string[]
}

export type AmbiguityCode =
  | 'budget_currency'
  | 'budget_period'
  | 'budget_scope'
  | 'budget_range'
  | 'budget_condition'
  | 'score_scale'
  | 'score_status'
  | 'year_context'
  | 'percentage_basis'
  | 'duration_unit'
  | 'country_conflict'

const currencies: Currency[] = ['CNY', 'USD', 'GBP', 'CAD', 'AUD', 'HKD', 'SGD', 'EUR', 'CHF', 'SEK', 'NOK', 'DKK', 'BRL', 'JPY', 'AED']
const arrayFields = arrayProfileFields

const activityTypeFrom = (text: string): ActivityType => {
  if (/rowing|crew|fencing|fencer|赛艇|賽艇|划艇|擊劍|击剑/i.test(text)) return 'sport'
  if (/competition|olympiad|challenge|award|竞赛|競賽|比赛|比賽|奖|獎/i.test(text)) return 'competition'
  if (/summer school|summer program|暑校|夏校/i.test(text)) return 'summer-school'
  if (/research|paper|journal|科研|研究|论文|論文/i.test(text)) return 'research'
  if (/intern|work experience|实习|實習/i.test(text)) return 'internship'
  if (/portfolio|film|podcast|publication|作品集|影片|播客|刊物|公众号|公眾號/i.test(text)) return 'portfolio'
  if (/lead|president|founder|captain|领导|領導|主席|创办|創辦|队长|隊長/i.test(text)) return 'leadership'
  if (/volunteer|community|公益|志愿|志願|社区|社區/i.test(text)) return 'community'
  if (/sport|athlet|体育|體育/i.test(text)) return 'sport'
  return 'other'
}

const activitySubjectTags = (text: string) => {
  const tags: string[] = []
  if (/media|communication|journal|advertis|public relations|film|podcast|传媒|傳媒|传播|傳播|媒体|媒體|新闻|新聞|广告|廣告|公关|公關|影视|影視|播客/i.test(text)) tags.push('media')
  if (/computer|coding|data|robot|AI|计算机|計算機|编程|編程|数据|數據|机器人|機器人|人工智能/i.test(text)) tags.push('computing')
  if (/business|econom|finance|marketing|商科|经济|經濟|金融|市场|市場/i.test(text)) tags.push('business')
  if (/policy|politic|public affairs|social science|政策|政治|公共事务|公共事務|社会科学|社會科學/i.test(text)) tags.push('social')
  if (/engineer|physics|math|工程|物理|数学|數學/i.test(text)) tags.push('engineering')
  if (/biology|chemistry|medicine|health|生物|化学|化學|医学|醫學|健康/i.test(text)) tags.push('lifescience')
  return dedupe(tags)
}

const parseActivityEvidence = (text: string): ActivityEvidence[] => {
  // Students commonly paste several activities as Chinese full-stop sentences
  // rather than semicolon-delimited rows; split those boundaries too so one
  // long answer does not collapse multiple experiences into a single record.
  const segments = text.split(/\n+|[；;。]/).map(value => value.trim()).filter(Boolean).slice(0, 12)
  return segments.map((segment, index) => {
    const result = segment.match(/(?:winner|gold|silver|bronze|finalist|shortlist(?:ed)?|top\s*\d+|first|second|third|一等奖|一等獎|二等奖|二等獎|三等奖|三等獎|金奖|金獎|银奖|銀獎|铜奖|銅獎|入围|入圍|决赛|決賽|前\s*\d+|冠军|冠軍|亚军|亞軍)[^，,。.]*/i)?.[0]
    const duration = segment.match(/(?:\d+\s*(?:years?|months?|weeks?|days?)|\d+\s*(?:年|个月|個月|月|周|天)|since\s+20\d{2}|自\s*20\d{2}[^，,。.]*)/i)?.[0]
    const url = segment.match(/https?:\/\/[^\s，,；;]+/)?.[0]
    const outputs = dedupe([
      ...(/paper|publication|论文|論文|发表|發表/i.test(segment) ? ['research-publication'] : []),
      ...(/film|video|documentary|影片|视频|視頻|纪录片|紀錄片/i.test(segment) ? ['screen-work'] : []),
      ...(/podcast|播客/i.test(segment) ? ['podcast'] : []),
      ...(/website|app|prototype|网站|網站|应用|應用|原型/i.test(segment) ? ['digital-product'] : []),
      ...(/campaign|account|followers|views|活动策划|活動策劃|账号|帳號|粉丝|粉絲|播放/i.test(segment) ? ['audience-impact'] : []),
      ...(/portfolio|作品集/i.test(segment) ? ['portfolio'] : []),
      ...(/(?:data|research|policy|analysis|survey)\s+(?:report|brief|paper)|报告|報告|政策立场文件|政策立場文件|政策简报|政策簡報/i.test(segment) ? ['report-document'] : []),
      ...(/survey|dataset|data set|问卷|問卷|数据集|資料集/i.test(segment) ? ['dataset'] : []),
      ...(/present(?:ed|ation)?|briefed|汇报|匯報|展示/i.test(segment) ? ['presentation'] : []),
    ])
    const scope: ActivityEvidence['scope'] = /international|world|global|国际|國際|世界/i.test(segment) ? 'international' : /national|全国|全國|国家级|國家級/i.test(segment) ? 'national' : /regional|省级|省級|地区|地區|市级|市級/i.test(segment) ? 'regional' : /school|校级|校級|校内|校內/i.test(segment) ? 'school' : 'unknown'
    const organizer = segment.match(/(?:organised by|organized by|hosted by|主办方|主辦方|主办|主辦|机构|機構)\s*[:：]?\s*([^，,。.;；]+)/i)?.[1]
    const role = segment.match(/(?:my role was|I (?:served|worked|led|produced|managed)|responsible for|我负责|我負責|担任|擔任)\s*[:：]?\s*([^，,。.;；]+)/i)?.[1]
    const name = segment.split(/[，,。.;；]/)[0].replace(/^(?:我参加了|我參加了|参加|參加|joined|participated in)\s*/i, '').trim()
    return { id: `activity-${Date.now()}-${index}`, type: activityTypeFrom(segment), officialName: name || `Activity ${index + 1}`, organizer, scope, result, duration, role, outputs, subjectTags: activitySubjectTags(segment), verificationUrl: url, rawEvidence: segment, confidence: organizer || url || result ? .86 : .68 }
  })
}

const subjectAliasesForResults:Array<[string,RegExp]> = [
  ['Mathematics',/(?:math(?:ematics)?|maths|数学|數學)(?:\s+AA|\s+AI)?/i],
  ['Physics',/(?:physics|物理)/i],['Chemistry',/(?:chemistry|化学|化學)/i],['Biology',/(?:biology|生物)/i],
  ['Computer Science',/(?:computer science|computing|计算机|計算機|电脑|電腦)/i],['Economics',/(?:economics|经济|經濟)/i],
  ['English',/(?:english(?:\s+[AB])?|英语|英語)/i],['Chinese',/(?:chinese|中文|汉语|漢語)/i],
  ['History',/(?:history|历史|歷史)/i],['Psychology',/(?:psychology|心理学|心理學)/i],['Visual Arts',/(?:visual arts?|art(?:\s*&\s*design)?|视觉艺术|視覺藝術|艺术|藝術)/i],
]

export const parseSubjectResults=(text:string):SubjectResult[]=>{
  const segments=text.split(/\n+|[;；]/).map(value=>value.trim()).filter(Boolean)
  const results:SubjectResult[]=[]
  for(const segment of segments){
    const alias=subjectAliasesForResults.find(([,pattern])=>pattern.test(segment))
    if(!alias)continue
    if(/(?:尚未|还未|還未|没有|沒有|not yet).{0,12}(?:修读|修讀|学习|學習|taken?|studied?)/i.test(segment))continue
    const level=segment.match(/\b(?:HL|SL|AS|A2|A-Level|AP)\b/i)?.[0]
    const numeric=segment.match(/(?:[:：]|\s)(100|[1-9]?\d(?:\.\d+)?)(?:\s*%|\b)/)?.[1]
    const letter=segment.match(/(?:[:：]|\s)(A\*|[A-F])(?:\b|\s|$)/i)?.[1]
    const result=numeric||letter
    if(!result)continue
    const status:SubjectResult['status']=/正式|official|final/i.test(segment)?'official':/预测|預測|predicted/i.test(segment)?'predicted':/老师|教師|teacher/i.test(segment)?'teacher-estimate':'self-reported'
    const scale=/%/.test(segment)?'100':level?.toUpperCase()==='HL'||level?.toUpperCase()==='SL'?'IB 1–7':/A\*|[A-F]/i.test(result)?'letter-grade':undefined
    results.push({subject:alias[0],result:result.toUpperCase(),scale,level,term:segment.match(/(?:20\d{2}[^,;；]*?(?:term|semester|学期)|(?:term|semester|学期)\s*\d+)/i)?.[0],status,rawEvidence:segment,confidence:(status==='official'||status==='predicted')?.94:.78})
  }
  return results.filter((item,index,all)=>all.findIndex(other=>other.subject===item.subject&&other.level===item.level)===index)
}

const countryAliases: Array<[string, RegExp]> = [
  ['United States', /(?:\busa?\b|\bunited states\b|美国|美國)/gi],
  ['United Kingdom', /(?:\buk\b|\bbritain\b|\bunited kingdom\b|英国|英國)/gi],
  ['Canada', /(?:\bcanada\b|加拿大)/gi],
  ['Australia', /(?:\baustralia\b|澳洲|澳大利亚|澳大利亞)/gi],
  ['Hong Kong', /(?:\bhong\s*kong\b|中国香港|中國香港|香港)/gi],
  ['Singapore', /(?:\bsingapore\b|新加坡)/gi],
  ['Japan', /(?:\bjapan\b|日本)/gi],
  ['Europe', /(?:\bcontinental europe\b|\beurope\b|欧洲大陆|歐洲大陸|欧洲|歐洲)/gi],
  ['Netherlands', /(?:\bnetherlands\b|荷兰|荷蘭)/gi],
  ['Ireland', /(?:\bireland\b|爱尔兰|愛爾蘭)/gi],
  ['Germany', /(?:\bgermany\b|德国|德國)/gi],
  ['France', /(?:\bfrance\b|法国|法國)/gi],
  ['Switzerland', /(?:\bswitzerland\b|瑞士)/gi],
  ['Italy', /(?:\bitaly\b|意大利)/gi],
  ['Finland', /(?:\bfinland\b|芬兰|芬蘭)/gi],
]

const uncertain = /^(?:unsure|unknown|not sure(?: yet)?|暂时不确定|暫時不確定|不确定|不確定|不清楚)$/i
const exclusionContext = /(?:不再考虑|不再考慮|不考虑|不考慮|不接受|不想|不要|排除|明确不|明確不|不去|不申|不申請|exclude|excluding|no longer\s+(?:consider|apply|want)|not\s+(?:consider|apply|want)|won't\s+(?:consider|apply)|do not\s+(?:consider|apply))/i

const dedupe = <T>(values: T[]) => [...new Set(values)]
const splitFreeText = (text: string) => text.split(/[,，、;；/\n]|\s+(?:and|or)\s+/i).map(value => value.trim()).filter(Boolean)
const splitTargetInstitutions = (text: string) => splitFreeText(text)
  .map(value => value.replace(/^(?:United States|USA|US|美国|美國|United Kingdom|UK|英国|英國|Singapore|新加坡|Japan|日本|Australia|澳大利亚|澳大利亞|澳洲|Canada|加拿大|Hong Kong|中国香港|中國香港|香港)\s*[:：-]\s*/i, '').trim())
  .filter(Boolean)
const mergeArray = (existing: unknown, incoming: string[]) => dedupe([...(Array.isArray(existing) ? existing.map(String) : []), ...incoming])

const arrayKeywordMap: Partial<Record<ProfileField, Array<[string, RegExp]>>> = {
  subjects: [['math',/math|calculus|数学|數學|微积分/i],['physics',/physics|物理/i],['bio',/biology|chemistry|生物|化学|化學/i],['econ',/economics?|business|经济|經濟|商科/i],['humanities',/humanities|history|literature|social science|人文|历史|歷史|文学|文學|社会科学|社會科學/i],['arts',/art|design|艺术|藝術|设计|設計/i],['cs',/computer|coding|programming|计算机|計算機|電腦|编程|編程/i]],
  highlights: [['research',/research|研究|科研/i],['competition',/competition|olympiad|award|竞赛|競賽|获奖|獲獎/i],['leadership',/leadership|leader|founder|president|领导|領導|创办|創辦|主席/i],['internship',/internship|work experience|实习|實習/i],['portfolio',/portfolio|film|publication|作品集|影片|刊物/i],['sport',/sport|athlet|体育|體育/i],['building',/building|starting|accumulating|正在积累|正在積累/i]],
  priorities: [['reputation',/reputation|prestige|brand|ranking|声誉|聲譽|品牌|排名/i],['cost',/cost|budget|afford|成本|费用|費用|预算|預算/i],['employment',/employment|career|internship|就业|就業|实习|實習/i],['visa',/visa|post.study|residen|签证|簽證|工签|居留/i],['majorfit',/subject fit|major fit|program fit|专业适配|專業適配|专业匹配|專業匹配/i],['experience',/life experience|campus life|生活体验|生活體驗/i],['duration',/duration|length|shorter degree|学制|學制/i]],
  skillComfort: [['math',/math|quantitative|数学|數學|定量/i],['coding',/coding|programming|technical|编程|編程|技术|技術/i],['writing',/writing|reading|写作|寫作|阅读|閱讀/i],['lab',/lab|experiment|实验|實驗/i],['presentation',/presentation|speaking|communication|表达|表達|展示/i],['team',/team|collaborat|团队|團隊|协作|協作/i],['visual',/visual|spatial|creative|视觉|視覺|空间|空間|创作|創作/i]],
  learningStyle: [['theory',/theory|research|理论|理論|研究/i],['project',/project|applied|hands.on|项目|項目|实践|實踐/i],['coop',/co.?op|internship|实习|實習/i],['small',/small class|seminar|mentor|小班|导师|導師/i],['flexible',/interdisciplinary|flexible|跨学科|跨學科|灵活|靈活/i],['startup',/startup|entrepreneur|创业|創業/i]],
  environment: [['metro',/metro|global city|big city|大都市|大城市/i],['college',/college town|campus|大学城|大學城|校园|校園/i],['quiet',/quiet|low.pressure|安静|安靜|低压/i],['industry',/industry|internship|产业|產業|实习|實習/i],['diverse',/diverse|multicultural|多样|多樣|多元/i],['warm',/warm|sunny|暖|温暖|溫暖/i],['close',/close to home|near family|离家近|離家近/i]],
  countryReasons: [['academic',/academic|subject quality|学术|學術|专业质量|專業質量/i],['brand',/brand|reputation|ranking|品牌|声誉|聲譽|排名/i],['cost-duration',/cost|duration|afford|费用|費用|学制|學制/i],['employment',/employment|internship|就业|就業|实习|實習/i],['post-study',/post.study|work visa|residen|工签|居留|毕业后|畢業後/i],['proximity',/proximity|flight|near home|离家|離家|直飞|直飛/i],['culture',/culture|experience|文化|体验|體驗/i],['family',/family|citizenship|status|家庭|身份/i]],
  activityAccess: [['school-mentor',/school|teacher|counselor|学校|學校|老师|老師|升学指导|升學指導/i],['university-mentor',/university|professor|researcher|大学|大學|教授|研究员|研究員/i],['local-partner',/community|ngo|charity|company|社区|社區|公益|机构|機構|企业|企業/i],['team-access',/team|club|chapter|团队|團隊|社团|社團/i],['online-only',/online|remote|线上|線上|远程|遠程/i],['limited',/limited|none|no access|资源有限|資源有限|没有资源|沒有資源/i]],
  majorInterests: [['engineering',/engineering|physics|工程|物理/i],['computing',/computer science|data science|artificial intelligence|\bAI\b|software|计算机|計算機|電腦|数据|數據|人工智能|软件|軟件/i],['business',/business|economics?|finance|商科|经济|經濟|金融/i],['lifescience',/life science|biology|medicine|health|生命科学|生命科學|生物|医学|醫學|健康/i],['social',/psychology|policy|international relations|social science|心理|政策|国际关系|國際關係|社会科学|社會科學/i],['creative',/design|media|communication|architecture|creative|设计|設計|传媒|傳媒|传播|傳播|媒体|媒體|建筑|創意|创意/i],['humanities',/humanities|history|philosophy|linguistics|人文|历史|歷史|哲学|语言|語言/i]],
  proposedMajors: [['Dentistry / Dental Surgery',/dentistry|dental surgery|dentist|\bBDS\b|\bDDS\b|\bDMD\b|牙医|牙醫|牙科|口腔医学|口腔醫學/i]],
}

const semanticArrayValues = (field: ProfileField, text: string) => dedupe(positiveMentions(text, arrayKeywordMap[field] || []).map(([value])=>value))

const scalarValueFromText = (field: ProfileField, text: string): string | null => {
  if (field === 'priorityTradeoffs') return /brand|ranking|prestige|品牌|排名/i.test(text) ? 'brand' : /subject|major|program fit|teaching|curriculum|专业|專業|培养|培養|课程|課程/i.test(text) ? 'fit' : /cost|budget|afford|成本|预算|預算/i.test(text) ? 'cost' : /balanced|portfolio|different roles|平衡|组合|組合|分工/i.test(text) ? 'balanced' : null
  if (field === 'majorStatus') return /clear|decided|明确|确定|確定/i.test(text) ? 'clear' : /2\s*[-–到至]\s*3|options?|several|备选|備選/i.test(text) ? 'options' : /explor|undecided|探索|没定|沒定/i.test(text) ? 'exploring' : null
  if (field === 'workStyle') return /hybrid|both|combine|结合|結合|都喜欢|都喜歡/i.test(text) ? 'hybrid' : /people|society|organi|人|社会|社會|组织|組織/i.test(text) ? 'people' : /number|system|tech|data|数字|數字|系统|系統|技术|数据|數據/i.test(text) ? 'systems' : null
  if (field === 'budgetFlexibility') return /hard|absolute|cannot|can't|绝对|絕對|不能|不可/i.test(text) ? 'hard' : /5\s*%|五个点|五個點/i.test(text) ? 'five' : /10\s*%|十个点|十個點/i.test(text) ? 'ten' : /scholarship|奖学金|獎學金/i.test(text) ? 'scholarship-only' : /flexible|revisit|discuss|灵活|靈活|可讨论|可討論/i.test(text) ? 'flexible' : null
  if (field === 'postStudyGoal') return /return|back home|回国|回國|回家/i.test(text) ? 'return' : /residen|immigra|long.term stay|居留|移民/i.test(text) ? 'residency' : /research|master|phd|graduate study|读研|讀研|深造|博士|碩士|硕士/i.test(text) ? 'research' : /work|employment|career|就业|就業|工作/i.test(text) ? 'work' : null
  return null
}

const applyUpdates = (profile: StudentProfile, updates: ParsedUpdate[]): StudentProfile => {
  let next = profile
  for (const update of updates) {
    next = {
      ...next,
      [update.field]: {
        ...next[update.field],
        value: update.value,
        status: update.status,
        updatedAt: new Date().toISOString(),
        rawEvidence: update.evidence,
        confidence: update.confidence,
        source: update.source,
        skipped: update.skipped,
      },
      updatedAt: new Date().toISOString(),
    } as StudentProfile
  }
  return next
}

const numericValue = (raw: string) => {
  const normalized = raw.replace(/,/g, '')
  // Common spoken Chinese amounts: “四十万”“两万五”“三十五万”。
  const chineseMatches = [...normalized.matchAll(/([零〇一二两兩三四五六七八九十点.]+)\s*(万|萬|千|百)/g)]
  const chinese = chineseMatches.at(-1)
  if (chinese && /[零〇一二两兩三四五六七八九十]/.test(chinese[1])) {
    const digits: Record<string, number> = { 零:0,〇:0,一:1,二:2,两:2,兩:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9 }
    const chars = chinese[1].replace(/点/g, '.')
    if (chars.includes('.')) {
      const [whole, fraction] = chars.split('.')
      const value = Number(whole.split('').map(char => digits[char] ?? char).join('')) + Number(`0.${fraction.split('').map(char => digits[char] ?? char).join('')}`)
      const multiplier = chinese[2] === '万' || chinese[2] === '萬' ? 10_000 : chinese[2] === '千' ? 1_000 : chinese[2] === '百' ? 100 : 1
      return value * multiplier
    }
    let total = 0
    let section = 0
    let number = 0
    for (const char of chars) {
      if (digits[char] !== undefined) number = digits[char]
      else if (char === '十' || char === '百' || char === '千' || char === '万' || char === '萬') {
        const unit = char === '十' ? 10 : char === '百' ? 100 : char === '千' ? 1_000 : 10_000
        if (unit === 10_000) { section += number; total += section * unit; section = 0 } else section += (number || 1) * unit
        number = 0
      }
    }
    const value = total + section + number
    const multiplier = chinese[2] === '万' || chinese[2] === '萬' ? 10_000 : chinese[2] === '千' ? 1_000 : chinese[2] === '百' ? 100 : 1
    return value * multiplier
  }
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*(万|萬|w|k|m)?/i)
  if (!match) return null
  let value = Number(match[1])
  if (['万', '萬', 'w'].includes(match[2]?.toLowerCase() || '')) value *= 10_000
  if (match[2]?.toLowerCase() === 'k') value *= 1_000
  if (match[2]?.toLowerCase() === 'm') value *= 1_000_000
  return Number.isFinite(value) ? value : null
}

const positiveMentions = (text: string, entries: Array<[string, RegExp]>) => entries.filter(([, pattern]) => {
  const globalPattern = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`)
  for (const match of text.matchAll(globalPattern)) {
    const index = match.index || 0
    const before = text.slice(Math.max(0, index - 28), index)
    const clause = before.split(/[,.!?;，。！？；、]/).filter(Boolean).at(-1) || before
    if (!exclusionContext.test(clause)) return true
  }
  return false
})

const currencyFrom = (text: string): Currency | null => {
  const code = currencies.find(item => new RegExp(`\\b${item}\\b`, 'i').test(text))
  if (code) return code
  if (/人民币|人民幣|RMB|CN¥|[¥￥]/i.test(text)) return 'CNY'
  if (/港币|港幣|HK\$/i.test(text)) return 'HKD'
  if (/新币|新幣|S\$/i.test(text)) return 'SGD'
  if (/澳元|澳币|澳幣|A\$/i.test(text)) return 'AUD'
  if (/加元|加币|加幣|C\$/i.test(text)) return 'CAD'
  if (/英镑|英鎊|£/.test(text)) return 'GBP'
  if (/欧元|歐元|€/.test(text)) return 'EUR'
  if (/美元|美金|US\$|\$/i.test(text)) return 'USD'
  return null
}

const parseBudget = (text: string, currentCurrency?: Currency | null, forceContext = false) => {
  const explicitCurrency = currencyFrom(text)
  const hasBudgetContext = /budget|tuition|cost|annual\s+(?:budget|spend|cost)|per year|预算|預算|学费|學費|每年(?:预算|預算|费用|費用|可承受)|一年(?:预算|預算|费用|費用)|总开销|總開銷|总预算|總預算/i.test(text) || Boolean(explicitCurrency)
  if (!hasBudgetContext && !forceContext) return null
  const range = text.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(万|萬|k|m)?\s*(?:-|\u2013|\u2014|到|至|to)\s*(\d+(?:\.\d+)?)\s*(万|萬|k|m)?/i)
  let amount: number | null
  if (range) {
    const left = numericValue(`${range[1]}${range[2] || range[4] || ''}`)
    const right = numericValue(`${range[3]}${range[4] || range[2] || ''}`)
    amount = left !== null && right !== null ? Math.round((left + right) / 2) : null
  } else {
    amount = numericValue(text)
  }
  if (amount === null) return null
  const currency = explicitCurrency || currentCurrency || null
  const period = /(?:per year|annual|yearly|每年|一年|年度)/i.test(text) ? 'year' as const
    : /(?:total(?: degree| program)?|whole degree|全程|整个本科|整個本科|四年总计|四年總計|三年总计|三年總計)/i.test(text) ? 'total' as const
      : null
  const includesLiving = /(?:tuition only|仅学费|僅學費|不(?:包含|包括)(?:住宿|生活)|exclude[sd]?\s+(?:housing|living))/i.test(text) ? false
    : /(?:all[- ]?in|include[sd]?\s+(?:housing|living)|学费.*(?:住宿|生活)|學費.*(?:住宿|生活)|包含(?:住宿|生活)|包住宿|包生活|总开销|總開銷|总预算|總預算)/i.test(text) ? true
      : null
  return { amount, currency, period, includesLiving }
}

const hasExplicitScoreSystem = (text: string) => /\b(?:IB|GPA|ATAR|SAT|ACT|AP|IELTS|TOEFL|DSE)\b|A\s*-?Level|百分制|百份制|percent(?:age)?\s+scale|满分|滿分|总分|總分|年级前|年級前|\btop\s*\d/i.test(text)
const hasScoreStatus = (text: string) => /predicted|prediction|official|final|current|actual|mock|estimate|预测|預測|预估|預估|正式|最终|最終|目前|当前|當前|模考|自估/i.test(text)

const detectAmbiguities = (profile: StudentProfile, question: InterviewQuestion, raw: string): AmbiguityCode[] => {
  const text = raw.trim()
  if (!text || uncertain.test(text)) return []
  const issues: AmbiguityCode[] = []
  const budget = parseBudget(text, question.field === 'budget' ? profile.budget.value?.currency : null, question.field === 'budget')
  const directBudget = question.field === 'budget'
  if (budget) {
    if (!budget.currency) issues.push('budget_currency')
    if (!directBudget && !budget.period) issues.push('budget_period')
    if (!directBudget && budget.includesLiving === null) issues.push('budget_scope')
    if (/(?:\d+(?:\.\d+)?\s*(?:万|萬|k|m)?\s*(?:-|–|—|到|至|to)\s*\d+|[一二两兩三四五六七八九十]+\s*(?:万|萬)\s*(?:到|至)\s*[一二两兩三四五六七八九十]+)/i.test(text)) issues.push('budget_range')
    if (/(?:如果|若|否则|否則|除非|有奖学金|有獎學金|without|if|unless|otherwise).*(?:预算|預算|budget|学费|學費|万|萬|\b[A-Z]{3}\b)/i.test(text)) issues.push('budget_condition')
  }
  const bareScore = /(?:成绩|成績|分数|分數|得分|score|result)[^\d]{0,8}\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*分/i.test(text)
  if ((question.field === 'academicScore' || bareScore) && !hasExplicitScoreSystem(text) && !profile.curriculum.value) issues.push('score_scale')
  if (question.field === 'academicScore' && !hasScoreStatus(text) && !/^(?:ib|al|top|developing|unsure)/i.test(text)) issues.push('score_status')
  if (/(?:明年|后年|後年|next year|the year after next)/i.test(text) && (/(?:申请|申請|考试|考試|apply|test|exam)/i.test(text) || (question.field !== 'entryYear' && /(?:入学|入學|entry|intake)/i.test(text)))) issues.push('year_context')
  if (/\d+(?:\.\d+)?\s*%/.test(text) && !/(?:预算|預算|budget|上浮|排名|rank|top|前\s*\d|录取率|錄取率|acceptance)/i.test(text)) issues.push('percentage_basis')
  if (/(?:持续|持續|做了|参加了|參加了|训练了|訓練了|worked|trained|participated)[^。；;,.，]{0,8}\b\d+(?:\.\d+)?\b(?!\s*(?:years?|months?|weeks?|days?|年|个月|個月|月|周|天))/i.test(text)) issues.push('duration_unit')
  return dedupe(issues)
}

const parseEnglish = (text: string): TestScore | null => {
  const specs: Array<[string, RegExp]> = [
    ['IELTS', /(?:ielts|雅思)\s*(?:overall|总分|總分)?\s*[:=]?\s*(\d(?:\.\d)?)/i],
    ['TOEFL', /(?:toefl|托福)\s*(?:ibt)?\s*[:=]?\s*(\d{2,3})/i],
    ['Duolingo', /(?:duolingo|det|多邻国|多鄰國)\s*[:=]?\s*(\d{2,3})/i],
    ['PTE', /(?:pte)\s*[:=]?\s*(\d{2,3})/i],
  ]
  for (const [name, pattern] of specs) {
    const match = text.match(pattern)
    if (!match) continue
    const score: TestScore = { name, overall: Number(match[1]), estimated: /estimate|predicted|预估|預估|模考|目标|目標/i.test(text) }
    const components: Array<[keyof TestScore, RegExp]> = [
      ['reading', /(?:reading|阅读|閱讀)\s*[:=]?\s*(\d+(?:\.\d)?)/i],
      ['writing', /(?:writing|写作|寫作)\s*[:=]?\s*(\d+(?:\.\d)?)/i],
      ['listening', /(?:listening|听力|聽力)\s*[:=]?\s*(\d+(?:\.\d)?)/i],
      ['speaking', /(?:speaking|口语|口語)\s*[:=]?\s*(\d+(?:\.\d)?)/i],
    ]
    components.forEach(([key, regex]) => { const part = text.match(regex); if (part) score[key] = Number(part[1]) as never })
    return score
  }
  if (/(?:not tested|preparing|planned|尚未考|还没考|還沒考|准备中|準備中)/i.test(text) && /(?:english|ielts|toefl|英语|英語|雅思|托福)/i.test(text)) return { name: 'English test', estimated: true }
  return null
}

const findCountries = (text: string) => {
  const targets: Array<{ country: string; index: number }> = []
  const excluded: Array<{ country: string; index: number }> = []
  countryAliases.forEach(([country, regex]) => {
    regex.lastIndex = 0
    for (const match of text.matchAll(regex)) {
      const index = match.index || 0
      const before = text.slice(Math.max(0, index - 34), index)
      const clause = before.split(/[,.!?;，。！？；]/).at(-1) || before
      ;(exclusionContext.test(clause) ? excluded : targets).push({ country, index })
    }
  })
  return {
    targets: dedupe(targets.sort((a, b) => a.index - b.index).map(item => item.country)),
    excluded: dedupe(excluded.sort((a, b) => a.index - b.index).map(item => item.country)),
  }
}

const choiceEnglishScore = (value: string): TestScore | null => {
  if (value === 'ielts7') return { name: 'IELTS', overall: 7 }
  if (value === 'ielts65') return { name: 'IELTS', overall: 6.5 }
  if (value === 'ielts6') return { name: 'IELTS', overall: 5.75, estimated: true }
  if (value === 'planned') return { name: 'English test', estimated: true }
  if (value === 'waiver') return { name: 'Potential waiver', estimated: true }
  return null
}

const selectedUpdate = (profile: StudentProfile, question: InterviewQuestion, values: string[], raw: string, unresolved: string[]): ParsedUpdate | null => {
  const input = (values.length ? values.join(', ') : raw).trim()
  if (!input) return null
  if (uncertain.test(input) || values.includes('unsure')) return { field: question.field, value: arrayFields.has(question.field) ? null : 'unsure', status: 'inferred', confidence: .25, evidence: input, source: values.length ? 'choice' : 'free-text', skipped: true }
  const base = { field: question.field, status: 'confirmed' as const, confidence: values.length ? .98 : .82, evidence: input, source: values.length ? 'choice' as const : 'free-text' as const }
  if (question.field === 'entryYear') {
    const currentYear = new Date().getFullYear()
    const refersToApplicationOrTest=/(?:申请|申請|考试|考試|apply|test|exam)/i.test(input)
    const relativeYear = refersToApplicationOrTest ? null
      : /(?:后年|後年|the year after next)/i.test(input) ? currentYear + 2
        : /(?:明年|next year)/i.test(input) ? currentYear + 1
          : /(?:今年|this year)/i.test(input) ? currentYear
            : null
    const year = Number(input.match(/20\d{2}/)?.[0] || relativeYear || input)
    return Number.isFinite(year) ? { ...base, value: year } : null
  }
  if (question.field === 'grade') {
    const gradeMap: Record<string, string> = { g9: 'Grade 9', g10: 'Grade 10', g11: 'Grade 11', g12: 'Grade 12', gap: 'Graduated / gap year' }
    const freeTextGrade = /(?:grade|year|\u5e74\u7ea7|\u5e74\u7d1a)\s*(9|10|11|12)/i.exec(input)?.[1]
      || (/\u521d\u4e09|\u570b\u4e09/.test(input) ? '9' : /\u9ad8\u4e00/.test(input) ? '10' : /\u9ad8\u4e8c|\u9ad8\u4e8c/.test(input) ? '11' : /\u9ad8\u4e09/.test(input) ? '12' : undefined)
    return { ...base, value: gradeMap[input] || (freeTextGrade ? `Grade ${freeTextGrade}` : input) }
  }
  if (question.field === 'budget') {
    const parsed = parseBudget(input, profile.budget.value?.currency, true)
    if (!parsed?.currency) { unresolved.push('budget_currency'); return null }
    return { ...base, value: { amount: parsed.amount, currency: parsed.currency, period: 'year' as const, includesLiving: parsed.includesLiving ?? true }, confidence: .9 }
  }
  if (question.field === 'englishTest') {
    const score = choiceEnglishScore(input) || parseEnglish(input)
    if (score) return { ...base, value: score, confidence: score.overall ? .94 : .78 }
    return { ...base, value: { name: input, estimated: true }, confidence: .62, status: 'inferred' }
  }
  if (question.field === 'standardizedTests') {
    const tests = values.filter(value => !['unsure', 'not-applicable'].includes(value)).map(value => ({ name: value, estimated: !/\d/.test(raw) }))
    return { ...base, value: tests, confidence: tests.length ? .9 : .75 }
  }
  if (question.field === 'activityEvidence') {
    const activities = parseActivityEvidence(raw || input)
    return activities.length ? { ...base, value: activities, confidence: Math.max(...activities.map(item => item.confidence)) } : null
  }
  if(question.field==='subjectResults'){
    const results=parseSubjectResults(raw||input)
    return results.length?{...base,value:results,confidence:Math.min(...results.map(item=>item.confidence))}:null
  }
  if (question.field === 'riskLevel') {
    const risk: RiskLevel = /ambitious|冲刺|衝刺/i.test(input) ? 'ambitious' : /conservative|稳健|穩健/i.test(input) ? 'conservative' : 'balanced'
    return { ...base, value: risk }
  }
  const scalarValue = scalarValueFromText(question.field, input)
  if (scalarValue) return { ...base, value: scalarValue, confidence: .9 }
  if (question.field === 'countries' || question.field === 'excludedCountries') {
    const found = findCountries(input)
    const countries = question.field === 'excludedCountries' ? dedupe([...found.targets, ...found.excluded]) : found.targets
    const replace = question.field === 'countries' && /(?:只|仅|僅|only)\s*(?:考虑|考慮|申请|申請|看|去|读|讀|consider|apply|target|study)?|(?:目标国家|目標國家|候选国家|候選國家|destinations?|target countries?)\s*(?:是|为|為|are|:|：)/i.test(input)
    return { ...base, value: countries.length ? countries : values, confidence: countries.length || values.length ? .96 : .55, status: countries.length || values.length ? 'confirmed' : 'inferred', replace }
  }
  if (arrayFields.has(question.field)) {
    const semanticValues = values.length ? [] : semanticArrayValues(question.field, raw)
    const freeTextValues = question.field === 'targetInstitutions' ? splitTargetInstitutions(raw) : splitFreeText(raw)
    return { ...base, value: values.length ? values : semanticValues.length ? semanticValues : freeTextValues, confidence: semanticValues.length ? .9 : base.confidence }
  }
  return { ...base, value: input }
}

const addOrMerge = (profile: StudentProfile, updates: ParsedUpdate[], update: ParsedUpdate) => {
  const existingIndex = updates.findIndex(item => item.field === update.field)
  const existingValue = existingIndex >= 0 ? updates[existingIndex].value : profile[update.field].value
  if (update.field === 'standardizedTests' && Array.isArray(update.value)) {
    const current = Array.isArray(existingValue) ? existingValue as TestScore[] : []
    const incoming = update.value as TestScore[]
    update.value = [...current, ...incoming].filter((item, index, all) => all.findIndex(other => other.name === item.name && other.overall === item.overall) === index)
  } else if (update.field === 'activityEvidence' && Array.isArray(update.value)) {
    const current = Array.isArray(existingValue) ? existingValue as ActivityEvidence[] : []
    const incoming = update.value as ActivityEvidence[]
    update.value = [...current, ...incoming].filter((item, index, all) => all.findIndex(other => other.rawEvidence === item.rawEvidence) === index)
  } else if(update.field==='subjectResults'&&Array.isArray(update.value)){
    const current=Array.isArray(existingValue)?existingValue as SubjectResult[]:[]
    const incoming=update.value as SubjectResult[]
    update.value=[...incoming,...current].filter((item,index,all)=>all.findIndex(other=>other.subject===item.subject&&other.level===item.level)===index)
  } else if (arrayFields.has(update.field) && Array.isArray(update.value) && !update.replace) update.value = mergeArray(existingValue, update.value.map(String))
  if (existingIndex >= 0) updates[existingIndex] = update
  else updates.push(update)
}

const crossIntentUpdates = (profile: StudentProfile, question: InterviewQuestion, raw: string, updates: ParsedUpdate[], unresolved: string[]) => {
  void unresolved
  if (!raw.trim()) return
  const text = raw.trim()
  const countries = findCountries(text)
  const countryIntentFields = new Set(['countries','excludedCountries','countryReasons','locationConstraints','targetInstitutions','residency','residencyStatus'])
  // A free-text answer may carry destination intent while answering an
  // unrelated interview question (for example: "Grade 11; Australia is my
  // first choice; do not consider the UK").  Keep this gate explicit so a
  // school/activity mention alone cannot change the destination pool, but
  // recognise the common English forms as well as the Chinese ones.
  const explicitDestinationIntent = /(?:申请|申請|目标国家|目標國家|候选国家|候選國家|考虑|考慮|想去|留学|留學|读|讀|第一志愿|首选|首選|apply|target|destination|study in|study (?:at|in)|first choice|preferred destination|consider|exclude|do not consider|don't consider|不考虑|不考慮)/i.test(text)
  const mayUpdateCountries = countryIntentFields.has(question.field) || explicitDestinationIntent
  const replaceDestinationPool = /(?:只|仅|僅|only)\s*(?:考虑|考慮|申请|申請|看|去|读|讀|consider|apply|target|study)?|(?:目标国家|目標國家|候选国家|候選國家|destinations?|target countries?)\s*(?:是|为|為|are|:|：)/i.test(text)
  if (mayUpdateCountries && question.field !== 'excludedCountries' && countries.targets.length) addOrMerge(profile, updates, { field: 'countries', value: countries.targets.filter(country => !countries.excluded.includes(country)), status: 'confirmed', confidence: .95, evidence: text, source: 'free-text', replace: replaceDestinationPool })
  if (mayUpdateCountries && countries.excluded.length) addOrMerge(profile, updates, { field: 'excludedCountries', value: countries.excluded, status: 'confirmed', confidence: .97, evidence: text, source: 'free-text' })

  const budget = parseBudget(text, question.field === 'budget' ? profile.budget.value?.currency : null)
  if (budget && question.field !== 'academicScore' && question.field !== 'entryYear') {
    const directBudget = question.field === 'budget'
    if (budget.currency && (directBudget || (budget.period && budget.includesLiving !== null))) addOrMerge(profile, updates, { field: 'budget', value: { amount: budget.amount, currency: budget.currency, period: budget.period || 'year', includesLiving: budget.includesLiving ?? true }, status: 'confirmed', confidence: .91, evidence: text, source: 'free-text' })
    if (/(?:tuition only|仅学费|僅學費)/i.test(text)) addOrMerge(profile, updates, { field: 'budgetScope', value: 'tuition-only', status: 'confirmed', confidence: .96, evidence: text, source: 'free-text' })
    else if (/(?:include[sd]?\s+(?:housing|living)|包含(?:住宿|生活)|包住宿|包生活)/i.test(text)) addOrMerge(profile, updates, { field: 'budgetScope', value: 'all-in', status: 'confirmed', confidence: .92, evidence: text, source: 'free-text' })
    const flexibility = /(?:最多|最多可|up to|around|about|approximately|约|約)[^。；;,.，]{0,12}?(5|10)\s*%/i.exec(text)
    if (flexibility) addOrMerge(profile, updates, { field: 'budgetFlexibility', value: flexibility[1] === '5' ? 'five' : 'ten', status: 'confirmed', confidence: .9, evidence: text, source: 'free-text' })
    if (/(?:只有|僅|仅|only)\s*(?:获得|取得|get)?\s*(?:奖学金|獎學金|scholarship)/i.test(text)) addOrMerge(profile, updates, { field: 'budgetFlexibility', value: 'scholarship-only', status: 'confirmed', confidence: .92, evidence: text, source: 'free-text' })
  }

  const english = parseEnglish(text)
  if (english) addOrMerge(profile, updates, { field: 'englishTest', value: english, status: 'confirmed', confidence: english.overall ? .96 : .75, evidence: text, source: 'free-text' })

  const standardTests: TestScore[] = []
  const sat = text.match(/\bSAT\s*[:=]?\s*(\d{3,4})/i); if (sat) standardTests.push({ name: 'SAT', overall: Number(sat[1]) })
  const act = text.match(/\bACT\s*[:=]?\s*(\d{1,2})/i); if (act) standardTests.push({ name: 'ACT', overall: Number(act[1]) })
  const apScores = text.match(/\bAP\s*(?:scores?|成绩|成績)?\s*[:=]?\s*([2-5](?:\s*[,/]?\s*[2-5])*)/i)
  if (apScores) standardTests.push({ name: `AP ${apScores[1]}` })
  if (standardTests.length) addOrMerge(profile, updates, { field: 'standardizedTests', value: standardTests, status: 'confirmed', confidence: .96, evidence: text, source: 'free-text' })

  const curricula: Array<[string, RegExp]> = [
    ['IB', /\bIB\b|international baccalaureate|国际文凭|國際文憑/i],
    ['A-Level', /a\s*-?levels?/i], ['AP / US High School', /\bAP\b|US high school|美高/i],
    ['Canadian High School', /canadian high school|加拿大高中/i], ['Australian High School', /australian high school|澳洲高中/i],
    ['DSE', /\bDSE\b/i], ['Mainland Gaokao', /高考/],
  ]
  const curriculum = curricula.find(([, regex]) => regex.test(text))
  if (curriculum) addOrMerge(profile, updates, { field: question.field==='nextCurriculum'?'nextCurriculum':'curriculum', value: curriculum[0], status: 'confirmed', confidence: .97, evidence: text, source: 'free-text' })

  const grade = text.match(/(?:grade|year|年级|年級)(?:\s*|-)?(9|10|11|12)/i)
  const chineseGrade = /初三|國三/.test(text) ? '9' : /高一/.test(text) ? '10' : /高二|高二/.test(text) ? '11' : /高三/.test(text) ? '12' : undefined
  const canonicalGrade = grade?.[1] || chineseGrade
  if (canonicalGrade) addOrMerge(profile, updates, { field: 'grade', value: `Grade ${canonicalGrade}`, status: 'confirmed', confidence: .94, evidence: text, source: 'free-text' })
  const entryYear = text.match(/(?:start|begin|entry|intake|入学|入學|开始本科|開始本科)[^\d]{0,8}(20\d{2})|(20\d{2})[^\d]{0,5}(?:入学|入學|秋季入学|秋季入學)/i)
  if (entryYear) addOrMerge(profile, updates, { field: 'entryYear', value: Number(entryYear[1] || entryYear[2]), status: 'confirmed', confidence: .94, evidence: text, source: 'free-text' })

  const academicPatterns = [
    /\bIB\s*(?:predicted|score|预测|預測|总分|總分)?\s*[:=]?\s*(\d{2})(?:\s*[-–]\s*(\d{2}))?/i,
    /\bGPA\s*[:=]?\s*(\d(?:\.\d{1,2})?)(?:\s*\/\s*(4(?:\.0)?|5(?:\.0)?))?/i,
    /\bATAR\s*[:=]?\s*(\d{2}(?:\.\d+)?)/i,
    /(?:average|均分|平均分)\s*[:=]?\s*(\d{2}(?:\.\d+)?)%?/i,
    /(?:top|前)\s*(\d{1,2})\s*%/i,
    /\bA\*?A\*?A\*?\b/i,
  ]
  const academic = academicPatterns.map(regex => text.match(regex)).find(Boolean)
  if (academic) addOrMerge(profile, updates, { field: 'academicScore', value: academic[0], status: 'confirmed', confidence: /estimate|predicted|预估|預估|预测|預測/i.test(text) ? .78 : .92, evidence: text, source: 'free-text' })
  const subjectResults=parseSubjectResults(text)
  if(subjectResults.length>=2)addOrMerge(profile,updates,{field:'subjectResults',value:subjectResults,status:'confirmed',confidence:Math.min(...subjectResults.map(item=>item.confidence)),evidence:text,source:'free-text'})

  const subjectMap: Array<[string, RegExp]> = [
    ['math', /math|calculus|数学|數學|微积分|微積分/i], ['physics', /physics|物理/i],
    ['bio', /biology|chemistry|生物|化学|化學/i], ['econ', /economics?|business|经济|經濟|商科/i],
    ['humanities', /history|literature|social science|历史|歷史|文学|文學|社会科学|社會科學/i],
    ['arts', /art|design|艺术|藝術|设计|設計/i], ['cs', /computer science|coding|programming|计算机|電腦|编程|編程/i],
  ]
  const subjects = positiveMentions(text, subjectMap).map(([value]) => value)
  if (subjects.length && /subject|course|class|strong|strength|学科|學科|课程|課程|擅长|擅長|强项|強項/i.test(text)) addOrMerge(profile, updates, { field: 'subjects', value: subjects, status: 'confirmed', confidence: .83, evidence: text, source: 'free-text' })

  const majorMap: Array<[string, RegExp]> = [
    ['engineering', /engineering|physics|工程|物理/i], ['computing', /computer science|data science|artificial intelligence|\bAI\b|software|计算机|計算機|電腦|数据|數據|人工智能|软件|軟件/i],
    ['business', /business|economics?|finance|商科|经济|經濟|金融/i], ['lifescience', /life science|biology|medicine|health|dentistry|dental surgery|dentist|\bBDS\b|\bDDS\b|\bDMD\b|生命科学|生命科學|生物|医学|醫學|健康|牙医|牙醫|牙科|口腔医学|口腔醫學/i],
    ['social', /psychology|policy|international relations|social science|心理|政策|国际关系|國際關係|社会科学|社會科學/i],
    ['creative', /design|media|communication|architecture|creative|设计|設計|传媒|傳媒|传播|傳播|媒体|媒體|建筑|創意|创意/i], ['humanities', /humanities|history|philosophy|linguistics|人文|历史|歷史|哲学|语言|語言/i],
  ]
  const majors = positiveMentions(text, majorMap).map(([value]) => value)
  if (majors.length && (question.field === 'majorInterests' || /major|study|apply|interest|like|prefer|专业|專業|申请|申請|感兴趣|感興趣|喜欢|喜歡|偏好|想学|想學|想读|想讀|就读|就讀/i.test(text))) addOrMerge(profile, updates, { field: 'majorInterests', value: majors, status: 'confirmed', confidence: .88, evidence: text, source: 'free-text' })

  const specificMajors: Array<[string, RegExp]> = [
    ['Dentistry / Dental Surgery', /dentistry|dental surgery|dentist|\bBDS\b|\bDDS\b|\bDMD\b|牙医|牙醫|牙科|口腔医学|口腔醫學/i],
    ['Communication / Media', /communication|media studies|传媒|傳媒|传播|傳播|媒体|媒體/i],
    ['Digital and Social Media', /digital media|social media|数字媒体|數位媒體|数码媒体|數碼媒體|社交媒体|社群媒體/i],
    ['Journalism', /journalism|新闻|新聞/i],
    ['Advertising / Public Relations', /advertising|public relations|\bPR\b|广告|廣告|公关|公關/i],
    ['Screen / Media Production', /screen|film|television|broadcast|media production|影视|影視|电影|電影|电视|電視|广播|廣播|媒体制作|媒體製作/i],
    ['Visual Communication', /visual communication|视觉传达|視覺傳達|视觉传播|視覺傳播/i],
  ]
  const proposedMajors = positiveMentions(text, specificMajors).map(([value]) => value)
  const genericMajorMatch=text.match(/(?:想学|想读|想申请|看看|查找|学习|就读|专业是|方向是|專業是|方向是)「?[“"]?([A-Za-z][A-Za-z &/-]{2,60}|[\u3400-\u9fff]{2,16})(?:[”"」]?(?:专业|專業|方向|学校|學校|强的|比较强|有哪些|哪些|$))|(?:study|apply for|major in|schools? (?:strong|good) (?:in|for))\s+([A-Za-z][A-Za-z &/-]{2,60})/i)
  const genericMajor=(genericMajorMatch?.[1]||genericMajorMatch?.[2]||'').trim().replace(/(?:专业|專業|方向)$/,'')
  const proposedMajorContext = ['majorInterests','proposedMajors','careerInterests'].includes(question.field) || (!['activityEvidence','activityDetails'].includes(question.field) && /major|degree|program|course|study|apply|interest|专业|專業|学位|學位|课程|課程|申请|申請|感兴趣|感興趣|想学|想學|想读|想讀|就读|就讀/i.test(text))
  if (proposedMajors.length && proposedMajorContext) {
    const narrowMedia=proposedMajors.some(value=>['Digital and Social Media','Journalism','Advertising / Public Relations','Screen / Media Production','Visual Communication'].includes(value))
    const professional=proposedMajors.includes('Dentistry / Dental Surgery')
    const filtered=proposedMajors.filter(value=>!(narrowMedia&&value==='Communication / Media'))
    addOrMerge(profile, updates, { field: 'proposedMajors', value: filtered, status: 'confirmed', confidence: .94, evidence: text, source: 'free-text', replace: professional||narrowMedia })
  } else if(genericMajor&&proposedMajorContext&&!/学校|學校|university|college/i.test(genericMajor)) {
    addOrMerge(profile,updates,{field:'proposedMajors',value:[genericMajor],status:'confirmed',confidence:.84,evidence:text,source:'free-text',replace:false})
  }

  const activityContext = ['activityEvidence','activityDetails'].includes(question.field)
    || (!['teacherAssessment','counselorAssessment','nextYearCourseEvidence','targetInstitutions'].includes(question.field)
      && /(?:competition|olympiad|summer school|summer program|internship|portfolio|award|竞赛|競賽|夏校|暑校|科研项目|研究项目|實習|实习|作品集|获奖|獲獎|校队|校隊|赛艇|賽艇|rowing|fencing|fencer|击剑|擊劍)/i.test(text))
  if (activityContext && question.field !== 'activityEvidence') {
    const activities = parseActivityEvidence(text)
    if (activities.length) addOrMerge(profile, updates, { field: 'activityEvidence', value: activities, status: 'confirmed', confidence: Math.max(...activities.map(item => item.confidence)), evidence: text, source: 'free-text' })
  }

  if (/ambitious|冲刺|衝刺|愿意冒险|願意冒險/i.test(text)) addOrMerge(profile, updates, { field: 'riskLevel', value: 'ambitious', status: 'confirmed', confidence: .9, evidence: text, source: 'free-text' })
  else if (/conservative|稳健|穩健|保守|确定性|確定性/i.test(text)) addOrMerge(profile, updates, { field: 'riskLevel', value: 'conservative', status: 'confirmed', confidence: .9, evidence: text, source: 'free-text' })
  else if (/balanced|平衡/i.test(text)) addOrMerge(profile, updates, { field: 'riskLevel', value: 'balanced', status: 'confirmed', confidence: .9, evidence: text, source: 'free-text' })

  if (/(?:scholarship|financial aid|奖学金|獎學金|助学金|助學金).*(?:must|required|essential|必须|必須|没有.*不行|沒有.*不行)/i.test(text)) addOrMerge(profile, updates, { field: 'scholarshipNeed', value: 'required', status: 'confirmed', confidence: .94, evidence: text, source: 'free-text' })
  if (/(?:work|employment|就业|就業|工作)/i.test(text) && /(?:after graduation|post-study|毕业后|畢業後|读完|讀完)/i.test(text)) addOrMerge(profile, updates, { field: 'postStudyGoal', value: 'work', status: 'confirmed', confidence: .84, evidence: text, source: 'free-text' })
  if (/(?:graduate study|research degree|master|phd|研究生|硕士|碩士|博士|深造)/i.test(text)) addOrMerge(profile, updates, { field: 'postStudyGoal', value: 'research', status: 'confirmed', confidence: .87, evidence: text, source: 'free-text' })
}

export const parseAnswer = (profile: StudentProfile, question: InterviewQuestion, raw: string, selectedValues: string[], locale: Locale): ParseAnswerResult => {
  void locale
  const updates: ParsedUpdate[] = []
  const unresolved: string[] = []
  const primary = selectedUpdate(profile, question, selectedValues, raw, unresolved)
  if (primary) addOrMerge(profile, updates, primary)
  crossIntentUpdates(profile, question, raw, updates, unresolved)
  const detected = detectAmbiguities(profile, question, raw)
  const selectedCountries = (updates.find(update => update.field === 'countries')?.value || profile.countries.value || []) as string[]
  const excludedCountries = (updates.find(update => update.field === 'excludedCountries')?.value || profile.excludedCountries.value || []) as string[]
  const overlap = selectedCountries.filter(country => excludedCountries.includes(country))
  if (overlap.length) detected.push('country_conflict')
  unresolved.push(...detected)
  const blockedFields: Partial<Record<AmbiguityCode, ProfileField[]>> = {
    budget_currency:['budget'],budget_period:['budget'],budget_scope:['budget'],budget_range:['budget'],budget_condition:['budget','budgetFlexibility'],
    score_scale:['academicScore'],score_status:['academicScore'],year_context:['entryYear'],duration_unit:['activityEvidence'],country_conflict:['countries','excludedCountries'],
  }
  const blocked = new Set(detected.flatMap(code => blockedFields[code] || []))
  if (blocked.size) {
    for (let index = updates.length - 1; index >= 0; index -= 1) if (blocked.has(updates[index].field)) updates.splice(index, 1)
  }

  return { profile: applyUpdates(profile, updates), updates, unresolved: dedupe(unresolved) }
}

export const parseSupportingEvidence = (profile: StudentProfile, raw: string, locale: Locale): ParseAnswerResult => {
  void locale
  const updates: ParsedUpdate[] = []
  const unresolved: string[] = []
  const evidenceQuestion: InterviewQuestion = { id: 'supporting-evidence', stage: 'academic', field: 'evidenceDocuments', kind: 'text', priority: 0, prompt: { 'zh-CN': '', 'zh-TW': '', en: '' }, choices: [] }
  crossIntentUpdates(profile, evidenceQuestion, raw, updates, unresolved)
  return { profile: applyUpdates(profile, updates), updates, unresolved: dedupe(unresolved) }
}

const fieldNames: Record<Locale, Partial<Record<ProfileField, string>>> = {
  'zh-CN': { grade: '年级', entryYear: '入学年份', curriculum: '课程体系', subjectResults:'逐科成绩', nextCurriculum:'下一学年课程体系', nextYearCourseEvidence:'候选课程证据', evidenceDocuments:'本地材料', academicScore: '成绩基线', counselorAssessment:'升学指导评估', englishTest: '语言成绩', standardizedTests: '标化考试', activityEvidence: '活动与成果证据', budget: '年度预算', budgetScope: '预算口径', countries: '目标国家', targetInstitutions:'已锁定院校', excludedCountries: '排除国家', subjects: '学科优势', majorInterests: '专业方向', proposedMajors: '具体专业方向', riskLevel: '策略风险', scholarshipNeed: '奖学金需求', postStudyGoal: '毕业后目标', priorityTradeoffs: '品牌/专业取舍' },
  'zh-TW': { grade: '年級', entryYear: '入學年份', curriculum: '課程體系', subjectResults:'逐科成績', nextCurriculum:'下一學年課程體系', nextYearCourseEvidence:'候選課程證據', evidenceDocuments:'本機材料', academicScore: '成績基準', counselorAssessment:'升學指導評估', englishTest: '語言成績', standardizedTests: '標準化考試', activityEvidence: '活動與成果證據', budget: '年度預算', budgetScope: '預算口徑', countries: '目標國家', targetInstitutions:'已鎖定院校', excludedCountries: '排除國家', subjects: '學科優勢', majorInterests: '專業方向', proposedMajors: '具體專業方向', riskLevel: '策略風險', scholarshipNeed: '獎學金需求', postStudyGoal: '畢業後目標', priorityTradeoffs: '品牌／專業取捨' },
  en: { grade: 'grade', entryYear: 'entry year', curriculum: 'curriculum', subjectResults:'subject-by-subject results', nextCurriculum:'next-year curriculum', nextYearCourseEvidence:'candidate-course evidence', evidenceDocuments:'local evidence files', academicScore: 'academic baseline', counselorAssessment:'counselor assessment', englishTest: 'English result', standardizedTests: 'standardized tests', activityEvidence: 'activity and outcome evidence', budget: 'annual budget', budgetScope: 'budget scope', countries: 'target destinations', targetInstitutions:'named target institutions', excludedCountries: 'excluded destinations', subjects: 'subject strengths', majorInterests: 'subject direction', proposedMajors: 'specific subject focus', riskLevel: 'risk preference', scholarshipNeed: 'scholarship need', postStudyGoal: 'post-study goal', priorityTradeoffs: 'brand/subject trade-off' },
}

export const recognitionSummary = (result: ParseAnswerResult, locale: Locale) => {
  const labels = dedupe(result.updates.map(update => fieldNames[locale][update.field]).filter((value): value is string => Boolean(value)))
  const base = locale === 'en'
    ? labels.length ? `I recognized: ${labels.join(', ')}.` : 'I have not written a new profile field from that message yet.'
    : locale === 'zh-TW'
      ? labels.length ? `我識別到：${labels.join('、')}。` : '這句話暫時沒有寫入新的學生畫像欄位。'
      : labels.length ? `我识别到：${labels.join('、')}。` : '这句话暂时没有写入新的学生画像字段。'
  if (!result.unresolved.length) return base
  const ambiguityLabels: Record<AmbiguityCode, Record<Locale, string>> = {
    budget_currency:{'zh-CN':'预算币种仍需确认','zh-TW':'預算幣種仍需確認',en:'the budget currency still needs confirmation'},
    budget_period:{'zh-CN':'预算是年度还是本科全程仍需确认','zh-TW':'預算是年度還是本科全程仍需確認',en:'the budget period still needs confirmation'},
    budget_scope:{'zh-CN':'预算是否包含住宿与生活费仍需确认','zh-TW':'預算是否包含住宿與生活費仍需確認',en:'the budget scope still needs confirmation'},
    budget_range:{'zh-CN':'预算区间应按目标、上限还是其他方式记录仍需确认','zh-TW':'預算區間應按目標、上限還是其他方式記錄仍需確認',en:'how the budget range should be recorded still needs confirmation'},
    budget_condition:{'zh-CN':'条件变化前后的基础预算与上限仍需分别确认','zh-TW':'條件變化前後的基礎預算與上限仍需分別確認',en:'the base budget and conditional ceiling still need separate confirmation'},
    score_scale:{'zh-CN':'成绩所用分数制仍需确认','zh-TW':'成績所用分數制仍需確認',en:'the score scale still needs confirmation'},
    score_status:{'zh-CN':'成绩是当前、预测还是正式成绩仍需确认','zh-TW':'成績是目前、預測還是正式成績仍需確認',en:'whether the score is current, predicted or official still needs confirmation'},
    year_context:{'zh-CN':'相对年份及其对应的申请、考试或入学动作仍需确认','zh-TW':'相對年份及其對應的申請、考試或入學動作仍需確認',en:'the exact year and whether it refers to application, testing or entry still need confirmation'},
    percentage_basis:{'zh-CN':'百分比的含义和计算基准仍需确认','zh-TW':'百分比的含義和計算基準仍需確認',en:'the meaning and basis of the percentage still need confirmation'},
    duration_unit:{'zh-CN':'活动时长的单位仍需确认','zh-TW':'活動時長的單位仍需確認',en:'the activity duration unit still needs confirmation'},
    country_conflict:{'zh-CN':'同一目的地同时出现在候选与排除清单','zh-TW':'同一目的地同時出現在候選與排除清單',en:'a destination appears in both target and excluded lists'},
  }
  const details = result.unresolved.map(item => ambiguityLabels[item as AmbiguityCode]?.[locale] || item)
  return `${base} ${locale === 'en' ? 'To avoid guessing, ' : locale === 'zh-TW' ? '為避免臆測，' : '为避免猜测，'}${details.join(locale === 'en' ? '; ' : '；')}。`
}

export const clarificationFor = (unresolved: string[], locale: Locale): string | null => {
  if (!unresolved.length) return null
  const code = unresolved[0] as AmbiguityCode
  const prompts: Record<AmbiguityCode, Record<Locale, string>> = {
    budget_currency:{'zh-CN':'请把预算完整重述一次，并写明币种，例如“每年40万人民币，包含学费、住宿和生活费”。','zh-TW':'請把預算完整重述一次，並寫明幣種，例如「每年40萬人民幣，包含學費、住宿和生活費」。',en:'Please restate the full budget with its currency, period and scope, for example: “CNY 400,000 per year including tuition, housing and living costs.”'},
    budget_period:{'zh-CN':'请确认这是每年预算还是本科全程预算，并同时写明币种与包含范围。','zh-TW':'請確認這是每年預算還是本科全程預算，並同時寫明幣種與包含範圍。',en:'Please confirm whether this is an annual or whole-degree budget, including the currency and what it covers.'},
    budget_scope:{'zh-CN':'请确认这笔预算仅指学费，还是也包含住宿、生活费和保险。','zh-TW':'請確認這筆預算僅指學費，還是也包含住宿、生活費和保險。',en:'Please confirm whether this budget is tuition-only or also includes housing, living costs and insurance.'},
    budget_range:{'zh-CN':'请明确一个年度目标预算和一个绝对上限，并写明币种及包含范围。','zh-TW':'請明確一個年度目標預算和一個絕對上限，並寫明幣種及包含範圍。',en:'Please state one annual target budget and one absolute ceiling, including currency and scope.'},
    budget_condition:{'zh-CN':'请分别说明无奖学金时的基础年度预算，以及获得奖学金后可接受的绝对上限，并写明币种和包含范围。','zh-TW':'請分別說明無獎學金時的基礎年度預算，以及獲得獎學金後可接受的絕對上限，並寫明幣種和包含範圍。',en:'Please separately state the base annual budget without aid and the absolute ceiling with aid, including currency and scope.'},
    score_scale:{'zh-CN':'请写明分数制，例如 IB 总分、GPA（并注明满分）、百分制或年级排名。','zh-TW':'請寫明分數制，例如 IB 總分、GPA（並註明滿分）、百分制或年級排名。',en:'Please name the score system, such as IB total, GPA with its maximum, percentage average, or class rank.'},
    score_status:{'zh-CN':'请确认这是当前成绩、学校预测分、正式成绩还是个人估计，并写出完整成绩。','zh-TW':'請確認這是目前成績、學校預測分、正式成績還是個人估計，並寫出完整成績。',en:'Please confirm whether this is a current, school-predicted, official or self-estimated result, and restate the full score.'},
    year_context:{'zh-CN':'请给出具体年份，并说明它指申请、考试还是正式入学。','zh-TW':'請給出具體年份，並說明它指申請、考試還是正式入學。',en:'Please give the exact year and say whether it refers to applying, testing or starting university.'},
    percentage_basis:{'zh-CN':'请说明这个百分比指排名、成绩变化、预算弹性、录取率，还是其他指标。','zh-TW':'請說明這個百分比指排名、成績變化、預算彈性、錄取率，還是其他指標。',en:'Please say whether this percentage means rank, score change, budget flexibility, acceptance rate, or something else.'},
    duration_unit:{'zh-CN':'请补充活动时长单位，例如 6 周、6 个月或 6 年。','zh-TW':'請補充活動時長單位，例如 6 週、6 個月或 6 年。',en:'Please add the activity duration unit, such as 6 weeks, 6 months or 6 years.'},
    country_conflict:{'zh-CN':'请确认冲突国家最终是候选、仅作比较，还是明确排除。','zh-TW':'請確認衝突國家最終是候選、僅作比較，還是明確排除。',en:'Please confirm whether the conflicting destination is a target, comparison-only, or excluded.'},
  }
  return prompts[code]?.[locale] || null
}

export const clarificationQuestionFor = (unresolved: string[], locale: Locale): InterviewQuestion | null => {
  const prompt = clarificationFor(unresolved, locale)
  if (!prompt) return null
  const fieldMap: Partial<Record<AmbiguityCode, ProfileField>> = { budget_currency:'budget',budget_period:'budget',budget_scope:'budgetScope',budget_range:'budget',budget_condition:'budget',score_scale:'academicScore',score_status:'academicScore',year_context:'entryYear',percentage_basis:'priorities',duration_unit:'activityEvidence',country_conflict:'countries' }
  const field = fieldMap[unresolved[0] as AmbiguityCode]
  if (!field) return null
  return { id:`clarify-${unresolved[0]}`,stage:field==='budget'||field==='budgetScope'?'budget':field==='countries'?'preference':'academic',field,kind:'text',priority:999,prompt:{'zh-CN':prompt,'zh-TW':prompt,en:prompt},choices:[] }
}
