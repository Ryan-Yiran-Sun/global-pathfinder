import { allSchools, catalogSchools, reviewedSchools } from '../src/data/schools'
import { reviewedPrograms } from '../src/data/programs'
import { isValidUndergraduateIdentity, normalizeProgramIdentityKey, programCatalogCoverage, programIdentityKey, programIdentitySnapshot, undergraduateProgramIdentities } from '../src/data/programIdentities'
import { programCatalogCoverageForSchool } from '../src/data/programIdentities'
import { costEvidenceForSchool, programCostCoverageForSchool, programCostEvidence } from '../src/data/programCosts'
import { institutionRankingEvidence, institutionRankingSnapshot } from '../src/data/rankings'
import { programRequirementEvidence, programRequirementSnapshot, requirementEvidenceForSchool } from '../src/data/programRequirements'

const errors: string[] = []
const ids = new Set<string>()
const names = new Set<string>()
const normalize = (value:string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'')
for (const school of allSchools) {
  if (ids.has(school.id)) errors.push(`Duplicate id: ${school.id}`)
  ids.add(school.id)
  const normalizedName=normalize(school.name)
  if (names.has(normalizedName)) errors.push(`Duplicate institution name: ${school.name}`)
  names.add(normalizedName)
  if (!school.name || !school.country || !school.verification) errors.push(`Missing identity field: ${school.id}`)
  if (school.verification !== 'needs-review' && !school.tags.includes('institution identity verified')) {
    if (!school.source.url.startsWith('https://')) errors.push(`Reviewed record lacks source URL: ${school.id}`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(school.source.checkedAt)) errors.push(`Invalid checkedAt: ${school.id}`)
    if (!school.tuition.academicYear || school.tuition.max <= 0) errors.push(`Invalid tuition estimate: ${school.id}`)
  }
  if (school.institutionIdentity) {
    const identity=school.institutionIdentity
    if (identity.status!=='verified') errors.push(`Attached institution identity is not verified: ${school.id}`)
    if (!identity.officialHomepage?.startsWith('https://')) errors.push(`Verified identity lacks HTTPS homepage: ${school.id}`)
    if (!identity.registryUrl.startsWith('https://ror.org/')) errors.push(`Verified identity lacks ROR registry link: ${school.id}`)
    if (!identity.rorId?.startsWith('https://ror.org/')) errors.push(`Verified identity lacks ROR id: ${school.id}`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(identity.checkedAt)) errors.push(`Invalid institution checkedAt: ${school.id}`)
    if (identity.confidence<.72) errors.push(`Institution confidence below acceptance threshold: ${school.id}`)
  }
  if (school.tags.includes('institution identity verified') && school.programDataStatus==='not-verified' && (school.tuition.max>0 || school.living.max>0)) errors.push(`Institution-only record contains unsupported costs: ${school.id}`)
  if (school.programDataStatus==='not-verified' && school.verification==='verified') errors.push(`Institution-only record claims full verification: ${school.id}`)
}

if (reviewedSchools.length < 35) errors.push(`Reviewed seed is unexpectedly small: ${reviewedSchools.length}`)
if (allSchools.length < 275) errors.push(`Catalog is unexpectedly small after deduplication: ${allSchools.length}`)
const unresolvedInstitutions=catalogSchools.filter(school=>school.verification==='needs-review'||!school.institutionIdentity)
const allUnresolvedInstitutions=allSchools.filter(school=>school.institutionIdentity?.status!=='verified')
if (allUnresolvedInstitutions.length) errors.push(`Knowledge base has ${allUnresolvedInstitutions.length} unresolved institution identities: ${allUnresolvedInstitutions.map(school=>school.name).join(', ')}`)
if (unresolvedInstitutions.length) errors.push(`Catalog has ${unresolvedInstitutions.length} unresolved institution identities.`)

