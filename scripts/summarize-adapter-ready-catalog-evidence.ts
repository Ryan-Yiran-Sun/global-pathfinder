import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

type PlatformRecord={schoolId:string;schoolName:string;country:string;status:string;family:string;reusableAdapter:string|null;evidenceUrl:string;evidencePath:string;requestedAssets?:string[]}
type PlatformSnapshot={records?:PlatformRecord[];institutions?:PlatformRecord[];results?:PlatformRecord[]}
type IdentitySnapshot={catalogs?:Array<{schoolId:string;status:string}>}
const root=process.cwd()
const decode=(value:string)=>value.replace(/&amp;/g,'&').replace(/&#8203;/g,'').replace(/&quot;/g,'"')
const text=(html:string)=>decode(html.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim())

const main=async()=>{
  const platform=JSON.parse(await readFile(resolve(root,'docs/catalog-platform-identification.json'),'utf8')) as PlatformSnapshot
  const identities=JSON.parse(await readFile(resolve(root,'src/data/program-identities.verified.json'),'utf8')) as IdentitySnapshot
  const complete=new Set((identities.catalogs||[]).filter(record=>record.status==='complete').map(record=>record.schoolId))
  const records=(platform.records||platform.institutions||platform.results||[]).filter(record=>record.status==='adapter-ready'&&!complete.has(record.schoolId))
  for(const record of records){
    const html=await readFile(resolve(root,record.evidencePath),'utf8')
    const base=new URL(record.evidenceUrl)
    const links=[...html.matchAll(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(match=>{
      try{return {url:new URL(decode(match[1]),base).toString().replace(/#.*$/,''),label:text(match[2])}}catch{return null}
    }).filter((link):link is {url:string;label:string}=>Boolean(link&&new URL(link.url).hostname.endsWith(base.hostname.replace(/^www\./,''))))
    const candidates=[...new Map(links.filter(link=>/(?:bachelor|undergraduate|degree|program|course|study)/i.test(`${link.url} ${link.label}`)).map(link=>[link.url,link])).values()].slice(0,40)
    process.stdout.write(`${JSON.stringify({schoolId:record.schoolId,schoolName:record.schoolName,family:record.family,evidenceUrl:record.evidenceUrl,bytes:html.length,officialLinks:links.length,candidateLinks:candidates,requestedAssets:(record.requestedAssets||[]).filter(asset=>/(?:api|json|search|course|program|study|funnel|graphql)/i.test(asset)).slice(0,30)})}\n`)
  }
}

await main()
