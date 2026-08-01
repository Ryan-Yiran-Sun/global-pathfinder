import type { Locale, SchoolRecord } from '../types'

type ChineseName = { simplified: string; traditional: string }

// Published/common Chinese institution names only. English remains the legal
// identity line, so a translated name never replaces the source identity.
const names: Record<string, ChineseName> = {
  mit: { simplified: '麻省理工学院', traditional: '麻省理工學院' }, cmu: { simplified: '卡内基梅隆大学', traditional: '卡內基美隆大學' }, uiuc: { simplified: '伊利诺伊大学厄巴纳-香槟分校', traditional: '伊利諾大學厄巴納-香檳分校' },
  purdue: { simplified: '普渡大学', traditional: '普渡大學' }, northeastern: { simplified: '东北大学', traditional: '東北大學' }, 'case-western': { simplified: '凯斯西储大学', traditional: '凱斯西儲大學' }, asu: { simplified: '亚利桑那州立大学', traditional: '亞利桑那州立大學' },
  oxford: { simplified: '牛津大学', traditional: '牛津大學' }, imperial: { simplified: '帝国理工学院', traditional: '帝國理工學院' }, ucl: { simplified: '伦敦大学学院', traditional: '倫敦大學學院' }, warwick: { simplified: '华威大学', traditional: '華威大學' }, bristol: { simplified: '布里斯托大学', traditional: '布里斯托大學' }, leeds: { simplified: '利兹大学', traditional: '里茲大學' }, sheffield: { simplified: '谢菲尔德大学', traditional: '謝菲爾德大學' },
  toronto: { simplified: '多伦多大学', traditional: '多倫多大學' }, waterloo: { simplified: '滑铁卢大学', traditional: '滑鐵盧大學' }, ubc: { simplified: '不列颠哥伦比亚大学', traditional: '英屬哥倫比亞大學' }, mcgill: { simplified: '麦吉尔大学', traditional: '麥基爾大學' }, sfu: { simplified: '西蒙菲莎大学', traditional: '西門菲莎大學' }, alberta: { simplified: '阿尔伯塔大学', traditional: '阿爾伯塔大學' },
  melbourne: { simplified: '墨尔本大学', traditional: '墨爾本大學' }, unsw: { simplified: '新南威尔士大学', traditional: '新南威爾斯大學' }, monash: { simplified: '莫纳什大学', traditional: '蒙納許大學' }, rmit: { simplified: '皇家墨尔本理工大学', traditional: '皇家墨爾本理工大學' }, qut: { simplified: '昆士兰科技大学', traditional: '昆士蘭科技大學' }, uts: { simplified: '悉尼科技大学', traditional: '雪梨科技大學' }, deakin: { simplified: '迪肯大学', traditional: '迪肯大學' }, macquarie: { simplified: '麦考瑞大学', traditional: '麥覺理大學' },
  hku: { simplified: '香港大学', traditional: '香港大學' }, hkust: { simplified: '香港科技大学', traditional: '香港科技大學' }, 'cityu-hk': { simplified: '香港城市大学', traditional: '香港城市大學' }, polyu: { simplified: '香港理工大学', traditional: '香港理工大學' },
  nus: { simplified: '新加坡国立大学', traditional: '新加坡國立大學' }, 'ntu-sg': { simplified: '南洋理工大学', traditional: '南洋理工大學' }, 'smu-sg': { simplified: '新加坡管理大学', traditional: '新加坡管理大學' },
  tudelft: { simplified: '代尔夫特理工大学', traditional: '台夫特理工大學' }, eindhoven: { simplified: '埃因霍温理工大学', traditional: '恩荷芬理工大學' }, trinity: { simplified: '都柏林圣三一学院', traditional: '都柏林三一學院' }, ucd: { simplified: '都柏林大学', traditional: '都柏林大學' }, tum: { simplified: '慕尼黑工业大学', traditional: '慕尼黑工業大學' }, 'sciences-po': { simplified: '巴黎政治学院', traditional: '巴黎政治學院' }, bocconi: { simplified: '博科尼大学', traditional: '博科尼大學' }, eth: { simplified: '苏黎世联邦理工学院', traditional: '蘇黎世聯邦理工學院' }, aalto: { simplified: '阿尔托大学', traditional: '阿爾托大學' },
}

const namesByOfficialName: Record<string, ChineseName> = {
  'University of Michigan': { simplified: '密歇根大学', traditional: '密西根大學' },
  'University of Pennsylvania': { simplified: '宾夕法尼亚大学', traditional: '賓夕法尼亞大學' },
  'Penn State University': { simplified: '宾夕法尼亚州立大学', traditional: '賓夕法尼亞州立大學' },
  "King's College London": { simplified: '伦敦国王学院', traditional: '倫敦國王學院' },
  'King’s College London': { simplified: '伦敦国王学院', traditional: '倫敦國王學院' },
  'University of Manchester': { simplified: '曼彻斯特大学', traditional: '曼徹斯特大學' },
  'The University of Tokyo': { simplified: '东京大学', traditional: '東京大學' },
  'Osaka University': { simplified: '大阪大学', traditional: '大阪大學' },
  'Kyushu University': { simplified: '九州大学', traditional: '九州大學' },
  'The Chinese University of Hong Kong': { simplified: '香港中文大学', traditional: '香港中文大學' },
  'Free University of Berlin': { simplified: '柏林自由大学', traditional: '柏林自由大學' },
  'University of Bologna': { simplified: '博洛尼亚大学', traditional: '波隆納大學' },
}

const hanName = (school: SchoolRecord) => school.aliases.find(alias => /[\u3400-\u9fff]{2,}/.test(alias))

export const institutionNameParts = (school: SchoolRecord, locale: Locale) => {
  if (locale === 'en') return { primary: school.name, secondary: undefined }
  const translated = names[school.id] || namesByOfficialName[school.name]
  const localName = translated?.[locale === 'zh-TW' ? 'traditional' : 'simplified'] || hanName(school)
  return localName && localName !== school.name
    ? { primary: localName, secondary: school.name }
    : { primary: school.name, secondary: undefined }
}

export const institutionSearchText = (school: SchoolRecord) => {
  const translated = names[school.id] || namesByOfficialName[school.name]
  return [school.name, ...school.aliases, translated?.simplified, translated?.traditional].filter(Boolean).join(' ')
}
