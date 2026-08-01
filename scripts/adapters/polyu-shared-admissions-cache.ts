import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { currentHongKongDate, readOfficialOrEvidence } from '../lib/catalog-reconciliation'

const root=process.cwd(),base='https://www.polyu.edu.hk/study/ug/admissions/international-other-qualifications/'
const directory=resolve(root,'docs/catalog-evidence/hong-kong/polyu/admissions')
const pages={
  general:'international-other-qualifications-general',
  english:'international-other-qualifications-english',
  preferred:'international-other-qualifications-preferred',
  dates:'international-other-qualifications-key-dates',
  tuition:'international-other-qualifications-tuition-fees',
  application:'international-other-qualifications-application',
}
await mkdir(directory,{recursive:true})
const refresh=process.argv.includes('--refresh'),records=[]
for(const [name,slug] of Object.entries(pages)){
  const url=`${base}${slug}`,path=resolve(directory,`${name}.official.html`)
  const html=await readOfficialOrEvidence(url,path,refresh,{minLength:20_000,timeoutMs:90_000,maxAttempts:3,headers:{'Accept-Language':'en-HK,en;q=0.9'}})
  const title=html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()||''
  if(!title||/\b404\b|page not found|access denied/i.test(title))throw new Error(`PolyU shared admissions page unavailable: ${url}`)
  records.push({name,url,evidencePath:path.replace(`${root}/`,''),title,htmlLength:html.length})
}
await writeFile(resolve(directory,'manifest.json'),`${JSON.stringify({checkedAt:currentHongKongDate(),records},null,2)}\n`,'utf8')
process.stdout.write(`PolyU shared international admissions pages: ${records.length}/${Object.keys(pages).length}.\n`)
