import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'backfill_log'
export const ENTITY = '回填记录'
export const NAME = '回填记录'
export const OPERATION_TERM = "登记回填"
export const FIELDS = ["探方编号", "回填日期", "回填方式", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["探方编号", "回填日期", "回填方式"]
export const STATUS_ORDER = ["待回填", "已回填", "已验收", "已复核"]
export const ACTION_RULES: Record<string, string> = {"登记回填": "已回填", "申请验收": "已验收", "复核记录": "已复核"}

const VALID_BACKFILL_METHODS = ['原土回填', '分层回填', '砂土回填', '机械回填', '保护性回填']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const method = (values['回填方式'] || '').trim()
  if (method && !VALID_BACKFILL_METHODS.includes(method)) {
    warnings.push(`回填方式应为${VALID_BACKFILL_METHODS.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const gridId = (values['探方编号'] || '').trim()
  if (gridId) {
    const units = listRows('excav_unit')
    const relatedUnit = units.find(row => String(row['探方编号'] || '') === gridId)
    if (!relatedUnit && units.length > 0) {
      issues.push('该探方编号未在发掘单元中找到')
    }
    if (relatedUnit && (relatedUnit.status === '待开启' || relatedUnit.status === '发掘中')) {
      issues.push('该探方尚未完成发掘，不可回填')
    }
    const strata = listRows('stratum_log')
    const unsubmitted = strata.filter(row =>
      String(row['备注'] || '').includes(gridId) && row.status === '待登记'
    )
    if (unsubmitted.length) {
      issues.push(`有${unsubmitted.length}层地层未登记，回填前需完成登记`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const backfilled = rows.filter(row => row.status === '已回填').length
  const accepted = rows.filter(row => row.status === '已验收').length
  const reviewed = rows.filter(row => row.status === '已复核').length
  const methodDist: Record<string, number> = {}
  for (const row of rows) {
    const m = String(row['回填方式'] || '未知')
    methodDist[m] = (methodDist[m] || 0) + 1
  }
  const relatedUnits = listRows('excav_unit').filter(row =>
    rows.some(b => String(row['探方编号'] || '').includes(String(b['探方编号'] || '')))
  ).length
  return {
    backfilledCount: backfilled,
    acceptedCount: accepted,
    reviewedCount: reviewed,
    acceptanceRate: backfilled ? Math.round(accepted / backfilled * 10000) / 100 : 0,
    methodDistribution: methodDist,
    relatedUnits,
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
    const method = String(row['回填方式'] || '')
    const gridId = String(row['探方编号'] || '')
    if (method && !VALID_BACKFILL_METHODS.includes(method)) {
      anomalies.push({ rowId: Number(row.id), message: `回填方式"${method}"未识别` })
    }
    if (!gridId) {
      anomalies.push({ rowId: Number(row.id), message: '探方编号为空' })
    }
    if (row.status === '待回填') {
      const units = listRows('excav_unit').filter(r => r.status === '已完成')
      if (units.length > 0 && !units.some(r => String(r['探方编号'] || '') === gridId)) {
        anomalies.push({ rowId: Number(row.id), message: `探方${gridId}尚未完成发掘，不应标记为待回填` })
      }
    }
  }
  return anomalies
}
