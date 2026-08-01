import { canonicalCatalogUrl } from './catalog-reconciliation'

export type NeomaUndergraduateRow={officialName:string;programUrl:string;degreeType:string;campus:string;teachingLanguage:readonly string[]}

const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

export const parseNeomaUndergraduateCards=(html:string,catalogUrl:string)=>{
  const heading=html.search(/<h1[^>]*>\s*Undergraduate Programmes\s*<\/h1>/i)
  if(heading<0)throw new Error('NEOMA: official Undergraduate Programmes heading was not found.')
  const end=html.indexOf('<footer',heading)
  const scope=html.slice(heading,end>heading?end:undefined)
  const accepted=new Map([
    ['/programmes/global-bba',{officialName:'Global BBA',degreeType:'Four-year undergraduate BBA',campus:'Paris (Years 1 & 2); Reims; Rouen',teachingLanguage:['English']}],
    ['/programmes/tema',{officialName:'TEMA',degreeType:'Five-year undergraduate programme',campus:'Paris (Years 1 & 2); Reims; Rouen (Years 1 & 2 only)',teachingLanguage:['French']}],
    ['/programmes/bachelor-services-management',{officialName:'Bachelor in Services Management',degreeType:'Three-year undergraduate bachelor',campus:'Rouen',teachingLanguage:['French']}],
  ] as const)
  const rows:NeomaUndergraduateRow[]=[]
  for(const [path,metadata] of accepted){
    const escaped=path.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
    const match=scope.match(new RegExp(`<a[^>]+href=["'](?:https:\\/\\/neoma-bs\\.com)?${escaped}\\/?["'][^>]*>([\\s\\S]*?)<\\/a>`,'i'))
    if(!match)throw new Error(`NEOMA: undergraduate card missing ${path}.`)
    const headingName=text(match[1].match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1]||'')
    if(headingName!==metadata.officialName)throw new Error(`NEOMA: card identity mismatch for ${path}: ${headingName||'missing'}.`)
    rows.push({...metadata,programUrl:canonicalCatalogUrl(new URL(path,catalogUrl).toString())})
  }
  if(rows.length!==3)throw new Error(`NEOMA: official undergraduate denominator changed (${rows.length}; expected 3).`)
  return rows
}
