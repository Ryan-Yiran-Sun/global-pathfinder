import assert from 'node:assert/strict'
import test from 'node:test'
import { classifySwedishProgrammeOffers, parseUniversityAdmissionsPayload } from '../scripts/adapters/sweden-university-admissions-batch'

const offer=(title:string,level:string,period:string,fee=0,city='Stockholm')=>({status:'open',startdatum:'2026-01-01',slutdatum:'2026-02-01',terminsId:period,anmalningsalternativ:{anmalningsalternativKod:'1',antagningsomgangKod:'HT2026',titel:title,poang:'180.0',poangEnhet:'hp',organisationKod:'KTH',organisation:'KTH',kursbeskrivningUrl:`https://www.kth.se/${title.toLowerCase().replace(/ /g,'-')}`,studietakt:100,undervisningstid:'Daytime',utbildningsniva:level,studieort:city,program:true,undervisningsform:'On-campus',anmalningskod:`${period}-1`,studieavgiftTotal:fee,studieavgiftDelsumma:fee/6,forkunskapskrav:{beskrivning:'',gy11:'',gy25:''},undervisningssprak:'English',examinaNamn:['Degree of Bachelor'],valdaAmnesNamn:['Technology'],educationEventId:`event-${period}-${title}`}})

test('parses University Admissions anti-XSSI JSON envelope',()=>{
  const parsed=parseUniversityAdmissionsPayload(`)]}',\n${JSON.stringify({sokresultatItems:[],totaltAntalTraffar:0,termin:'Autumn 2026',antalValdaFilter:1})}`)
  assert.equal(parsed.totaltAntalTraffar,0)
})

test('classifies bachelor identities, non-bachelor exclusions and duplicate term events',()=>{
  const bachelorAutumn=offer('Information Technology',"Bachelor's",'27',0)
  const bachelorSpring=offer('Information Technology',"Bachelor's",'28',423000)
  const master=offer('Machine Learning',"Master's",'27',300000)
  const result=classifySwedishProgrammeOffers([bachelorAutumn,bachelorSpring,master] as never[])
  assert.equal(result.verified.length,1)
  assert.equal(result.verified[0].anmalningsalternativ.studieavgiftTotal,423000)
  assert.equal(result.duplicates.length,1)
  assert.equal(result.excluded.length,1)
})

test('preserves same-name bachelor identities in different study cities',()=>{
  const result=classifySwedishProgrammeOffers([offer('Engineering',"Bachelor's",'27',100,'Gothenburg'),offer('Engineering',"Bachelor's",'27',100,'Stockholm')] as never[])
  assert.equal(result.verified.length,2)
  assert.equal(result.duplicates.length,0)
})
