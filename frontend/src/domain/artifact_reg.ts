import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'artifact_reg'
export const ENTITY = '器物登记'
export const NAME = '器物登记'
export const OPERATION_TERM = "分配编号"
export const FIELDS = ["器物编号", "出土位置", "器物类型", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["器物编号", "出土位置", "器物类型"]
export const STATUS_ORDER = ["待登记", "已编号", "已入库", "已借出"]
export const ACTION_RULES: Record<string, string> = {"分配编号": "已编号", "登记入库": "已入库", "办理借出": "已借出"}

const VALID_ARTIFACT_TYPES = ['陶器', '瓷器', '青铜器', '玉器', '石器', '骨器', '铁器', '钱币', '其他']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const artifactId = (values['器物编号'] || '').trim()
  if (artifactId && !/^AR-\d{4}$/.test(artifactId)) {
    warnings.push('器物编号格式应为AR-XXXX')
  }
  const artifactType = (values['器物类型'] || '').trim()
  if (artifactType && !VALID_ARTIFACT_TYPES.includes(artifactType)) {
    warnings.push(`器物类型应为${VALID_ARTIFACT_TYPES.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const location = (values['出土位置'] || '').trim()
  const artifactId = (values['器物编号'] || '').trim()
  if (location) {
    const strata = listRows('stratum_log')
    const relatedStrata = strata.filter(row =>
      String(row['地层编号'] || '').includes(location) || location.includes(String(row['地层编号'] || ''))
    )
    if (!relatedStrata.length && strata.length > 0) {
      issues.push('出土位置未在地层登记中找到对应层位')
    }
  }
  if (artifactId) {
    const conservations = listRows('conservation')
    const relatedConservations = conservations.filter(row =>
      String(row['器物编号'] || '').includes(artifactId)
    )
    if (relatedConservations.length) {
      issues.push(`该器物已有${relatedConservations.length}条保护记录`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const numbered = rows.filter(row => row.status === '已编号').length
  const stored = rows.filter(row => row.status === '已入库').length
  const lent = rows.filter(row => row.status === '已借出').length
  const typeDist: Record<string, number> = {}
  for (const row of rows) {
    const t = String(row['器物类型'] || '未知')
    typeDist[t] = (typeDist[t] || 0) + 1
  }
  const relatedConservations = listRows('conservation').filter(row =>
    rows.some(artifact => String(row['器物编号'] || '').includes(String(artifact['器物编号'] || '')))
  ).length
  return {
    numberedArtifacts: numbered,
    storedArtifacts: stored,
    lentArtifacts: lent,
    storageRate: rows.length ? Math.round(stored / rows.length * 10000) / 100 : 0,
    artifactTypeDistribution: typeDist,
    relatedConservations,
    catalogCompleteness: rows.length ? Math.round(numbered / rows.length * 100) : 0,
  }
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}聚合快照`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
    aggregations: aggregations(rows),
  }
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function detectAnomalies(rows: EntryRow[]): { rowId: number; message: string }[] {
  const anomalies: { rowId: number; message: string }[] = []
  const seenIds = new Map<string, number>()
  for (const row of rows) {
    const artifactId = String(row['器物编号'] || '')
    const artifactType = String(row['器物类型'] || '')
    if (artifactId) {
      const c = (seenIds.get(artifactId) || 0) + 1
      seenIds.set(artifactId, c)
    }
    if (artifactType && !VALID_ARTIFACT_TYPES.includes(artifactType)) {
      anomalies.push({ rowId: Number(row.id), message: `器物类型"${artifactType}"未识别` })
    }
  }
  for (const row of rows) {
    const artifactId = String(row['器物编号'] || '')
    if (artifactId && (seenIds.get(artifactId) || 0) > 1) {
      anomalies.push({ rowId: Number(row.id), message: `器物编号${artifactId}存在重复` })
    }
  }
  return anomalies
}