for (const program of reviewedPrograms) {
  if (!ids.has(program.schoolId)) errors.push(`Program references missing school: ${program.id}`)
  if (!program.officialName || !program.programUrl.startsWith('https://')) errors.push(`Program lacks exact official identity: ${program.id}`)
  if (!program.admissionsUrl.startsWith('https://')) errors.push(`Program lacks admissions URL: ${program.id}`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(program.sourceCheckedAt)) errors.push(`Invalid program checkedAt: ${program.id}`)
  if (!program.subjectAreas.length || !program.academicRequirements.length || !program.languageRequirements.length) errors.push(`Incomplete program matching dimensions: ${program.id}`)
  if (!program.focusProfiles.length) errors.push(`Program lacks specialization profiles: ${program.id}`)
  for (const focus of program.focusProfiles) if (!focus.officialLabel || !focus.aliases.length) errors.push(`Incomplete focus profile: ${program.id}/${focus.id}`)
  for (const evidence of [...program.reputation.institution, ...program.reputation.subject]) {
    if (!evidence.sourceUrl.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/.test(evidence.checkedAt)) errors.push(`Invalid reputation evidence: ${program.id}`)
  }
  if (program.tuition.max <= 0 || !program.tuition.source.url.startsWith('https://')) errors.push(`Program lacks sourced tuition: ${program.id}`)
}

const programIdentityIds=new Set<string>()
const programCanonicalKeys=new Set<string>()
for(const program of undergraduateProgramIdentities){
  if(programIdentityIds.has(program.id)) errors.push(`Duplicate program identity id: ${program.id}`)
  programIdentityIds.add(program.id)
  if(!ids.has(program.schoolId)) errors.push(`Program identity references missing school: ${program.id}`)
  if(program.status!=='verified-identity') errors.push(`Unresolved identity leaked into program catalog: ${program.id}`)
  if(!program.officialName||!program.programUrl.startsWith('https://')) errors.push(`Program identity lacks exact official page: ${program.id}`)
  if(!/^\d{4}-\d{2}-\d{2}$/.test(program.checkedAt)) errors.push(`Invalid program identity checkedAt: ${program.id}`)
  if(program.confidence<.8) errors.push(`Program identity confidence too low: ${program.id}`)
  const canonicalKey=`${program.schoolId}::${programIdentityKey(program)}`
  if(programCanonicalKeys.has(canonicalKey)) errors.push(`Duplicate canonical program URL: ${canonicalKey}`)
  programCanonicalKeys.add(canonicalKey)
  if(!isValidUndergraduateIdentity(program)) errors.push(`Non-program page entered undergraduate identity catalog: ${program.id}`)
}

for(const school of allSchools){
  const coverage=programCatalogCoverageForSchool(school.id)
  if(!coverage) continue
  // A complete catalog denominator counts catalog-native identities only. Curated
  // recommendation records may add a verified major/specialisation beneath a
  // catalog degree and must not inflate the publisher's course total.
  const count=programIdentitySnapshot.records.filter(program=>program.schoolId===school.id).length
  if(coverage.verifiedCount!==count) errors.push(`Catalog count mismatch for ${school.id}: coverage=${coverage.verifiedCount}, records=${count}`)
  if(coverage.discoveredCount<coverage.verifiedCount) errors.push(`Catalog discovery count is below verified count for ${school.id}`)
  if(coverage.status==='complete'&&coverage.discoveredCount!==coverage.verifiedCount+coverage.excludedCount) errors.push(`Complete catalog has an unreconciled discovery total for ${school.id}: discovered=${coverage.discoveredCount}, verified=${coverage.verifiedCount}, excluded=${coverage.excludedCount}`)
  if(coverage.status==='complete'&&!coverage.catalogUrl.startsWith('https://')) errors.push(`Complete catalog lacks official catalog URL: ${school.id}`)
  if(coverage.status==='complete'&&!['merged','closed','non-degree-granting'].includes(coverage.lifecycleStatus||'current')&&coverage.verifiedCount===0) errors.push(`A current degree-granting institution catalog cannot contain zero programs: ${school.id}`)
  if(coverage.status==='complete'&&!['merged','closed','non-degree-granting'].includes(coverage.lifecycleStatus||'current')&&coverage.verifiedCount===1){
    const hasPublisherDenominator=coverage.discoveredCount===coverage.verifiedCount+coverage.excludedCount&&coverage.sourceUrls.length>0&&/\b(?:every|complete|current|official|one|1)\b/i.test(`${coverage.methodology} ${coverage.note}`)
    if(!hasPublisherDenominator)errors.push(`A single-program complete catalog lacks explicit publisher-denominator evidence: ${school.id}`)
  }
  if((coverage.lifecycleStatus==='merged'||coverage.lifecycleStatus==='closed')&&(coverage.verifiedCount!==0||!coverage.lifecycleSourceUrl?.startsWith('https://'))) errors.push(`Merged/closed institution must have zero current programs and an official lifecycle source: ${school.id}`)
  if(coverage.lifecycleStatus==='non-degree-granting'&&(coverage.verifiedCount!==0||!coverage.lifecycleSourceUrl?.startsWith('https://')||coverage.excludedCount===0)) errors.push(`Non-degree-granting entity requires zero direct awards, an official entity-boundary source and explicit member-school exclusions: ${school.id}`)
  if(coverage.lifecycleStatus==='merged'&&(!coverage.successorName||!coverage.successorSchoolId)) errors.push(`Merged institution lacks successor identity: ${school.id}`)
  if(!/^\d{4}-\d{2}-\d{2}$/.test(coverage.checkedAt)) errors.push(`Invalid catalog checkedAt: ${school.id}`)
}

