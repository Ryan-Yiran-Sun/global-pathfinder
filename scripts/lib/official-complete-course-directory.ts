export type CompleteCourseRow={
  officialName:string
  degreeType:string
  programUrl:string
  studyLevel:string
  duration?:string
}

export type LancasterCourseRow=CompleteCourseRow&{
  ucasCode:string
  entryYear:string
  subject:string[]
  matchedFeatures:string[]
}

const entities:Record<string,string>={'&amp;':'&','&#038;':'&','&quot;':'"','&#039;':"'",'&#x27;':"'",'&apos;':"'",'&nbsp;':' ','&ndash;':'–','&mdash;':'—','&rsquo;':'’'}
const decode=(value:string)=>value.replace(/&(amp|quot|apos|nbsp|ndash|mdash|rsquo|#038|#039|#x27);/gi,match=>entities[match.toLowerCase()]||match).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
const absolute=(value:string,baseUrl:string)=>{const url=new URL(value,baseUrl);url.hash='';return url.toString()}

export const parseEdinburghUndergraduateDirectory=(html:string,baseUrl:string)=>{
  const rows:CompleteCourseRow[]=[]
  for(const match of html.matchAll(/<div class="views-row">([\s\S]*?)(?=<div class="views-row">|<\/article>)/g)){
    const block=match[1]
    const title=block.match(/<h3[^>]*>[\s\S]*?<a[^>]+href="([^"]*\/programmes\/undergraduate\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if(!title)continue
    const studyLevel=decode(block.match(/views-field-field-psw-study-level-ref[^>]*>[\s\S]*?<h4[^>]*>([\s\S]*?)<\/h4>/i)?.[1]||'')
    const duration=decode(block.match(/views-label-field-psw-study-duration[^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i)?.[1]||'')||undefined
    const officialName=decode(title[2])
    const degreeType=officialName.match(/\b(?:MA|BSc|BA|BEng|MEng|MMath|MChem|MPhys|MEarthSci|MInf|MSci|BVM&S|LLB|BN|BDes|BMus|BEd|BFA)(?:\s*\(Hons\))?\b/i)?.[0]||'Undergraduate degree'
    rows.push({officialName,degreeType,programUrl:absolute(title[1],baseUrl),studyLevel,duration})
  }
  return rows
}

export const imperialPublishedTotal=(html:string)=>Number(html.match(/Showing\s+([\d,]+)\s+results/i)?.[1].replace(/,/g,'')||0)

export const parseImperialCourseDirectoryPage=(html:string,baseUrl:string)=>{
  const rows:CompleteCourseRow[]=[]
  for(const match of html.matchAll(/<div class="course-card js-course-card course-card__horizontal">([\s\S]*?)(?=<div class="course-card js-course-card course-card__horizontal">|<nav aria-label="Pagination"|<\/main>)/g)){
    const block=match[1]
    const title=block.match(/course-card__title"><a[\s\S]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i)
    if(!title)continue
    const studyLevel=decode(block.match(/course-tags-list__type">([\s\S]*?)<\/li>/i)?.[1]||'')
    const degreeType=decode(block.match(/course-tags-list__qualification">([\s\S]*?)<\/li>/i)?.[1]||'')||'Unspecified award'
    rows.push({officialName:decode(title[2]),degreeType,programUrl:absolute(title[1],baseUrl),studyLevel})
  }
  return rows
}

const decodeLancasterAttribute=(value:string)=>decode(value
  .replace(/&quot;/gi,'"')
  .replace(/&#39;|&apos;/gi,"'")
  .replace(/&amp;/gi,'&'))

export const parseLancasterUndergraduateDirectory=(html:string,baseUrl:string,entryYear='27/28')=>{
  const payload=html.match(/:courses-data='([^']+)'/i)?.[1]
  if(!payload)throw new Error('Lancaster: embedded official courses-data payload is missing.')
  const parsed=JSON.parse(decodeLancasterAttribute(payload)) as Array<{
    title?:string
    slug?:string
    category?:string
    ucasCode?:string
    duration?:string
    entryYear?:string
    subject?:string
    matchedFeatures?:string|string[]
  }>
  return parsed.filter(row=>row.category==='Undergraduate'&&row.entryYear===entryYear).map<LancasterCourseRow>(row=>{
    if(!row.title||!row.slug||!row.ucasCode)throw new Error('Lancaster: current undergraduate row is missing title, slug or UCAS code.')
    const officialName=decode(row.title)
    const degreeType=officialName.split(':').at(-1)?.trim()||'Undergraduate degree'
    const features=Array.isArray(row.matchedFeatures)?row.matchedFeatures:row.matchedFeatures?[row.matchedFeatures]:[]
    return {officialName,degreeType,programUrl:absolute(`/study/undergraduate/courses/${row.slug}/${entryYear.startsWith('27')?'2027':'2026'}/`,baseUrl),studyLevel:'Undergraduate',duration:row.duration?decode(row.duration):undefined,ucasCode:row.ucasCode,entryYear,subject:(row.subject||'').split(',').filter(Boolean),matchedFeatures:features.map(decode)}
  })
}
