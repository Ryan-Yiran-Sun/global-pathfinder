import { canonicalCatalogUrl } from './catalog-reconciliation'

export type LethbridgeRow={index:number;officialName:string;programUrl:string;options:string[];levels:string[];campuses:string[]}
const decode=(value:string)=>value.replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#0*39;|&apos;/gi,"'").replace(/&ndash;|&#8211;/gi,'–')
const text=(value:string)=>decode(value.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())
const classText=(body:string,className:string)=>text(body.match(new RegExp(`<[^>]+class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/[^>]+>`,'i'))?.[1]||'')
const splitList=(value:string)=>value.split(',').map(item=>item.trim()).filter(Boolean)

export const parseLethbridgeUndergraduateDirectory=(html:string,catalogUrl:string)=>{
  if(!/<h1[^>]*>[\s\S]*?University of Lethbridge Undergraduate Programs &amp; Degrees[\s\S]*?<\/h1>/i.test(html))throw new Error('Lethbridge: official Undergraduate Programs & Degrees heading was not found.')
  const rows:LethbridgeRow[]=[]
  const cards=[...html.matchAll(/<div class=["'][^"']*\baccordion-item\b[^"']*["'][^>]*>([\s\S]*?)(?=<div class=["'][^"']*\baccordion-item\b|<\/article>)/gi)]
  for(const [index,match] of cards.entries()){
    const body=match[1]
    const officialName=text(body.match(/<h2[^>]*>[\s\S]*?<button[^>]*>([\s\S]*?)<\/button>/i)?.[1]||'')
    const link=body.match(/<a\b[^>]*class=["'][^"']*\bbtn\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>\s*View program\s*<\/a>/i)?.[1]||body.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*\bbtn\b[^"']*["'][^>]*>\s*View program\s*<\/a>/i)?.[1]
    const optionsBlock=body.match(/<h4[^>]*>\s*Options available\s*<\/h4>[\s\S]*?<ul>([\s\S]*?)<\/ul>/i)?.[1]||''
    const options=[...optionsBlock.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(item=>text(item[1])).filter(Boolean)
    if(!officialName||!link||!options.length)continue
    rows.push({index,officialName,programUrl:canonicalCatalogUrl(new URL(decode(link),catalogUrl).toString()),options,levels:splitList(classText(body,'find-set-2')),campuses:splitList(classText(body,'find-set-3'))})
  }
  if(rows.length!==90)throw new Error(`Lethbridge: official undergraduate directory changed (${rows.length}; expected 90).`)
  if(new Set(rows.map(row=>row.programUrl.toLowerCase())).size!==90)throw new Error('Lethbridge: official undergraduate directory contains duplicate exact URLs.')
  return rows
}
