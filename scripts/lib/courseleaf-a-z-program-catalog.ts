import { canonicalCatalogUrl } from './catalog-reconciliation'

export type CourseLeafAzRow={name:string;url:string;classification:'accepted-bachelor'|'excluded-non-bachelor';credential?:string;reason?:string}

const decode=(value:string)=>value
  .replace(/&#8203;|&ZeroWidthSpace;/gi,'')
  .replace(/&amp;/gi,'&')
  .replace(/&mdash;|&#8212;/gi,'—')
  .replace(/&ndash;|&#8211;/gi,'–')
  .replace(/&rsquo;|&#8217;/gi,'’')
  .replace(/<[^>]+>/g,'')
  .replace(/\s+/g,' ')
  .trim()

const bachelorSuffix=/,\s*(B[A-Za-z]{1,14})(?:\s*\/\s*B[A-Za-z]{1,14})*(?:\s+with [^(]+)?\s*(?:\([^)]*\)?)?\s*$/i

export const parseCourseLeafAzUndergraduatePrograms=(html:string,origin:string)=>{
  const section=html.match(/<div id="atozindex">([\s\S]*?)<\/main>/i)?.[1]
  if(!section)throw new Error('CourseLeaf A-Z page is missing the atozindex section.')
  const seen=new Set<string>()
  const rows:CourseLeafAzRow[]=[]
  for(const match of section.matchAll(/<li><a href="([^"]+)">([\s\S]*?)<\/a><\/li>/gi)){
    const href=match[1]
    if(!href.startsWith('/undergraduate/')&&!href.startsWith('/professional-studies/bachelors-postbaccalaureate/'))continue
    const url=canonicalCatalogUrl(new URL(href,origin).toString())
    if(seen.has(url))continue
    seen.add(url)
    const name=decode(match[2])
    const credential=name.match(bachelorSuffix)?.[1]
    if(credential){rows.push({name,url,classification:'accepted-bachelor',credential:credential.toUpperCase()});continue}
    rows.push({name,url,classification:'excluded-non-bachelor',reason:/,\s*Minor\b/i.test(name)?'Undergraduate minor; not a standalone bachelor identity.':/\bConcentration\b|\/concentrations\//i.test(`${name} ${href}`)?'Undergraduate concentration; not a standalone bachelor identity.':/Accelerated Bachelor\/Graduate Degree Programs/i.test(name)?'Accelerated-program information page; not a named bachelor identity.':'Undergraduate catalog information, school, department, policy or other non-award page without a bachelor credential in the official A-Z title.'})
  }
  if(!rows.length)throw new Error('CourseLeaf A-Z page did not expose undergraduate rows.')
  return rows
}
