import { canonicalCatalogUrl } from './catalog-reconciliation'

export type CourseLeafFilterRule = string[][]
export type CourseLeafFilterRow = {
  name: string
  url: string
  classes: string[]
  keywords: string[]
  classification: 'accepted-bachelor' | 'excluded-non-bachelor'
  reason?: string
}

const decode = (value: string) => value
  .replace(/&#8203;|&ZeroWidthSpace;/gi, '')
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()

export const courseLeafFilterIds = (html: string) => {
  const labels = new Map<string, string>()
  for (const match of html.matchAll(/<input[^>]+id=["'](filter_\d+)["'][^>]*>[\s\S]*?<label[^>]+for=["']\1["'][^>]*>([\s\S]*?)<\/label>/gi)) {
    labels.set(decode(match[2]).toLowerCase(), match[1])
  }
  return labels
}

export const resolveCourseLeafFilterRule = (html: string, labelGroups: string[][]): CourseLeafFilterRule => {
  const labels = courseLeafFilterIds(html)
  return labelGroups.map(group => {
    const ids = group.map(label => labels.get(label.toLowerCase())).filter((id): id is string => Boolean(id))
    if (!ids.length) throw new Error(`CourseLeaf directory is missing required filter label group: ${group.join(' | ')}`)
    return ids
  })
}

export const parseCourseLeafFilterDirectory = (html: string, origin: string, rule: CourseLeafFilterRule) => {
  if (!/courseleaf/i.test(html)) throw new Error('Official directory does not expose the expected CourseLeaf platform identity.')
  const rows: CourseLeafFilterRow[] = []
  for (const match of html.matchAll(/<li[^>]+class=["']([^"']*\bitem\b[^"']*)["'][^>]*>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*>[\s\S]*?<span[^>]+class=["']title["'][^>]*>([\s\S]*?)<\/span>([\s\S]*?)<\/li>/gi)) {
    const classes = match[1].split(/\s+/).filter(Boolean)
    const classSet = new Set(classes)
    const accepted = rule.every(group => group.some(id => classSet.has(id)))
    rows.push({
      name: decode(match[3]),
      url: canonicalCatalogUrl(new URL(decode(match[2]), origin).toString()),
      classes,
      keywords: [...match[4].matchAll(/<span[^>]+class=["'][^"']*keyword[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)].map(keyword => decode(keyword[1])),
      classification: accepted ? 'accepted-bachelor' : 'excluded-non-bachelor',
      reason: accepted ? undefined : 'Official CourseLeaf directory row falls outside the configured undergraduate bachelor/major filters.',
    })
  }
  if (!rows.length) throw new Error('CourseLeaf directory exposed no filterable program rows.')
  const byUrl = new Map<string, CourseLeafFilterRow>()
  for (const row of rows) {
    const key = row.url.toLowerCase()
    const previous = byUrl.get(key)
    if (!previous) { byUrl.set(key, row); continue }
    if (previous.name !== row.name || previous.classification !== row.classification) throw new Error(`Conflicting CourseLeaf rows share ${row.url}; duplicate identities require review.`)
  }
  return [...byUrl.values()]
}
