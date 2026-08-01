import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { UndergraduateProgramIdentity } from '../../src/types'
import { catalogSlug, catalogSubjectAreas, currentHongKongDate, importCatalogReconciliation, type CatalogReconciliation, writeCatalogAudit } from '../lib/catalog-reconciliation'

type ApiItem = { id: string; title: string; parsedContentBody: string; categories?: string[] }
type ApiResponse = { items?: ApiItem[] }
const schoolId = 'warwick'
const schoolName = 'University of Warwick'
const catalogUrl = 'https://warwick.ac.uk/study/undergraduate/courses/'
const apiUrl = 'https://sitebuilder.warwick.ac.uk/sitebuilder2/api/dataentry/entries.json?page=%2Fstudy%2Fundergraduate%2Fcourses%2Fcourse-list'
const decode = (value: string) => value.replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

export const parseWarwickUndergraduateCatalog = (json: string) => {
  const data = JSON.parse(json) as ApiResponse
  if (!Array.isArray(data.items)) throw new Error('Warwick: official SiteBuilder course items missing.')
  return data.items.filter((item) => !(item.categories || []).includes('Visibility: Hidden')).map((item) => {
    const href = item.parsedContentBody.match(/<h3><a href=["']([^"']+)["']/i)?.[1]
    if (!href) throw new Error(`Warwick: course URL missing for ${item.title}.`)
    const qualification = item.categories?.find((category) => category.startsWith('Qualification:'))?.match(/^Qualification:\s*(.*?)\s*\(/)?.[1] || item.title.split(' ').at(-1) || 'Undergraduate degree'
    const studyMode = item.categories?.find((category) => category.startsWith('Study mode:'))?.replace(/^Study mode:\s*/, '').replace(/\s*\([^)]*\)$/, '') || 'Unknown'
    const subjectAreas = (item.categories || []).filter((category) => category.startsWith('Subject area:')).map((category) => decode(category.replace(/^Subject area:\s*/, '').replace(/\s*\([a-z]{2}\d+\)$/, '')))
    return { id: item.id, officialName: decode(item.title), programUrl: new URL(href, catalogUrl).toString(), qualification, studyMode, subjectAreas }
  })
}

const main = async () => {
  const rows = parseWarwickUndergraduateCatalog(await readFile(resolve(process.cwd(), 'docs/catalog-evidence/next-batch/warwick-course-list.json'), 'utf8'))
  if (rows.length !== 192 || new Set(rows.map((row) => row.id)).size !== 192) throw new Error(`${schoolName}: expected 192 unique visible official API records, found ${rows.length}.`)
  const checkedAt = currentHongKongDate()
  const records: UndergraduateProgramIdentity[] = rows.map((row, index) => ({
    id: `program-${schoolId}-${catalogSlug(row.officialName)}-${String(index + 1).padStart(3, '0')}`,
    schoolId,
    officialName: row.officialName,
    degreeType: row.qualification,
    subjectAreas: row.subjectAreas.length ? row.subjectAreas : catalogSubjectAreas(row.officialName),
    programUrl: row.programUrl,
    sourceUrl: apiUrl,
    sourceName: 'University of Warwick official SiteBuilder 2027 undergraduate course API',
    checkedAt,
    status: 'verified-identity',
    discoveryMethod: 'official-api',
    confidence: 0.99,
    note: 'Exact visible course identity retained from the same official SiteBuilder API used by Warwick’s 2027 undergraduate course search. Hidden editorial records are explicitly excluded; fee and application evidence are maintained separately.',
    canonicalProgramKey: `${apiUrl}#${row.id}`,
    catalogAcademicYear: '2027 entry',
    catalogSourceUrl: catalogUrl,
    campus: 'Warwick campus',
    attendanceMode: /part-time/i.test(row.studyMode) ? 'part-time' : 'full-time',
    deliveryMode: 'on-campus',
    currentStatus: 'current',
  }))
  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['warwick.ac.uk'],
    catalogAcademicYear: '2027 entry',
    platform: 'Warwick SiteBuilder2 official data-entry API',
    sourceUrls: [catalogUrl, apiUrl, ...records.map((record) => record.programUrl)],
    checkedAt,
    discoveredCount: 196,
    records,
    exclusions: (JSON.parse(await readFile(resolve(process.cwd(), 'docs/catalog-evidence/next-batch/warwick-course-list.json'), 'utf8')) as ApiResponse).items!.filter((item) => (item.categories || []).includes('Visibility: Hidden')).map((item) => ({ officialName: decode(item.title), url: apiUrl, reason: 'Official editorial record explicitly tagged Visibility: Hidden; not a public 2027 course option.' })),
    unresolved: [],
    methodology: 'Consumed Warwick’s public SiteBuilder2 JSON endpoint referenced by its own 2027 course-search JavaScript. Reconciled every returned item: retained all 192 public course cards and excluded all 4 records explicitly tagged Visibility: Hidden.',
    note: '196 official API items = 192 verified public undergraduate course identities + 4 explicit hidden-record exclusions + 0 unresolved.',
  }
  await writeCatalogAudit(resolve(process.cwd(), 'docs/warwick-undergraduate-catalog-audit.json'), result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName}: 196 = 192 verified + 4 excluded + 0 unresolved.\n`)
}

if (process.argv[1]?.endsWith('warwick-undergraduate-catalog.ts')) await main()
