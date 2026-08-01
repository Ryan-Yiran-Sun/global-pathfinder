export type FreshnessKind = 'exchange' | 'program' | 'fee' | 'requirements' | 'ranking'
export type FreshnessStatus = 'fresh' | 'review-due' | 'unknown'

export const freshnessDays: Record<FreshnessKind, number> = {
  exchange: 2,
  program: 30,
  fee: 30,
  requirements: 30,
  ranking: 120,
}

export const dataFreshness = (checkedAt: string | undefined, kind: FreshnessKind, now = new Date()): FreshnessStatus => {
  if (!checkedAt) return 'unknown'
  const checked = new Date(checkedAt)
  if (Number.isNaN(checked.getTime()) || checked.getTime() > now.getTime() + 24 * 60 * 60 * 1000) return 'unknown'
  return now.getTime() - checked.getTime() <= freshnessDays[kind] * 24 * 60 * 60 * 1000 ? 'fresh' : 'review-due'
}
