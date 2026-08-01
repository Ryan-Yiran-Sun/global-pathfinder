import type { Locale, SchoolRecord } from '../types'

const curriculumLabels: Record<string, Record<Locale, string>> = {
  IB: { 'zh-CN': 'IB', 'zh-TW': 'IB', en: 'IB' },
  'A-Level': { 'zh-CN': 'A-Level', 'zh-TW': 'A-Level', en: 'A-Level' },
  'AP / US High School': { 'zh-CN': 'AP / 美国高中', 'zh-TW': 'AP / 美國高中', en: 'AP / US High School' },
  'Canadian High School': { 'zh-CN': '加拿大高中', 'zh-TW': '加拿大高中', en: 'Canadian High School' },
  'Australian High School': { 'zh-CN': '澳大利亚高中', 'zh-TW': '澳洲高中', en: 'Australian High School' },
  DSE: { 'zh-CN': '香港中学文凭（DSE）', 'zh-TW': '香港中學文憑（DSE）', en: 'Hong Kong Diploma of Secondary Education (DSE)' },
  'Mainland Gaokao': { 'zh-CN': '高考', 'zh-TW': '高考', en: 'Chinese National College Entrance Examination (Gaokao)' },
  Other: { 'zh-CN': '其他', 'zh-TW': '其他', en: 'Other' },
}

export const curriculumLabel = (value: string | null | undefined, locale: Locale) => {
  if (!value) return ''
  return curriculumLabels[value]?.[locale] || value
}

// Choice ids are intentionally compact in stored profiles; reports should show
// the student-facing score range instead of leaking ids such as `ib40`.
const academicScoreLabels: Record<string, Record<Locale, string>> = {
  ib40: { 'zh-CN': '40–45（预测区间）', 'zh-TW': '40–45（預測區間）', en: '40–45 (predicted range)' },
  ib36: { 'zh-CN': '36–39（预测区间）', 'zh-TW': '36–39（預測區間）', en: '36–39 (predicted range)' },
  ib32: { 'zh-CN': '32–35（预测区间）', 'zh-TW': '32–35（預測區間）', en: '32–35 (predicted range)' },
  ib28: { 'zh-CN': '28–31（预测区间）', 'zh-TW': '28–31（預測區間）', en: '28–31 (predicted range)' },
  al1: { 'zh-CN': 'A*A*A 或更高', 'zh-TW': 'A*A*A 或更高', en: 'A*A*A or above' },
  al2: { 'zh-CN': 'A*AA–AAA', 'zh-TW': 'A*AA–AAA', en: 'A*AA–AAA' },
  al3: { 'zh-CN': 'AAB–ABB', 'zh-TW': 'AAB–ABB', en: 'AAB–ABB' },
  al4: { 'zh-CN': 'BBB 或以下', 'zh-TW': 'BBB 或以下', en: 'BBB or below' },
  top5: { 'zh-CN': '年级前 5% / GPA 3.9+', 'zh-TW': '年級前 5% / GPA 3.9+', en: 'Top 5% / GPA 3.9+' },
  top15: { 'zh-CN': '年级前 15% / GPA 3.7–3.89', 'zh-TW': '年級前 15% / GPA 3.7–3.89', en: 'Top 15% / GPA 3.7–3.89' },
  top30: { 'zh-CN': '年级前 30% / GPA 3.3–3.69', 'zh-TW': '年級前 30% / GPA 3.3–3.69', en: 'Top 30% / GPA 3.3–3.69' },
  developing: { 'zh-CN': '成绩仍在提升', 'zh-TW': '成績仍在提升', en: 'Still improving' },
}

export const academicScoreLabel = (value: string | null | undefined, locale: Locale) => {
  if (!value) return ''
  return academicScoreLabels[value]?.[locale] || value
}

const postStudyGoalLabels: Record<string, Record<Locale, string>> = {
  return: { 'zh-CN': '回到熟悉地区就业', 'zh-TW': '回到熟悉地區就業', en: 'Return home for work' },
  work: { 'zh-CN': '在就读地积累工作经验', 'zh-TW': '在就讀地累積工作經驗', en: 'Gain work experience where studying' },
  residency: { 'zh-CN': '保留长期居留可能性', 'zh-TW': '保留長期居留可能性', en: 'Keep long-term residence options open' },
  research: { 'zh-CN': '读研或学术深造', 'zh-TW': '讀研或學術深造', en: 'Graduate study or research' },
  unsure: { 'zh-CN': '尚未确定', 'zh-TW': '尚未確定', en: 'Not decided yet' },
}

