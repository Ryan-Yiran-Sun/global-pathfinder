import type { PlanningReport, ResearchCandidate, SchoolRecommendation } from '../../types'

const normalizedDestination=(value:string)=>{
  const normalized=value.trim().toLowerCase()
  if(['australia','澳大利亚','澳洲','澳大利亞'].includes(normalized))return 'australia'
  if(['canada','加拿大'].includes(normalized))return 'canada'
  if(['united kingdom','uk','英国','英國'].includes(normalized))return 'united kingdom'
  if(['united states','usa','us','美国','美國'].includes(normalized))return 'united states'
  if(['hong kong','中国香港','中國香港','香港'].includes(normalized))return 'hong kong'
  if(['singapore','新加坡'].includes(normalized))return 'singapore'
  if(['japan','日本'].includes(normalized))return 'japan'
  if(['italy','意大利'].includes(normalized))return 'italy'
  if(['france','法国','法國'].includes(normalized))return 'france'
  if(['germany','德国','德國'].includes(normalized))return 'germany'
  if(['netherlands','the netherlands','荷兰','荷蘭'].includes(normalized))return 'netherlands'
  if(['ireland','爱尔兰','愛爾蘭'].includes(normalized))return 'ireland'
  if(['switzerland','瑞士'].includes(normalized))return 'switzerland'
  if(['sweden','瑞典'].includes(normalized))return 'sweden'
  if(['denmark','丹麦','丹麥'].includes(normalized))return 'denmark'
  if(['finland','芬兰','芬蘭'].includes(normalized))return 'finland'
  if(['norway','挪威'].includes(normalized))return 'norway'
  if(['spain','西班牙'].includes(normalized))return 'spain'
  if(['europe','欧洲','歐洲'].includes(normalized))return 'europe'
  return normalized
}

const destinationMatches=(country:string,destination:string)=>{
  const left=normalizedDestination(country)
  const right=normalizedDestination(destination)
  if(right==='europe')return !['australia','canada','united kingdom','united states','hong kong','singapore','japan'].includes(left)
  return left===right
}

export function verifiedProgramsForDestination(recommendations:SchoolRecommendation[],researchCandidates:ResearchCandidate[],destination:string) {
  const comparison=recommendations.filter(item=>destinationMatches(item.school.country,destination))
  const comparisonUrls=new Set(comparison.map(item=>item.programRecord?.programUrl).filter((url):url is string=>Boolean(url)))
  const researchUrls=new Set(researchCandidates
    .filter(item=>destinationMatches(item.destination||item.school.country,destination))
    .flatMap(item=>(item.exactPrograms||[]).map(program=>program.programUrl))
    .filter(url=>!comparisonUrls.has(url)))
  return {comparisonCount:comparison.length,researchProgramCount:researchUrls.size,verifiedProgramTotal:comparison.length+researchUrls.size}
}

export function reportPortfolioCounts(report:PlanningReport) {
  const recommendations=report.recommendations||[]
  const counts={reach:0,match:0,safety:0}
  recommendations.forEach(item=>counts[item.tier]++)
  const formalUrls=new Set(recommendations.map(item=>item.programRecord?.programUrl).filter((url):url is string=>Boolean(url)))
  const preliminaryByUrl=new Map((report.researchCandidates||[])
    .flatMap(candidate=>(candidate.exactPrograms||[]).map(program=>[program.programUrl,program] as const))
    .filter(([url,program])=>!formalUrls.has(url)&&Boolean(program.preliminaryAssessment)))
  preliminaryByUrl.forEach(program=>counts[program.preliminaryAssessment!.tier]++)
  const destinations=new Set([...recommendations.map(item=>item.school.country),...(report.researchCandidates||[]).map(item=>item.destination||item.school.country)])
  const byDestination=Object.fromEntries([...destinations].map(destination=>[destination,verifiedProgramsForDestination(recommendations,report.researchCandidates||[],destination)]))
  const verifiedProgramTotal=Object.values(byDestination).reduce((sum,item)=>sum+item.verifiedProgramTotal,0)
  const researchProgramCount=Object.values(byDestination).reduce((sum,item)=>sum+item.researchProgramCount,0)
  const preliminaryProgramCount=preliminaryByUrl.size
  const unclassifiedResearchProgramCount=Math.max(0,researchProgramCount-preliminaryProgramCount)
  return {counts,researchProgramCount,preliminaryProgramCount,unclassifiedResearchProgramCount,verifiedProgramTotal,byDestination}
}
