type Segment = {
  id: string
  name: string
  grid: string
  start: number
  finish: number
}

export type SurveyCheck = Segment & { checkedAt: string }

const PREFIX = 'dig-recorder-webaq10076:survey-check:'

export function recordSurveyCheck(segment: Segment): void {
  const receipt = { ...segment, checkedAt: new Date().toISOString() }
  localStorage.setItem(PREFIX + segment.id, JSON.stringify(receipt))
}

export function surveyChecks(): SurveyCheck[] {
  const checks: SurveyCheck[] = []
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index)
    if (!key?.startsWith(PREFIX)) continue
    const value = localStorage.getItem(key)
    if (!value) continue
    try {
      const receipt = JSON.parse(value) as Partial<SurveyCheck> | null
      if (!receipt || typeof receipt.id !== 'string' || PREFIX + receipt.id !== key ||
          typeof receipt.name !== 'string' || typeof receipt.grid !== 'string' ||
          typeof receipt.start !== 'number' || typeof receipt.finish !== 'number' ||
          typeof receipt.checkedAt !== 'string' || !Number.isFinite(Date.parse(receipt.checkedAt))) {
        continue
      }
      checks.push(receipt as SurveyCheck)
    } catch {
      // A damaged receipt has to be rechecked in the field atlas.
    }
  }
  return checks.sort((first, second) => first.grid.localeCompare(second.grid))
}
