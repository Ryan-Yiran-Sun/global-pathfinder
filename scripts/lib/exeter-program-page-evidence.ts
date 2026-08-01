export type ExeterAcademicRow={qualification:string;typicalOffer:string;requiredSubjects:string}
export type ExeterFeeEvidence={kind:'annual'|'total-program'|'not-published';amount?:number;rawStatement:string}
export type ExeterEligibility='standard'|'international-not-applicable'|'zjut-restricted'|'brickfields-restricted'|'employer-funded'
export type ExeterProgramPageEvidence={
  officialPageTitle:string
  eligibility:ExeterEligibility
  entryText:string
  academicRows:ExeterAcademicRow[]
  academicStatement:string
  subjectStatement?:string
  languageProfile?:string
  languageStatement?:string
  selectionPublished:boolean
  selectionStatement?:string
  exactApplicationStatement?:string
  fee:ExeterFeeEvidence
}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&rsquo;/gi,'’').replace(/&pound;/gi,'£').replace(/&ndash;|&mdash;/gi,'-').replace(/&zwnj;/gi,'').replace(/&#(\d+);/g,(_match,code:string)=>String.fromCodePoint(Number(code)))
export const exeterVisibleText=(html:string)=>decode(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<svg\b[\s\S]*?<\/svg>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()
const section=(html:string,id:string)=>html.match(new RegExp(`<section\\b[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/section>`,'i'))?.[1]||''
const nonEmpty=(value:string)=>value&&!/^(?:n\/?a|none|not applicable|-)$/i.test(value.trim())

const parseAcademicRows=(entryHtml:string)=>{
  const rows:ExeterAcademicRow[]=[]
  for(const match of entryHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
    const block=match[1]
    const qualification=exeterVisibleText(block.match(/<th\b[^>]*>([\s\S]*?)<\/th>/i)?.[1]||'')
    const cells=[...block.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(cell=>exeterVisibleText(cell[1]))
    if(!qualification||!cells.length||/English language requirements/i.test(qualification))continue
    const typicalOffer=cells[0]||''
    const requiredSubjects=cells[1]||''
    if(!typicalOffer&&!requiredSubjects)continue
    rows.push({qualification,typicalOffer,requiredSubjects})
  }
  return rows
}

const paragraphTexts=(html:string)=>[...html.matchAll(/<(?:p|h3)\b[^>]*>([\s\S]*?)<\/(?:p|h3)>/gi)].map(match=>exeterVisibleText(match[1])).filter(Boolean)

export const parseExeterProgramPage=(html:string):ExeterProgramPageEvidence=>{
  const pageText=exeterVisibleText(html)
  const officialPageTitle=exeterVisibleText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'')
  const standardEntryHtml=section(html,'entry-requirements')
  const brickfieldsStart=html.search(/<section\b[^>]*id=["']requirements["']/i)
  const brickfieldsEnd=brickfieldsStart>=0?html.search(/<section\b[^>]*id=["']course-content["']/i):-1
  const brickfieldsEntryHtml=brickfieldsStart>=0&&brickfieldsEnd>brickfieldsStart?html.slice(brickfieldsStart,brickfieldsEnd):''
  const entryHtml=standardEntryHtml||brickfieldsEntryHtml
  const entryText=exeterVisibleText(entryHtml)
  const academicRows=parseAcademicRows(entryHtml)
  const isInternationalNotApplicable=/only open to British citizens|only open to UK[- ]domiciled students/i.test(pageText)
  const eligibility:ExeterEligibility=isInternationalNotApplicable?'international-not-applicable':/only accept ZJUT applicants|at ZJUT, China/i.test(pageText)?'zjut-restricted':/Brickfields Asia College/i.test(officialPageTitle)?'brickfields-restricted':/employer-funded programme|funded by an existing employer/i.test(pageText)?'employer-funded':'standard'
  const fallbackAcademic=paragraphTexts(entryHtml).filter(value=>/Gaokao|Brickfields|Pass all subjects|A-Level|IB:|BTEC|employed in a relevant|qualification/i.test(value)).slice(0,10).join(' ')
  const academicStatement=academicRows.length?academicRows.map(row=>`${row.qualification}: ${row.typicalOffer}${nonEmpty(row.requiredSubjects)?`; required subjects: ${row.requiredSubjects}`:''}`).join(' | '):fallbackAcademic||entryText.slice(0,5_000)
  const requiredSubjects=[...new Set(academicRows.map(row=>row.requiredSubjects).filter(nonEmpty))]
  const zjutEnglish=entryText.match(/English subject exam[^.]*?(?:80%|eighty per cent)[^.]*\.?/i)?.[0]
  const subjectStatement=requiredSubjects.length?requiredSubjects.join(' | '):zjutEnglish
  const languageProfile=entryHtml.match(/<strong>Profile\s+([^<]+)<\/strong>/i)?.[1].trim()
  const brickfieldsLanguage=eligibility==='brickfields-restricted'?paragraphTexts(entryHtml).filter(value=>/IELTS|TOEFL|Pearson Test of English|SPM English/i.test(value)).slice(0,4).join(' '):undefined
  const languageStatement=languageProfile?`English language Profile ${languageProfile}`:zjutEnglish||brickfieldsLanguage
  const entryParagraphs=paragraphTexts(entryHtml)
  const selectionParagraphs=entryParagraphs.filter(value=>/\b(?:UCAT|GAMSAT|interview|audition|portfolio|admissions? test)\b/i.test(value)&&!/does not guarantee being shortlisted|For more information on how applications are assessed/i.test(value))
  const selectionPublished=selectionParagraphs.length>0
  const selectionStatement=selectionPublished?selectionParagraphs.slice(0,12).join(' '):undefined
  const applicationParagraphs=entryParagraphs.filter(value=>/deadline for applications|UCAS equal consideration deadline|applications are not currently being accepted/i.test(value))
  const exactApplicationStatement=applicationParagraphs.length?applicationParagraphs.join(' '):undefined
  const feesHtml=section(html,'fees')
  const feesText=exeterVisibleText(feesHtml)
  const annual=feesText.match(/International students:\s*£([0-9,]+)\s*per year/i)
  const total=feesText.match(/International students:\s*£([0-9,]+)\s*\(paid by employer\)/i)
  const fee:ExeterFeeEvidence=annual?{kind:'annual',amount:Number(annual[1].replace(/,/g,'')),rawStatement:annual[0]}:total?{kind:'total-program',amount:Number(total[1].replace(/,/g,'')),rawStatement:`${total[0]}. This includes all teaching, support, and on-campus activities over four years.`}:{kind:'not-published',rawStatement:feesText?`Exact official fee section checked: ${feesText.slice(0,1_200)}`:'Exact official program page checked; no tuition fee section or amount was published.'}
  return {officialPageTitle,eligibility,entryText,academicRows,academicStatement,subjectStatement,languageProfile,languageStatement,selectionPublished,selectionStatement,exactApplicationStatement,fee}
}

export const parseExeterEnglishProfile=(html:string)=>{
  const rows:Array<{test:string;score:string}>=[]
  for(const match of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
    const cells=[...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(cell=>exeterVisibleText(cell[1]))
    if(cells.length<2)continue
    const [test,score]=cells
    if(/IELTS Academic|TOEFL iBT|Pearson Test of English|Duolingo English Test/i.test(test)&&score)rows.push({test,score})
  }
  return rows
}
