import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'burial_log'
export const ENTITY = '墓葬登记'
export const NAME = '墓葬登记'
export const OPERATION_TERM = "标记发掘中"
export const FIELDS = ["墓号", "墓葬形制", "开口层位", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["墓号", "墓葬形制", "开口层位"]
export const STATUS_ORDER = ["待发掘", "发掘中", "已清理", "已回填"]
export const ACTION_RULES: Record<string, string> = {"标记发掘中": "发掘中", "完成清理": "已清理", "登记回填": "已回填"}

const VALID_BURIAL_TYPES = ['土坑墓', '砖室墓', '石室墓', '瓮棺葬', '洞室墓', '积石墓', '其他']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const burialType = (values['墓葬形制'] || '').trim()
  if (burialType && !VALID_BURIAL_TYPES.includes(burialType)) {
    warnings.push(`墓葬形制应为${VALID_BURIAL_TYPES.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const layer = (values['开口层位'] || '').trim()
  if (layer) {
    const strata = listRows('stratum_log')
    const relatedStrata = strata.filter(row =>
      String(row['地层编号'] || '').includes(layer) || (String(row['备注'] || '') + String(row['土色'] || '')).includes(layer)
    )
    if (!relatedStrata.length && strata.length > 0) {
      issues.push('墓葬开口层位未在地层登记中找到对应层位')
    }
  }
  const remark = (values['备注'] || '').trim()
  if (remark) {
    const features = listRows('feature_log')
    const relatedFeatures = features.filter(row => String(row['遗迹类型'] || '') === '墓葬')
    if (!relatedFeatures.length && features.length > 0) {
      issues.push('遗迹记录中未登记墓葬类遗迹')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const active = rows.filter(row => row.status === '发掘中').length
  const cleaned = rows.filter(row => row.status === '已清理').length
  const backfilled = rows.filter(row => row.status === '已回填').length
  const typeDist: Record<string, number> = {}
  for (const row of rows) {
    const t = String(row['墓葬形制'] || '未知')
    typeDist[t] = (typeDist[t] || 0) + 1
  }
  const relatedFeatures = listRows('feature_log').filter(row => String(row['遗迹类型'] || '') === '墓葬').length
  return {
    activeBurials: active,
    cleanedBurials: cleaned,
    backfilledBurials: backfilled,
    burialTypeDistribution: typeDist,
    relatedFeatures,
    cleanRate: rows.length ? Math.round(cleaned / rows.length * 10000) / 100 : 0,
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
  for (const row of rows) {
    const burialType = String(row['墓葬形制'] || '')
    const layer = String(row['开口层位'] || '')
    if (burialType && !VALID_BURIAL_TYPES.includes(burialType)) {
      anomalies.push({ rowId: Number(row.id), message: `墓葬形制"${burialType}"未识别` })
    }
    if (!layer) {
      anomalies.push({ rowId: Number(row.id), message: '开口层位信息缺失' })
    }
  }
  return anomalies
}