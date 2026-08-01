import { allSchools } from '../src/data/schools'
import { programCatalogCoverageForSchool, programIdentitiesForSchool } from '../src/data/programIdentities'

const groups={complete:[] as string[],partial:[] as string[],missing:[] as string[],failed:[] as string[]}
for(const school of allSchools){
  const coverage=programCatalogCoverageForSchool(school.id)
  const count=programIdentitiesForSchool(school.id).length
  if(!coverage){groups.missing.push(`${school.name} (${school.id})`);continue}
  const line=`${school.name} (${school.id}): ${count} records · ${coverage.catalogAcademicYear} · ${coverage.catalogUrl||'no catalog URL'}`
  if(coverage.status==='complete')groups.complete.push(line)
  else if(coverage.status==='failed')groups.failed.push(line)
  else groups.partial.push(line)
}
console.log(`Complete institution catalogs: ${groups.complete.length}`)
groups.complete.forEach(value=>console.log(`  ${value}`))
console.log(`Partial institution catalogs: ${groups.partial.length}`)
groups.partial.forEach(value=>console.log(`  ${value}`))
console.log(`Failed institution catalogs: ${groups.failed.length}`)
groups.failed.forEach(value=>console.log(`  ${value}`))
console.log(`No catalog records: ${groups.missing.length}`)
groups.missing.forEach(value=>console.log(`  ${value}`))
if(process.argv.includes('--require-complete')&&(groups.partial.length||groups.missing.length||groups.failed.length))process.exit(1)
