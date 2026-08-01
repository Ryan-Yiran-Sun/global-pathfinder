import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { ProgramCatalogCoverage, ProgramCostCoverage, ProgramCostEvidence, UndergraduateProgramIdentity } from '../../src/types'
import { currentHongKongDate } from '../lib/catalog-reconciliation'

type IdentitySnapshot = {
  generatedAt: string
  checkedAt: string
  records: UndergraduateProgramIdentity[]
  catalogs?: ProgramCatalogCoverage[]
}
type CostSnapshot = {
  generatedAt: string
  checkedAt: string
  records: ProgramCostEvidence[]
  coverage: ProgramCostCoverage[]
  unresolved: Array<{ schoolId: string; programUrl: string; reason: string; checkedAt: string }>
}
type CatalogAudit = Record<string, unknown> & { discoveredCount: number }

const schoolId = 'qut'
const root = process.cwd()
const identityPath = resolve(root, 'src/data/program-identities.verified.json')
const costPath = resolve(root, 'src/data/program-cost-evidence.verified.json')
const auditPath = resolve(root, 'docs/qut-undergraduate-catalog-audit.json')
const checkedAt = currentHongKongDate()
const canonical = (value: string) => {
  const url = new URL(value)
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/$/, '')
}
const migrations = new Map([
  ['https://www.qut.edu.au/courses/bachelor-of-design-fashion', {
    officialName: 'Bachelor of Design (Fashion Design)',
    programUrl: 'https://www.qut.edu.au/courses/bachelor-of-design-fashion-design',
  }],
  ['https://www.qut.edu.au/courses/bachelor-of-design-international-fashion', {
    officialName: 'Bachelor of Design - International (Fashion Design)',
    programUrl: 'https://www.qut.edu.au/courses/bachelor-of-design-international-fashion-design',
  }],
])
const retiredUrl = 'https://www.qut.edu.au/courses/bachelor-of-design-industrial-design-bachelor-of-laws-honours'
const retiredName = 'Bachelor of Design (Industrial Design)/Bachelor of Laws (Honours)'

const main = async () => {
  const identities = JSON.parse(await readFile(identityPath, 'utf8')) as IdentitySnapshot
  const qutRecords = identities.records.filter(record => record.schoolId === schoolId)
  const catalog = identities.catalogs?.find(record => record.schoolId === schoolId)
  if (!catalog || catalog.discoveredCount !== 64 || ![63, 64].includes(qutRecords.length)) throw new Error('Expected the reconciled QUT 64-row discovery ledger with either the legacy 64 or corrected 63 current identities.')

  const corrected = qutRecords.flatMap(record => {
    const oldUrl = canonical(record.programUrl)
    if (oldUrl === retiredUrl) return []
    const migration = migrations.get(oldUrl)
    if (!migration) return [record]
    const programUrl = migration.programUrl
    return [{
      ...record,
      id: record.id.replace(/fashion(?=-|$)/g, 'fashion-design'),
      officialName: migration.officialName,
      programUrl,
      canonicalProgramKey: programUrl,
      checkedAt,
      confidence: 0.99,
      note: 'Current exact official international course page confirmed after QUT renamed the Fashion major to Fashion Design and changed the canonical course slug. Historical aliases are retained only by the catalog correction audit.',
    }]
  })
  if (corrected.length !== 63 || new Set(corrected.map(record => canonical(record.programUrl))).size !== 63) throw new Error('QUT corrected current program identity invariant failed.')
  identities.records = [...identities.records.filter(record => record.schoolId !== schoolId), ...corrected].sort((a, b) => a.schoolId.localeCompare(b.schoolId) || a.officialName.localeCompare(b.officialName))
  identities.catalogs = [...(identities.catalogs || []).filter(record => record.schoolId !== schoolId), {
    ...catalog,
    status: 'complete',
    verifiedCount: 63,
    excludedCount: 1,
    checkedAt,
    methodology: 'All 64 QUT undergraduate catalog rows were re-reconciled against current exact official pages. Two Fashion course slugs were migrated to their current Fashion Design identities. One former Industrial Design/Laws double degree is explicitly excluded because its exact official page now returns 404 and it is absent from QUT current Design and Law option lists.',
    note: 'Complete current catalog: 64 discovered rows = 63 verified current exact programs + 1 explicitly retired/removed row; 0 unresolved.',
  }]
  identities.generatedAt = new Date().toISOString()
  identities.checkedAt = checkedAt
  await writeFile(identityPath, `${JSON.stringify(identities, null, 2)}\n`, 'utf8')

  const costs = JSON.parse(await readFile(costPath, 'utf8')) as CostSnapshot
  const migratedUnresolved = costs.unresolved.filter(record => record.schoolId !== schoolId || canonical(record.programUrl) !== retiredUrl).map(record => {
    if (record.schoolId !== schoolId) return record
    const migration = migrations.get(canonical(record.programUrl))
    return migration ? { ...record, programUrl: migration.programUrl, reason: 'Current exact Fashion Design international course page requires a fresh program-level fee extraction after canonical URL migration.', checkedAt } : record
  })
  const qutCosts = costs.records.filter(record => record.schoolId === schoolId)
  const qutUnresolved = migratedUnresolved.filter(record => record.schoolId === schoolId)
  if (64 !== qutCosts.length + qutUnresolved.length + 1) throw new Error(`QUT fee invariant after catalog correction failed: 64 != ${qutCosts.length} evidence + ${qutUnresolved.length} unresolved + 1 exclusion.`)
  const previousCoverage = costs.coverage.find(record => record.schoolId === schoolId)
  if (!previousCoverage) throw new Error('QUT fee coverage is missing.')
  costs.unresolved = migratedUnresolved
  costs.coverage = [...costs.coverage.filter(record => record.schoolId !== schoolId), {
    ...previousCoverage,
    catalogProgramCount: 64,
    excludedCount: 1,
    unresolvedCount: qutUnresolved.length,
    checkedAt,
    status: qutUnresolved.length ? 'partial' : 'complete',
    note: `${qutCosts.length}/64 discovered catalog rows have exact program-level international fee evidence; 1 retired program is explicitly excluded and ${qutUnresolved.length} current programs remain unresolved.`,
  }]
  costs.generatedAt = new Date().toISOString()
  costs.checkedAt = checkedAt
  await writeFile(costPath, `${JSON.stringify(costs, null, 2)}\n`, 'utf8')

  const previousAudit = JSON.parse(await readFile(auditPath, 'utf8')) as CatalogAudit
  const audit = {
    ...previousAudit,
    checkedAt,
    status: 'complete',
    discoveredCount: 64,
    verifiedCount: 63,
    excludedCount: 1,
    unresolvedCount: 0,
    methodology: 'All previously discovered QUT rows were checked against current exact pages and current Design/Law option lists. Canonical renames are migrated; a removed program is an explicit exclusion rather than an unresolved or current identity.',
    note: '64 discovered = 63 current exact programs + 1 explicit current-catalog exclusion + 0 unresolved.',
    migrations: [...migrations.entries()].map(([oldUrl, current]) => ({ oldUrl, ...current, reason: 'Current official course page and linked QUT course lists use the Fashion Design name and slug.' })),
    excluded: [{ officialName: retiredName, url: retiredUrl, reason: 'Exact official page returns 404 and the degree is absent from current QUT Design and Law course-option lists; it is not represented as a current application option.' }],
  }
  await writeFile(auditPath, `${JSON.stringify(audit, null, 2)}\n`, 'utf8')
  process.stdout.write('QUT catalog correction complete: 64 discovered = 63 current + 1 explicit exclusion; 0 unresolved.\n')
}

await main()
