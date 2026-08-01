import { readFile } from 'node:fs/promises'
import { updateJsonAtomic } from './lib/atomic-json'
import { programIdentitySnapshotPath, type CatalogSnapshot } from './lib/catalog-reconciliation'

const staleSchoolIds=new Set(['catalog-australia-20','catalog-australia-22','catalog-australia-23'])

await updateJsonAtomic<CatalogSnapshot>(programIdentitySnapshotPath,snapshot=>({
  ...snapshot,
  generatedAt:new Date().toISOString(),
  records:snapshot.records.filter(record=>!staleSchoolIds.has(record.schoolId)),
  catalogs:(snapshot.catalogs||[]).filter(record=>!staleSchoolIds.has(record.schoolId)),
  unresolved:snapshot.unresolved.filter(record=>!staleSchoolIds.has(record.schoolId)),
}))

const repaired=JSON.parse(await readFile(programIdentitySnapshotPath,'utf8')) as CatalogSnapshot
for(const schoolId of staleSchoolIds){
  if(repaired.records.some(record=>record.schoolId===schoolId)||repaired.catalogs?.some(record=>record.schoolId===schoolId)){
    throw new Error(`Failed to remove stale catalog ownership for ${schoolId}`)
  }
}
process.stdout.write('Removed stale Tasmania/ECU/CDU catalog ownership from Australia IDs 20, 22 and 23.\n')
