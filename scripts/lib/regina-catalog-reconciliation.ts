import { canonicalCatalogUrl } from './catalog-reconciliation'

export type ReginaProgramRow={
  index:number
  officialName:string
  programUrl:string
  programType:string
  classes:string[]
  offeredThrough:string[]
}

const decode=(value:string)=>value
  .replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&amp;/gi,'&')
  .replace(/&quot;/gi,'"')
  .replace(/&#0*39;|&apos;/gi,"'")
  .replace(/&rsquo;|&#8217;/gi,'’')
  .replace(/&ndash;|&#8211;/gi,'–')

const text=(value:string)=>decode(value.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()

const splitOfferedThrough=(classes:string)=>[...classes.matchAll(/\boffered-([a-z0-9-]+)/gi)].map(match=>match[1].replace(/---/g,' — ').replace(/--/g,' – ').replace(/-/g,' '))

export const parseReginaProgramDirectory=(html:string,catalogUrl:string)=>{
  if(!/<h1\b[^>]*>[\s\S]*?Academic Programs[\s\S]*?<\/h1>/i.test(html))throw new Error('Regina: official Academic Programs heading was not found.')
  const rows:ReginaProgramRow[]=[]
  const cards=[...html.matchAll(/<div class=["'][^"']*\buor-card-program\b[^"']*["'][^>]*data-jplist-item=["']["'][^>]*>([\s\S]*?)(?=<div class=["'][^"']*\buor-card-program\b|<\/div>\s*<\/div>\s*<\/div>)/gi)]
  for(const [index,match] of cards.entries()){
    const body=match[1]
    const anchor=body.match(/<a\b[^>]*class=["']([^"']+)["'][^>]*href=["']([^"']+)["']/i)
    const programType=text(body.match(/<div\b[^>]*class=["'][^"']*\bprogType\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||'')
    const officialName=text(body.match(/<div\b[^>]*class=["'][^"']*\bprogName\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||'')
    if(!anchor||!programType||!officialName)continue
    const classes=anchor[1].split(/\s+/).filter(Boolean)
    rows.push({index,officialName,programUrl:canonicalCatalogUrl(new URL(decode(anchor[2]),catalogUrl).toString()),programType,classes,offeredThrough:splitOfferedThrough(anchor[1])})
  }
  if(rows.length!==300)throw new Error(`Regina: official Academic Programs directory changed (${rows.length}; expected 300 cards).`)
  const bachelorRows=rows.filter(row=>row.classes.includes('type-bachelor-s-degree'))
  if(bachelorRows.length!==91)throw new Error(`Regina: official directory bachelor filter changed (${bachelorRows.length}; expected 91 cards).`)
  if(new Set(bachelorRows.map(row=>row.programUrl.toLowerCase())).size!==91)throw new Error('Regina: official bachelor cards contain duplicate exact URLs.')
  return rows
}

export const parseReginaProgramPage=(html:string)=>{
  const title=text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'')
  if(!title||/^File Not Found$/i.test(title))throw new Error(`Regina: exact program page is unavailable (${title||'missing H1'}).`)
  const quickFactsIndex=html.search(/>\s*(?:Quick Facts|Faits en bref)\s*<\/h3>/i)
  if(quickFactsIndex<0)throw new Error(`Regina ${title}: Quick Facts section was not found.`)
  const quickFacts=html.slice(quickFactsIndex,quickFactsIndex+30_000)
  const programBlock=quickFacts.match(/<span\b[^>]*>\s*Program:\s*<\/span>([\s\S]*?)(?=<div\b[^>]*class=["'][^"']*\btw-py-4\b)/i)?.[1]||''
  const printedPrograms=[...programBlock.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/gi)].map(match=>text(match[1])).filter(Boolean)
  if(!printedPrograms.length)throw new Error(`Regina ${title}: Quick Facts has no printed Program value.`)
  return {title,printedPrograms}
}

export const parseReginaCollaborativeNursingPage=(html:string,bilingual:boolean)=>{
  const body=text(html)
  if(bilingual){
    if(!/<h1\b[^>]*>[\s\S]*?SCBScN Bilingual Option[\s\S]*?<\/h1>/i.test(html)||!/only degree nursing program in Saskatchewan that offers a Bilingual Option/i.test(body))throw new Error('Regina: official SCBScN Bilingual Option evidence changed.')
    return {title:'Saskatchewan Collaborative Bachelor of Science in Nursing (SCBScN) – Bilingual Option',printedPrograms:['Saskatchewan Collaborative Bachelor of Science in Nursing (SCBScN) – Bilingual Option']}
  }
  if(!/Overview of the Saskatchewan Collaborative Bachelor of Science in Nursing \(SCBScN\) Program/i.test(body)||!/University of Regina and Saskatchewan Polytechnic jointly offer the Saskatchewan Collaborative Bachelor of Science in Nursing/i.test(body))throw new Error('Regina: official collaborative SCBScN program evidence changed.')
  return {title:'Saskatchewan Collaborative Bachelor of Science in Nursing (SCBScN)',printedPrograms:['Saskatchewan Collaborative Bachelor of Science in Nursing (SCBScN)']}
}

export const isReginaBachelorProgram=(value:string)=>/\bBachelor\b|\bBaccalaur[ée]at\b|\bB(?:A|Ed|FA|Sc|SW|BA|BAA|BAJ|BBA|BEd|FA|Mus|Kin|HSc|Sport|Journ|Eng|Nurs|ScN)\b/i.test(value)&&!/\bAfter Degree\b|\bBEAD\b|\bapr[eè]s dipl[oô]me\b/i.test(value)