export const postStudyGoalLabel = (value: string | null | undefined, locale: Locale) => {
  if (!value) return locale === 'en' ? 'To confirm' : locale === 'zh-TW' ? '待確認' : '待确认'
  return postStudyGoalLabels[value]?.[locale] || value
}

const priorityTradeoffLabels: Record<string, Record<Locale, string>> = {
  brand: { 'zh-CN': '学校品牌优先', 'zh-TW': '學校品牌優先', en: 'Institution brand first' },
  fit: { 'zh-CN': '专业与培养质量优先', 'zh-TW': '專業與培養質量優先', en: 'Subject and learning fit first' },
  cost: { 'zh-CN': '成本安全优先', 'zh-TW': '成本安全優先', en: 'Cost security first' },
  balanced: { 'zh-CN': '组合内平衡不同目标', 'zh-TW': '組合內平衡不同目標', en: 'Balance different portfolio roles' },
}

export const priorityTradeoffLabel = (value: string | null | undefined, locale: Locale) => {
  if (!value) return locale === 'en' ? 'Balanced' : '平衡'
  return priorityTradeoffLabels[value]?.[locale] || value
}

const destinationLabels: Record<string, Record<Locale, string>> = {
  'United States': { 'zh-CN': '美国', 'zh-TW': '美國', en: 'United States' },
  'United Kingdom': { 'zh-CN': '英国', 'zh-TW': '英國', en: 'United Kingdom' },
  Canada: { 'zh-CN': '加拿大', 'zh-TW': '加拿大', en: 'Canada' },
  Australia: { 'zh-CN': '澳大利亚', 'zh-TW': '澳大利亞', en: 'Australia' },
  'Hong Kong': { 'zh-CN': '中国香港', 'zh-TW': '中國香港', en: 'Hong Kong' },
  Singapore: { 'zh-CN': '新加坡', 'zh-TW': '新加坡', en: 'Singapore' },
  Japan: { 'zh-CN': '日本', 'zh-TW': '日本', en: 'Japan' },
  Europe: { 'zh-CN': '欧洲大陆', 'zh-TW': '歐洲大陸', en: 'Continental Europe' },
}

export const destinationLabel = (value: string, locale: Locale) => destinationLabels[value]?.[locale] || value

const cityLabels: Record<string, Record<Locale, string>> = {
  'Hong Kong': { 'zh-CN': '香港', 'zh-TW': '香港', en: 'Hong Kong' },
  'Tuen Mun': { 'zh-CN': '屯门', 'zh-TW': '屯門', en: 'Tuen Mun' },
  'Tai Po': { 'zh-CN': '大埔', 'zh-TW': '大埔', en: 'Tai Po' },
  'Pok Fu Lam': { 'zh-CN': '薄扶林', 'zh-TW': '薄扶林', en: 'Pok Fu Lam' },
}

const cityLabel = (value: string, locale: Locale) => cityLabels[value]?.[locale] || value

/**
 * Formats the place shown to families without changing the canonical planning
 * destination. Hong Kong stays `country: "Hong Kong"` in the data model so its
 * admissions, fees and visa rules remain independently filterable, while the
 * display adds the sovereign-country context requested by the product.
 */
export const schoolLocationLabel = (school: Pick<SchoolRecord, 'city' | 'country'>, locale: Locale) => {
  if (school.country === 'Hong Kong') {
    const place = cityLabel(school.city, locale)
    const hongKong = cityLabel('Hong Kong', locale)
    const china = locale === 'zh-CN' ? '中国' : locale === 'zh-TW' ? '中國' : 'China'
    return school.city === 'Hong Kong' ? `${hongKong} · ${china}` : `${place} · ${hongKong} · ${china}`
  }
  return `${cityLabel(school.city, locale)} · ${destinationLabel(school.country, locale)}`
}
