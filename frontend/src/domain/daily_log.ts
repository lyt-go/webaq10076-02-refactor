import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'daily_log'
export const ENTITY = '发掘日志'
export const NAME = '发掘日志'
export const OPERATION_TERM = "填写日志"
export const FIELDS = ["记录日期", "发掘进度", "异常说明", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["记录日期", "发掘进度", "异常说明"]
export const STATUS_ORDER = ["待填写", "已填写", "已核查", "已封存"]
export const ACTION_RULES: Record<string, string> = {"填写日志": "已填写", "核查日志": "已核查", "封存日志": "已封存"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const progress = (values['发掘进度'] || '').trim()
  if (progress && progress.length < 5) {
    warnings.push('发掘进度描述过于简略，建议详细记录')
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const progress = (values['发掘进度'] || '').trim()
  if (progress) {
    const units = listRows('excav_unit')
    const activeUnits = units.filter(row => row.status === '发掘中')
    if (!activeUnits.length && units.length > 0) {
      issues.push('当前没有任何活跃发掘单元')
    }
    const artifacts = listRows('artifact_reg')
    const todayArtifacts = artifacts.filter(row => row.status === '待登记')
    if (todayArtifacts.length) {
      issues.push(`有${todayArtifacts.length}件器物待编号，需在日志中说明`)
    }
  }
  const abnormal = (values['异常说明'] || '').trim()
  if (abnormal && abnormal.length > 0) {
    const features = listRows('feature_log')
    if (features.some(row => String(row['保存状况'] || '') === '残损')) {
      issues.push('已有残损遗迹需在异常说明中记录')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const filled = rows.filter(row => row.status === '已填写').length
  const audited = rows.filter(row => row.status === '已核查').length
  const sealed = rows.filter(row => row.status === '已封存').length
  const activeUnits = listRows('excav_unit').filter(r => r.status === '发掘中').length
  const pendingArtifacts = listRows('artifact_reg').filter(r => r.status === '待登记').length
  return {
    filledLogs: filled,
    auditedLogs: audited,
    sealedLogs: sealed,
    fillRate: rows.length ? Math.round(filled / rows.length * 10000) / 100 : 0,
    activeUnits,
    pendingArtifacts,
    auditRate: filled ? Math.round(audited / filled * 10000) / 100 : 0,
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
    const progress = String(row['发掘进度'] || '')
    if (!progress || progress.trim().length === 0) {
      anomalies.push({ rowId: Number(row.id), message: '发掘进度为空' })
    }
  }
  return anomalies
}
