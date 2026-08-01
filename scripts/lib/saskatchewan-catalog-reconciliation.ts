import { canonicalCatalogUrl, normalizeCatalogText } from './catalog-reconciliation'

export type SaskatchewanDirectoryRow={
  officialName:string
  programUrl:string
  directoryIndex:number
}

export type SaskatchewanProgramPage={
  documentTitle:string
  heading:string
  lead:string
  body:string
  primaryChildPrograms:Array<{officialName:string;programUrl:string}>
  childPrograms:Array<{officialName:string;programUrl:string}>
}

export type SaskatchewanClassification=
  | {kind:'bachelor';officialName:string;degreeType:string}
  | {kind:'exclude';reason:string}

const decode=(value:string)=>value
  .replace(/&#8203;|&ZeroWidthSpace;/gi,'')
  .replace(/&#8208;/gi,'-')
  .replace(/&#160;|&nbsp;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#0*39;|&apos;/gi,"'")
  .replace(/&rsquo;|&#8217;/gi,'’')
  .replace(/&#(d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))

const text=(value:string)=>decode(value
  .replace(/<script\b[\s\S]*?<\/script>/gi,' ')
  .replace(/<style\b[\s\S]*?<\/style>/gi,' ')
  .replace(/<[^>]+>/g,' '))
  .replace(/\s+/g,' ')
  .trim()

export const canonicalSaskatchewanUrl=(value:string,base='https://programs.usask.ca/programs/list-of-programs.php')=>{
  const url=new URL(decode(value),base)
  url.hash=''
  url.pathname=url.pathname.replace(/\/{2,}/g,'/')
  return canonicalCatalogUrl(url.toString())
}

const firstNonEmptyAnchor=(html:string,base:string)=>[...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
  .map(match=>({officialName:text(match[2]),programUrl:canonicalSaskatchewanUrl(match[1],base)}))
  .find(row=>row.officialName)

export const parseSaskatchewanUndergraduateDirectory=(html:string,catalogUrl:string):SaskatchewanDirectoryRow[]=>{
  if(!/<title>\s*List of Programs - University Catalogue 2026-27 \| University of Saskatchewan\s*<\/title>/i.test(html))throw new Error('Saskatchewan: official 2026-27 catalogue title was not found.')
  const section=html.match(/<section\b[^>]*id=["']Undergraduate["'][^>]*>[\s\S]*?(?=<section\b[^>]*id=["']Graduate["'])/i)?.[0]
  if(!section)throw new Error('Saskatchewan: Undergraduate section boundary was not found.')
  const list=section.match(/<div\b[^>]*id=["']Undergraduate-subsection-0["'][^>]*>[\s\S]*?<ul>([\s\S]*?)<\/ul>/i)?.[1]
  if(!list)throw new Error('Saskatchewan: complete Undergraduate program list was not found.')
  const rows=[...list.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map((match,index)=>{
    const anchor=firstNonEmptyAnchor(match[1],catalogUrl)
    if(!anchor)throw new Error(`Saskatchewan: Undergraduate row ${index+1} has no non-empty official link.`)
    return {...anchor,directoryIndex:index+1}
  })
  if(rows.length!==190)throw new Error(`Saskatchewan: official Undergraduate directory changed (${rows.length}; expected 190 rows).`)
  return rows
}

export const parseSaskatchewanProgramPage=(html:string,pageUrl:string):SaskatchewanProgramPage=>{
  const documentTitle=text(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]||'').replace(/\s*- University Catalogue 2026-27 \| University of Saskatchewan\s*$/i,'').trim()
  const heading=text(html.match(/<h1\b[^>]*class=["'][^"']*(?:uofs-page-title|program-header-title)[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  const lead=text(html.match(/<(?:p|h4)\b[^>]*class=["'][^"']*(?:lead|program-header-credential)[^"']*["'][^>]*>([\s\S]*?)<\/(?:p|h4)>/i)?.[1]||'')
  if(!documentTitle||!heading)throw new Error(`Saskatchewan: exact page ${pageUrl} has no current catalogue title or H1.`)
  if(/Page Not Found|404/i.test(`${documentTitle} ${heading}`))throw new Error(`Saskatchewan: exact page ${pageUrl} is a 404 page.`)
  const programsSection=html.match(/<section\b[^>]*id=["']Programs["'][^>]*>([\s\S]*?)(?=<section\b|<footer\b)/i)?.[1]||''
  const primaryList=programsSection.match(/<ul>([\s\S]*?)<\/ul>/i)?.[1]||''
  const primaryChildPrograms=[...primaryList.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(match=>firstNonEmptyAnchor(match[1],pageUrl)).filter((row):row is {officialName:string;programUrl:string}=>Boolean(row))
  const childPrograms=[...programsSection.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(match=>firstNonEmptyAnchor(match[1],pageUrl)).filter((row):row is {officialName:string;programUrl:string}=>Boolean(row))
  return {documentTitle,heading,lead,body:text(html),primaryChildPrograms,childPrograms}
}

const bachelorCredential=(page:SaskatchewanProgramPage,label:string)=>{
  const candidates=[page.lead,page.documentTitle,label]
  const exact=candidates.find(value=>/\bBachelor\b/i.test(value))
  if(exact)return exact
  if(/\b(?:Minor|Certificate|Diploma|Recognition)\b/i.test(`${page.lead} ${page.documentTitle}`))return ''
  const match=page.body.match(/\bBachelor of [A-Z][A-Za-z&(),. '\-/]{2,120}/)
  return match?.[0]?.replace(/\s+(?:program|degree)\b[\s\S]*$/i,'').trim()||''
}

export const classifySaskatchewanProgram=(label:string,page:SaskatchewanProgramPage):SaskatchewanClassification=>{
  const evidence=`${label} ${page.documentTitle} ${page.heading} ${page.lead} ${page.body.slice(0,12_000)}`
  if(/\b(?:Minor|Certificate|Diploma|Recognition)\b/i.test(`${page.lead} ${page.documentTitle}`)&&!/^Bachelor\b/i.test(page.lead))return {kind:'exclude',reason:'The exact official page identifies this route as a minor, certificate, diploma or recognition rather than a separately applicable bachelor degree.'}
  if(/Post-Degree Bachelor of Science in Nursing/i.test(evidence)&&/not a separate program/i.test(page.body))return {kind:'exclude',reason:'Official catalogue states that the Post-Degree B.S.N. route is an option within the existing B.S.N., not a separate program identity.'}
  if(/Dentistry\s*-\s*B\.Sc\.?/i.test(label))return {kind:'exclude',reason:'Official catalogue lists this B.Sc. only as an embedded credential within the D.M.D. route, not as a separately applicable first-entry bachelor program.'}
  if(/\b(?:Doctor of|Juris Doctor|PharmD|D\.M\.D\.|D\.V\.M\.|M\.D\.)\b/i.test(`${label} ${page.documentTitle} ${page.lead}`)&&!/\bBachelor\b/i.test(`${label} ${page.documentTitle} ${page.lead}`))return {kind:'exclude',reason:'Official exact page publishes a professional doctorate or law/medical credential, not a bachelor program.'}
  if(/\b(?:Certificate|Diploma|Minor|Recognition)\b/i.test(label)&&!/\bBachelor\b/i.test(label))return {kind:'exclude',reason:'Official catalogue identity is a certificate, diploma, minor or recognition, not a bachelor program.'}
  if(/\b(?:Professional Internship|Co-operative Education|Co-op)\b.*\b(?:Option|Program)\b/i.test(label)&&!/\bBachelor\b/i.test(label))return {kind:'exclude',reason:'Official catalogue identity is an internship or co-operative option attached to another degree, not a separate bachelor program.'}
  if(/\b(?:Post-Degree|After Degree)\b/i.test(`${label} ${page.documentTitle} ${page.lead}`))return {kind:'exclude',reason:'Official exact page is a post-degree/after-degree route requiring prior university study, not a first-entry bachelor identity.'}
  const credential=bachelorCredential(page,label)
  if(credential){
    const officialName=/\bBachelor\b/i.test(label)?label:(normalizeCatalogText(credential).includes(normalizeCatalogText(page.heading))?credential:`${credential} - ${page.heading}`)
    return {kind:'bachelor',officialName,degreeType:credential}
  }
  if(/\b(?:Certificate|Diploma|Minor|Recognition|Doctor|Pharmacy|Medicine|Veterinary Medicine|Law)\b/i.test(evidence))return {kind:'exclude',reason:'Official exact page publishes a non-bachelor credential or pathway.'}
  return {kind:'exclude',reason:'Official exact catalogue page publishes no separate bachelor credential.'}
}