const requirementIds=new Set<string>()
const requirementEvidenceKeys=new Set<string>()
for(const requirement of programRequirementEvidence){
  if(requirementIds.has(requirement.id))errors.push(`Duplicate program requirement id: ${requirement.id}`)
  requirementIds.add(requirement.id)
  const evidenceKey=[requirement.schoolId,requirement.canonicalProgramKey.toLowerCase().replace(/\/$/,''),requirement.field,requirement.curriculum||''].join('::')
  if(requirementEvidenceKeys.has(evidenceKey))errors.push(`Duplicate program requirement evidence: ${evidenceKey}`)
  requirementEvidenceKeys.add(evidenceKey)
  if(!ids.has(requirement.schoolId))errors.push(`Program requirement references missing school: ${requirement.id}`)
  if(!requirement.programUrl.startsWith('https://')||!requirement.sourceUrl.startsWith('https://'))errors.push(`Program requirement lacks official HTTPS source: ${requirement.id}`)
  if(!/^\d{4}-\d{2}-\d{2}$/.test(requirement.checkedAt))errors.push(`Invalid program requirement checkedAt: ${requirement.id}`)
  if(requirement.confidence<.8)errors.push(`Program requirement confidence too low: ${requirement.id}`)
  const identity=undergraduateProgramIdentities.find(program=>program.schoolId===requirement.schoolId&&programIdentityKey(program)===normalizeProgramIdentityKey(requirement.canonicalProgramKey))
  if(!identity)errors.push(`Program requirement does not map to an exact catalog identity: ${requirement.id}`)
}
for(const coverage of programRequirementSnapshot.coverage){
  const catalog=programCatalogCoverageForSchool(coverage.schoolId);const evidence=requirementEvidenceForSchool(coverage.schoolId)
  if(!catalog||catalog.status!=='complete')errors.push(`Requirement coverage requires a complete catalog: ${coverage.schoolId}`)
  if(catalog&&coverage.catalogProgramCount!==catalog.verifiedCount)errors.push(`Requirement coverage catalog count mismatch: ${coverage.schoolId}`)
  if(coverage.applicableProgramCount+coverage.notApplicableProgramCount!==coverage.catalogProgramCount)errors.push(`Requirement program denominator failed: ${coverage.schoolId}`)
  if(coverage.evidenceCount!==evidence.length)errors.push(`Requirement evidence count mismatch: ${coverage.schoolId}`)
  const slots=new Set(evidence.map(record=>`${record.canonicalProgramKey.toLowerCase().replace(/\/$/,'')}::${record.field}`))
  const unresolved=programRequirementSnapshot.unresolved.filter(record=>record.schoolId===coverage.schoolId)
  const unresolvedSlots=new Set(unresolved.map(record=>`${record.programUrl.toLowerCase().replace(/\/$/,'')}::${record.field}`))
  const expected=coverage.applicableProgramCount*coverage.requiredFields.length+coverage.notApplicableProgramCount
  if(expected!==slots.size+unresolvedSlots.size)errors.push(`Requirement field invariant failed: ${coverage.schoolId}`)
  if(coverage.status==='complete'&&coverage.unresolvedCount!==0)errors.push(`Complete requirement coverage has unresolved fields: ${coverage.schoolId}`)
  if(coverage.unresolvedCount!==unresolved.length)errors.push(`Requirement unresolved count mismatch: ${coverage.schoolId}`)
}

