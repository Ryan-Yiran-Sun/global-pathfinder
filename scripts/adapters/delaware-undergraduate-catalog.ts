import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { allSchools } from '../../src/data/schools'
import type { UndergraduateProgramIdentity } from '../../src/types'
import {
  canonicalCatalogUrl,
  catalogSlug,
  catalogSubjectAreas,
  currentHongKongDate,
  importCatalogReconciliation,
  type CatalogExclusion,
  type CatalogReconciliation,
  writeCatalogAudit,
} from '../lib/catalog-reconciliation'

type DirectoryRow = { college: string; category: string; name: string; poid: number }

const schoolId = 'catalog-united-states-48'
const schoolName = 'University of Delaware'
const catalogUrl = 'https://catalog.udel.edu/content.php?catoid=97&navoid=35890'
const textMirrorUrl = `https://r.jina.ai/http://catalog.udel.edu/content.php?catoid=97&navoid=35890`
const evidencePath = resolve(process.cwd(), 'docs/catalog-evidence/delaware/2026-27-programs.md')
const auditPath = resolve(process.cwd(), 'docs/delaware-undergraduate-catalog-audit.json')
const checkedAt = currentHongKongDate()

const parseDirectory = (markdown: string): DirectoryRow[] => {
  const programs = markdown.slice(markdown.indexOf('# Programs'))
  if (!programs) throw new Error('Delaware official Programs heading was not found.')
  const token = /## ([^#*\n]+)|\*\*([^*]+)\*\*|\[([^\]]+)\]\(http:\/\/catalog\.udel\.edu\/preview_program\.php\?catoid=97&poid=(\d+)&returnto=35890\)/g
  const rows: DirectoryRow[] = []
  let college = ''
  let category = ''
  for (const match of programs.matchAll(token)) {
    if (match[1]) college = match[1].trim()
    else if (match[2]) category = match[2].trim()
    else rows.push({ college, category, name: match[3], poid: Number(match[4]) })
  }
  return rows
}

const loadEvidence = async () => {
  if (process.argv.includes('--refresh')) {
    const response = await fetch(textMirrorUrl, { headers: { Accept: 'text/plain' } })
    if (!response.ok) throw new Error(`Delaware official directory mirror returned ${response.status}.`)
    const markdown = await response.text()
    await mkdir(dirname(evidencePath), { recursive: true })
    await writeFile(evidencePath, markdown)
    return markdown
  }
  return readFile(evidencePath, 'utf8')
}

const main = async () => {
  const school = allSchools.find(record => record.id === schoolId)
  if (!school || school.name !== schoolName) throw new Error(`Delaware application identity mismatch (${school?.name || 'missing'}).`)
  const rows = parseDirectory(await loadEvidence())
  const uniquePoids = new Set(rows.map(row => row.poid))
  if (rows.length !== 977 || uniquePoids.size !== 977) throw new Error(`Delaware denominator drift: expected 977 unique official rows, received ${rows.length}/${uniquePoids.size}.`)

  const records: UndergraduateProgramIdentity[] = []
  const exclusions: CatalogExclusion[] = []
  const acceptedCategories = new Set(['Major', 'Honors Degree', 'Dual Degree', '4+1', '3+2'])
  const associateCredential = /\((?:AA|AS)\)$/i
  const bachelorCredential = /\((H?(?:BA|BS|BFA|BM|BLA|BSEd|BSN|BBE|BChE|BCE|BCpE|BCEM|BEE|BENE|BMSE|HBLA|HBSE|HBBE|HBCH|HBCE|HBCpE|HBCEM|HBEE|HBEN|HBMSE|HBME)(?:\/(?:MA|MS|MBA|MEd|MPP|MPA|MMSE|MSME|MSECE|MCE|BM))?)\)$/i

  for (const [index, row] of rows.entries()) {
    const programUrl = canonicalCatalogUrl(`https://catalog.udel.edu/preview_program.php?catoid=97&poid=${row.poid}&returnto=35890`)
    const credential = row.name.match(bachelorCredential)
    const genericHonorsBachelor = row.category === 'Honors Degree' && /^Honors Baccalaureate Degree(?: with Distinction)?$/.test(row.name)
    const accepted = acceptedCategories.has(row.category) && !associateCredential.test(row.name) && Boolean(credential || genericHonorsBachelor)
    if (!accepted) {
      const reason = associateCredential.test(row.name)
        ? 'Associate degree row; outside the bachelor denominator'
        : !acceptedCategories.has(row.category)
          ? `${row.category} row; not an awarded bachelor identity`
          : 'Major row without an explicit bachelor credential; a separate exact BA identity exists in the same official directory'
      exclusions.push({ officialName: row.name, url: programUrl, reason })
      continue
    }
    records.push({
      id: `program-${schoolId}-${catalogSlug(row.name)}-${String(index + 1).padStart(4, '0')}`,
      schoolId,
      officialName: row.name,
      degreeType: genericHonorsBachelor ? 'Honors bachelor degree' : `Bachelor pathway (${credential?.[1]})`,
      subjectAreas: catalogSubjectAreas(row.name),
      programUrl,
      sourceUrl: catalogUrl,
      sourceName: `${schoolName} official 2026–27 Undergraduate Catalog Programs directory`,
      checkedAt,
      status: 'verified-identity',
      discoveryMethod: 'official-course-catalog',
      confidence: 0.99,
      note: `Exact current undergraduate identity from the complete official Programs directory; official section: ${row.category}; college: ${row.college}. Accelerated pathways are retained only when the official title explicitly includes a bachelor award.`,
      canonicalProgramKey: programUrl,
      catalogAcademicYear: '2026–27',
      catalogSourceUrl: catalogUrl,
      campus: school.city,
      teachingLanguage: ['English'],
      attendanceMode: 'unknown',
      deliveryMode: 'unknown',
      currentStatus: 'current',
    })
  }

  const result: CatalogReconciliation = {
    schoolId,
    schoolName,
    catalogUrl,
    expectedDomains: ['catalog.udel.edu'],
    catalogAcademicYear: '2026–27',
    platform: 'University of Delaware Acalog complete Programs directory',
    sourceUrls: [catalogUrl],
    checkedAt,
    discoveredCount: rows.length,
    records,
    exclusions,
    unresolved: [],
    methodology: 'Reconciled every unique poid on the official current Undergraduate Catalog Programs page. Retained Major, Honors Degree, Dual Degree, 4+1 and 3+2 identities only when the title explicitly awards a bachelor credential; retained the two explicitly named Honors Baccalaureate degrees. Associate degrees, minors, certificates, courses of study, restricted-elective lists and the superseded uncredentialed duplicate major row are explicit exclusions.',
    note: `${rows.length} official rows = ${records.length} verified bachelor-level identities + ${exclusions.length} explicit exclusions + 0 unresolved.`,
  }
  if (records.length + exclusions.length !== rows.length) throw new Error('Delaware reconciliation equation failed.')
  await writeCatalogAudit(auditPath, result)
  if (!process.argv.includes('--audit-only')) await importCatalogReconciliation(result)
  process.stdout.write(`${schoolName} catalog complete: ${records.length} verified + ${exclusions.length} excluded + 0 unresolved = ${rows.length} official rows.\n`)
}

await main()
