import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { canonicalCatalogUrl, catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

const schoolId = 'catalog-united-states-24'
const schoolName = 'Virginia Tech'
const catalogUrl = 'https://catalog.vt.edu/program-explorer/'
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/virginia-tech/2026-27-program-explorer.md')
const auditPath = resolve(process.cwd(), 'docs/virginia-tech-undergraduate-catalog-audit.json')
const checkedAt = currentHongKongDate()

const main = async () => {
  const school = allSchools.find(record => record.id === schoolId)
  if (!school || school.name !== schoolName) throw new Error(`Virginia Tech application identity mismatch (${school?.name || 'missing'}).`)
  const markdown = await readFile(evidencePath, 'utf8')
  const section = markdown.slice(markdown.indexOf('# Program Explorer'))
  const discovered = [...section.matchAll(/^\*\s+\[([^\]]+)\]\((http:\/\/catalog\.vt\.edu\/(?:undergraduate|graduate)\/[^)#]+\/?)\)$/gm)].map(match => ({ name: match[1], url: canonicalCatalogUrl(match[2]).replace(/^http:\/\//i, 'https://') }))
  const rows = [...new Map(discovered.map(row => [row.url, row])).values()]
  if (rows.length !== 622) throw new Error(`Virginia Tech denominator drift: expected 622 unique official Program Explorer URLs, received ${rows.length}.`)
  const undergraduate = rows.filter(row => row.name.endsWith('Undergraduate') && !row.name.endsWith('Minors Undergraduate'))
  const exclusions = rows.filter(row => !undergraduate.includes(row)).map(row => ({
    officialName: row.name,
    url: row.url,
    reason: row.name.endsWith('Undergraduate Minors') ? 'Undergraduate minor row' : row.name.endsWith('Associate') ? 'Associate degree row' : row.name.endsWith('Graduate Certificate') ? 'Graduate certificate row' : row.name.endsWith("Master's") ? 'Master degree row' : 'Doctoral degree row',
  }))
  const records = undergraduate.map((row, index): UndergraduateProgramIdentity => {
    const officialName = row.name.replace(/\s*Undergraduate$/, '').trim()
    return {
      id: `program-${schoolId}-${catalogSlug(officialName)}-${String(index + 1).padStart(3, '0')}`,
      schoolId,
      officialName,
      degreeType: 'Undergraduate major or option',
      subjectAreas: catalogSubjectAreas(officialName),
      programUrl: row.url,
      sourceUrl: catalogUrl,
      sourceName: `${schoolName} official 2026–27 Academic Catalog Program Explorer`,
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.99,
      note: 'Exact identity classified Undergraduate by the complete official Program Explorer. Major options are retained as distinct exact curriculum identities. No award abbreviation, cost, requirement or admission claim is inferred from the index label.',
      canonicalProgramKey: row.url,
      catalogAcademicYear: '2026–27',
      catalogSourceUrl: catalogUrl,
      campus: school.city,
      teachingLanguage: ['English'],
      attendanceMode: 'unknown',
      deliveryMode: 'unknown',
      currentStatus: 'current',
    }
  })
  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['catalog.vt.edu'],
    catalogAcademicYear: '2026–27',
    platform: 'Virginia Tech official Academic Catalog Program Explorer',
    sourceUrls: [catalogUrl],
    checkedAt,
    discoveredCount: rows.length,
    records,
    exclusions,
    unresolved: [],
    methodology: 'Reconciled every unique exact program URL in the complete 2026–27 official Program Explorer. Retained all rows explicitly classified Undergraduate, including named major options. Undergraduate minors, associate degrees, master and doctoral degrees, and graduate certificates are explicit exclusions.',
    note: `${rows.length} unique official rows = ${records.length} verified undergraduate identities + ${exclusions.length} explicit exclusions + 0 unresolved. The rendered catalog repeats tile and list views; URL deduplication removes only those exact duplicate presentations.`,
  }
  await writeCatalogAudit(auditPath, result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName} catalog complete: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved = ${rows.length} official rows.\n`)
}

await main()
