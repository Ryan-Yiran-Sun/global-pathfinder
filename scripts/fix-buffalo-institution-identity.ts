import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { updateJsonAtomic } from './lib/atomic-json'

const schoolId='catalog-united-states-50'
const schoolName='University at Buffalo SUNY'
const corrected={
  name:schoolName,country:'United States',matchedName:'University at Buffalo, State University of New York',aliases:['SUNY Buffalo','UB','University of Buffalo'],officialHomepage:'https://www.buffalo.edu/',finalUrl:'https://www.buffalo.edu/',city:'Buffalo',administrativeRegion:'New York',countryCode:'US',rorId:'https://ror.org/01y64my43',openAlexId:'',registryUrl:'https://ror.org/01y64my43',checkedAt:'2026-07-31',websiteStatus:'reachable',httpStatus:200,
  accessEvidence:[{url:'https://www.buffalo.edu/',role:'homepage',status:'reachable',httpStatus:200,checkedAt:'2026-07-31'}],confidence:1,matchMethod:'exact ROR alias and official website',note:'Corrected from the distinct Buffalo State University identity. ROR 01y64my43 identifies University at Buffalo, State University of New York and its official buffalo.edu website.',
}

const replaceIdentity=async(path:string)=>updateJsonAtomic<{records:Array<Record<string,unknown>>}>(path,data=>{
  const index=data.records.findIndex(row=>row.name===schoolName)
  if(index<0)throw new Error(`${path}: Buffalo identity missing.`)
  data.records[index]=corrected
  return data
})

await replaceIdentity(resolve(process.cwd(),'src/data/institutions.verified.json'))
await replaceIdentity(resolve(process.cwd(),'docs/institution-verification-report.json'))
await updateJsonAtomic<{records:Array<{schoolId:string}>}>(resolve(process.cwd(),'src/data/program-identities.verified.json'),data=>{
  data.records=data.records.filter(row=>row.schoolId!==schoolId)
  return data
})
const ror=JSON.parse(await readFile('/tmp/ror-buffalo.json','utf8')) as {items:Array<{id:string}>}
if(!ror.items.some(row=>row.id==='https://ror.org/01y64my43'))throw new Error('Official ROR correction evidence is missing.')
process.stdout.write('University at Buffalo identity corrected to ROR 01y64my43; Buffalo State program contamination removed.\n')
