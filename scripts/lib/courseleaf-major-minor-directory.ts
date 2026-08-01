import { canonicalCatalogUrl } from './catalog-reconciliation'

export type CourseLeafMajorMinorRow={name:string;url:string;kind:'major'|'minor';credential?:string}

const decode=(value:string)=>value.replace(/&#8203;|&ZeroWidthSpace;/gi,'').replace(/&amp;/gi,'&').replace(/&rsquo;|&#8217;/gi,'’').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim()

const credential=(name:string)=>name.match(/\((BA or BS|BA|BS|BFA|BSE|BGS|BM|BSW|BSN|AAS|IB\/M|Pharm\.D\.)\)(?:\s+[A-Z]+)?\s*$/i)?.[1]

const rowsIn=(section:string,origin:string,kind:'major'|'minor')=>[...section.matchAll(/<li><a href="([^"]+)">([\s\S]*?)<\/a><\/li>/gi)].map(match=>({name:decode(match[2]),url:canonicalCatalogUrl(new URL(match[1],origin).toString()),kind,credential:credential(decode(match[2]))}))

export const parseCourseLeafMajorMinorDirectory=(html:string,origin:string)=>{
  const majors=html.match(/<div id="majorstextcontainer"[\s\S]*?<h2>Majors<\/h2>([\s\S]*?)<\/div>\s*<\/div>\s*<div id="minorstextcontainer"/i)?.[1]
  const minors=html.match(/<div id="minorstextcontainer"[\s\S]*?<h2>Minors<\/h2>([\s\S]*?)<\/div>\s*<\/div>/i)?.[1]
  if(!majors||!minors)throw new Error('CourseLeaf program directory is missing its complete Majors or Minors section.')
  const combined=[...rowsIn(majors,origin,'major'),...rowsIn(minors,origin,'minor')]
  const unique=[...new Map(combined.map(row=>[`${row.kind}:${row.url}`,row])).values()]
  if(!unique.length)throw new Error('CourseLeaf program directory exposed no rows.')
  return unique
}