const rankingKeys=new Set<string>()
const schoolNamesByNormalizedName=new Map<string,Set<string>>()
for(const school of allSchools)for(const name of [school.name,...school.aliases]){
  const key=normalize(name);const owners=schoolNamesByNormalizedName.get(key)||new Set<string>();owners.add(school.id);schoolNamesByNormalizedName.set(key,owners)
}
const rankedPublisherEntityOwners=new Map<string,Set<string>>()
for(const ranking of institutionRankingEvidence){
  const key=[ranking.schoolId,ranking.publisher,ranking.rankingName,ranking.dimension,ranking.subject||'',ranking.editionYear].join('::')
  if(rankingKeys.has(key))errors.push(`Duplicate institution ranking evidence: ${key}`)
  rankingKeys.add(key)
  if(!ids.has(ranking.schoolId))errors.push(`Ranking references missing school: ${ranking.id}`)
  if(!ranking.sourceUrl.startsWith('https://')||!/^\d{4}-\d{2}-\d{2}$/.test(ranking.checkedAt))errors.push(`Invalid ranking source/date: ${ranking.id}`)
  if(!ranking.sourceInstitutionName||!ranking.sourceInstitutionUrl.startsWith('https://'))errors.push(`Ranking lacks publisher entity identity: ${ranking.id}`)
  if(ranking.matchConfidence<.9)errors.push(`Ranking publisher entity match too weak: ${ranking.id}`)
  const publisherEntityOwners=schoolNamesByNormalizedName.get(normalize(ranking.sourceInstitutionName))
  if(publisherEntityOwners&&!publisherEntityOwners.has(ranking.schoolId)&&publisherEntityOwners.size===1)errors.push(`Ranking publisher entity belongs to another knowledge-base institution: ${ranking.id} (${ranking.sourceInstitutionName} -> ${[...publisherEntityOwners][0]}, stored under ${ranking.schoolId})`)
  if(ranking.sourceEntityId&&(ranking.rankType==='exact'||ranking.rankType==='tied'||ranking.rankType==='band')){
    const entityKey=`${ranking.publisher}::${ranking.sourceEntityId}`;const owners=rankedPublisherEntityOwners.get(entityKey)||new Set<string>();owners.add(ranking.schoolId);rankedPublisherEntityOwners.set(entityKey,owners)
  }
  if(ranking.confidence<.8)errors.push(`Ranking confidence too low: ${ranking.id}`)
  if((ranking.rankType==='exact'||ranking.rankType==='tied')&&(!ranking.rank||ranking.rank<1))errors.push(`Exact/tied ranking lacks rank: ${ranking.id}`)
  if(ranking.rankType==='band'&&!ranking.band)errors.push(`Band ranking lacks band: ${ranking.id}`)
  if((ranking.rankType==='not-ranked'||ranking.rankType==='not-published')&&(ranking.rank!==undefined||ranking.band!==undefined))errors.push(`Non-ranked status carries a rank: ${ranking.id}`)
}
for(const [entityKey,owners] of rankedPublisherEntityOwners)if(owners.size>1)errors.push(`Publisher entity is assigned to multiple institutions: ${entityKey} -> ${[...owners].join(', ')}`)
for(const coverage of institutionRankingSnapshot.coverage){
  if(!ids.has(coverage.schoolId))errors.push(`Ranking coverage references missing school: ${coverage.schoolId}`)
  if(new Set(coverage.targetYears).size!==5)errors.push(`Ranking coverage must target five editions: ${coverage.schoolId}/${coverage.publisher}`)
  if(coverage.verifiedYears.some(year=>!coverage.targetYears.includes(year)))errors.push(`Ranking coverage contains an out-of-scope year: ${coverage.schoolId}/${coverage.publisher}`)
  if(coverage.status==='complete'&&new Set(coverage.verifiedYears).size!==5)errors.push(`Complete ranking coverage lacks five editions: ${coverage.schoolId}/${coverage.publisher}`)
}

const costKeys=new Set<string>()
for(const cost of programCostEvidence){
  const canonical=`${cost.schoolId}::${cost.canonicalProgramKey.toLowerCase().replace(/\/$/,'')}`
  if(costKeys.has(canonical)) errors.push(`Duplicate program cost evidence: ${canonical}`)
  costKeys.add(canonical)
  if(!ids.has(cost.schoolId)) errors.push(`Program cost references missing school: ${cost.id}`)
  if(!cost.programUrl.startsWith('https://')||!cost.sourceUrl.startsWith('https://')) errors.push(`Program cost lacks official HTTPS source: ${cost.id}`)
  if(!/^\d{4}-\d{2}-\d{2}$/.test(cost.checkedAt)) errors.push(`Invalid program cost checkedAt: ${cost.id}`)
  if(cost.confidence<.8) errors.push(`Program cost confidence too low: ${cost.id}`)
  const monetary=cost.status==='verified-fixed'||cost.status==='verified-range'||cost.status==='verified-indicative'
  const zeroTuition=cost.status==='verified-fixed'&&cost.min===0&&cost.max===0&&/\b(?:no tuition|tuition (?:is|=) (?:EUR )?0|does not charge any tuition)\b/i.test(`${cost.feeBasis} ${cost.rawStatement}`)
  if(monetary&&(!cost.currency||cost.min===undefined||cost.max===undefined||cost.min<0||cost.max<cost.min||(!zeroTuition&&cost.min===0))) errors.push(`Invalid monetary program cost: ${cost.id}`)
  if(!monetary&&(!cost.rawStatement||cost.rawStatement.length<8)) errors.push(`Non-monetary program cost lacks official statement: ${cost.id}`)
  const identity=undergraduateProgramIdentities.find(program=>program.schoolId===cost.schoolId&&programIdentityKey(program)===normalizeProgramIdentityKey(cost.canonicalProgramKey))
  if(!identity) errors.push(`Program cost does not map to an exact catalog identity: ${cost.id}`)
}

