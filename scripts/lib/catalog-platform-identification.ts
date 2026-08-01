export type CatalogPlatformFamily =
  | 'courseleaf'
  | 'acalog'
  | 'coursedog'
  | 'drupal-study-finder'
  | 'squiz-funnelback'
  | 'adobe-aem'
  | 'terminalfour'
  | 'wordpress-custom'
  | 'official-api-or-custom'

export type PlatformClassification = {
  family: CatalogPlatformFamily
  confidence: number
  signals: string[]
  reusableAdapter: string | null
  status: 'adapter-ready' | 'review-required'
}

type Rule = {
  family: CatalogPlatformFamily
  patterns: Array<{ label: string; expression: RegExp; weight: number }>
  reusableAdapter: string | null
  threshold: number
}

const rules: Rule[] = [
  {
    family: 'courseleaf',
    patterns: [
      { label: 'CourseLeaf product marker', expression: /courseleaf/i, weight: .64 },
      { label: 'CourseLeaf lfjs asset', expression: /(?:^|["'/])lfjs(?:[.\-/"'])/i, weight: .26 },
      { label: 'CourseLeaf program-page structure', expression: /(?:class=["'][^"']*\bsc_sccoursedescs\b|id=["']programrequirementstextcontainer["'])/i, weight: .24 },
    ],
    reusableAdapter: 'courseleaf-programs-catalog',
    threshold: .76,
  },
  {
    family: 'acalog',
    patterns: [
      { label: 'Acalog product marker', expression: /acalog/i, weight: .62 },
      { label: 'Acalog preview_program route', expression: /preview_program\.php/i, weight: .3 },
      { label: 'Acalog catalog identifier', expression: /(?:catoid|navoid)=\d+/i, weight: .22 },
    ],
    reusableAdapter: 'acalog-program-list',
    threshold: .76,
  },
  {
    family: 'coursedog',
    patterns: [
      { label: 'Coursedog product marker', expression: /coursedog/i, weight: .68 },
      { label: 'Coursedog catalog asset/API', expression: /(?:app|api)\.coursedog\.com|cdn\.coursedog/i, weight: .3 },
    ],
    reusableAdapter: 'courseleaf-programs-catalog:coursedog-mode',
    threshold: .76,
  },
  {
    family: 'drupal-study-finder',
    patterns: [
      { label: 'Drupal settings', expression: /drupal-settings-json|data-drupal-selector/i, weight: .48 },
      { label: 'Drupal public asset path', expression: /sites\/(?:default|[^/"']+)\/files/i, weight: .2 },
      { label: 'Study finder/view contract', expression: /(?:study|course|program(?:me)?)\s*(?:finder|search)|views-exposed-form/i, weight: .24 },
    ],
    reusableAdapter: 'drupal-study-finder',
    threshold: .76,
  },
  {
    family: 'squiz-funnelback',
    patterns: [
      { label: 'Funnelback search marker', expression: /funnelback/i, weight: .58 },
      { label: 'Squiz Matrix marker', expression: /squiz|matrix-assets|__data_source/i, weight: .34 },
    ],
    reusableAdapter: 'squiz-funnelback-pagination',
    threshold: .76,
  },
  {
    family: 'adobe-aem',
    patterns: [
      { label: 'Adobe Experience Manager client library', expression: /etc\.clientlibs|granite\/jquery|cq:page/i, weight: .7 },
      { label: 'AEM component contract', expression: /data-cmp-(?:is|data-layer)|core\/wcm\/components/i, weight: .22 },
    ],
    reusableAdapter: 'aem-course-search',
    threshold: .76,
  },
  {
    family: 'terminalfour',
    patterns: [
      { label: 'Terminalfour product marker', expression: /terminalfour|t4_[a-z]/i, weight: .72 },
      { label: 'Terminalfour media route', expression: /media\/(?:site|t4-media)/i, weight: .18 },
    ],
    reusableAdapter: 'terminalfour-course-index',
    threshold: .76,
  },
  {
    family: 'wordpress-custom',
    patterns: [
      { label: 'WordPress asset path', expression: /wp-(?:content|includes)/i, weight: .72 },
      { label: 'WordPress JSON API', expression: /wp-json/i, weight: .2 },
    ],
    reusableAdapter: null,
    threshold: .76,
  },
]

export const classifyCatalogPlatform = (url: string, html: string): PlatformClassification => {
  const evidence = `${url}\n${html.slice(0, 1_500_000)}`
  const candidates = rules.map(rule => {
    const matches = rule.patterns.filter(pattern => pattern.expression.test(evidence))
    const confidence = Math.min(.99, matches.reduce((sum, pattern) => sum + pattern.weight, 0))
    return { rule, matches, confidence }
  }).sort((left, right) => right.confidence - left.confidence)
  const best = candidates[0]
  if (!best || best.confidence < .48) return { family: 'official-api-or-custom', confidence: .35, signals: ['No supported public catalog platform signature found on the sampled official page'], reusableAdapter: null, status: 'review-required' }
  if (best.rule.family === 'drupal-study-finder') {
    const path = new URL(url).pathname.replace(/\/+$/, '')
    const directoryPath = /\/(?:overview|finder|search|index|programs?|programmes?|majors?|degrees?|courses?|bachelors?|undergraduate(?:-degrees?)?)$/i.test(path)
    const publishedDenominator = /(?:Result\s+\d+\s*-\s*\d+\s+of\s+\d+\s+results|\b\d+\s+(?:results|programmes|programs|majors|degrees)\b)/i.test(evidence)
    const studyFinderForm = /views-exposed-form|Find your Bachelor'?s programme|Search for a programme/i.test(evidence)
    const directoryReady = directoryPath && studyFinderForm && publishedDenominator
    return {
      family: best.rule.family,
      confidence: best.confidence,
      signals: [...best.matches.map(match => match.label), ...(directoryReady ? ['Published directory denominator'] : ['Sample is not a complete directory denominator'])],
      reusableAdapter: directoryReady ? best.rule.reusableAdapter : null,
      status: directoryReady ? 'adapter-ready' : 'review-required',
    }
  }
  return {
    family: best.rule.family,
    confidence: best.confidence,
    signals: best.matches.map(match => match.label),
    reusableAdapter: best.confidence >= best.rule.threshold ? best.rule.reusableAdapter : null,
    status: best.confidence >= best.rule.threshold && Boolean(best.rule.reusableAdapter) ? 'adapter-ready' : 'review-required',
  }
}

export const catalogLinkCandidates = (html: string, baseUrl: string) => {
  const candidates = new Set<string>()
  for (const match of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    try {
      const url = new URL(match[1].replace(/&amp;/g, '&'), baseUrl)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') continue
      const value = `${url.pathname}${url.search}`
      if (!/(?:academic-)?catalog(?:ue)?|bulletin|handbook|program(?:me)?s?(?:-a-z)?|majors?|degrees?|courses?(?:-a-z)?|study-(?:finder|options)|find-a-course/i.test(value)) continue
      url.hash = ''
      candidates.add(url.toString())
    } catch {
      // Ignore malformed navigation links.
    }
  }
  return [...candidates].slice(0, 40)
}