for(const school of allSchools){
  const feeCoverage=programCostCoverageForSchool(school.id);if(!feeCoverage)continue
  const evidence=costEvidenceForSchool(school.id);const catalog=programCatalogCoverageForSchool(school.id)
  if(feeCoverage.evidenceCount!==evidence.length) errors.push(`Fee evidence count mismatch for ${school.id}: coverage=${feeCoverage.evidenceCount}, records=${evidence.length}`)
  if(catalog){
    const verifiedOnlyDenominator=feeCoverage.catalogProgramCount===catalog.verifiedCount&&feeCoverage.excludedCount===0
    const discoveredDenominator=feeCoverage.catalogProgramCount===catalog.discoveredCount&&feeCoverage.excludedCount===catalog.excludedCount
    if(!verifiedOnlyDenominator&&!discoveredDenominator) errors.push(`Fee coverage catalog count mismatch for ${school.id}: coverage=${feeCoverage.catalogProgramCount} (${feeCoverage.excludedCount} excluded), catalog=${catalog.discoveredCount} discovered / ${catalog.verifiedCount} verified / ${catalog.excludedCount} excluded`)
    if(feeCoverage.evidenceCount+feeCoverage.excludedCount+feeCoverage.unresolvedCount!==feeCoverage.catalogProgramCount) errors.push(`Fee coverage invariant failed for ${school.id}`)
  }else if(feeCoverage.catalogProgramCount!==0) errors.push(`Discovery-only fee evidence claims a catalog denominator: ${school.id}`)
  if(feeCoverage.status==='complete'&&(feeCoverage.unresolvedCount!==0||catalog?.status!=='complete')) errors.push(`Complete fee coverage requires complete catalog and zero unresolved programs: ${school.id}`)
}

const inactiveCatalogSchools=new Set(programCatalogCoverage.filter(catalog=>catalog.status==='complete'&&['merged','closed','non-degree-granting'].includes(catalog.lifecycleStatus||'current')).map(catalog=>catalog.schoolId))
const programCoveredSchools=new Set([...undergraduateProgramIdentities.map(program=>program.schoolId),...reviewedPrograms.map(program=>program.schoolId),...inactiveCatalogSchools])
const missingProgramSchools=allSchools.filter(school=>!programCoveredSchools.has(school.id))
const completeCatalogs=allSchools.filter(school=>programCatalogCoverageForSchool(school.id)?.status==='complete')
const partialCatalogs=allSchools.filter(school=>programCatalogCoverageForSchool(school.id)?.status==='partial')

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(`Validated ${allSchools.length} unique institutions (${catalogSchools.length} institution identities with registry/homepage evidence; ${reviewedSchools.length} planning seed records).`)
console.log(`Validated ${reviewedPrograms.length} program-level recommendation records.`)
console.log(`Validated ${institutionRankingEvidence.length} publisher-specific institution ranking records.`)
console.log(`Validated ${undergraduateProgramIdentities.length} exact undergraduate program identities.`)
console.log(`Validated ${programCostEvidence.length} exact program-level fee evidence records.`)
console.log(`Validated ${programRequirementEvidence.length} exact program application-field evidence records.`)
console.log(`Catalog governance: ${completeCatalogs.length} complete, ${partialCatalogs.length} partial, ${missingProgramSchools.length} without an exact undergraduate identity.`)
if(missingProgramSchools.length) console.warn(`Coverage debt (${missingProgramSchools.length} institutions): ${missingProgramSchools.map(school=>school.name).join(', ')}`)
