import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'public_plan'
export const ENTITY = '公众展示'
export const NAME = '公众展示'
export const OPERATION_TERM = "发布展示计划"
export const FIELDS = ["展示主题", "开放日期", "参观路线", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["展示主题", "开放日期", "参观路线"]
export const STATUS_ORDER = ["待规划", "已发布", "已取消", "已闭幕"]
export const ACTION_RULES: Record<string, string> = {"发布展示计划": "已发布", "取消展示": "已取消", "闭幕归档": "已闭幕"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const route = (values['参观路线'] || '').trim()
  if (route && route.length < 4) {
    warnings.push('参观路线描述过于简略，需注明途经探方编号')
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const route = (values['参观路线'] || '').trim()
  const topic = (values['展示主题'] || '').trim()
  if (route) {
    const units = listRows('excav_unit')
    const routeUnits = units.filter(row =>
      String(row['探方编号'] || '').includes(route) || route.includes(String(row['探方编号'] || ''))
    )
    if (!routeUnits.length && units.length > 0) {
      issues.push('参观路线未经过任何发掘单元')
    }
  }
  if (topic) {
    const artifacts = listRows('artifact_reg')
    const storedArtifacts = artifacts.filter(r => r.status !== '已入库')
    if (storedArtifacts.length) {
      issues.push(`有${storedArtifacts.length}件器物尚未入库，展示可能影响安全`)
    }
    const conservations = listRows('conservation')
    const incompleteCons = conservations.filter(r => r.status === '处理中')
    if (incompleteCons.length) {
      issues.push(`有${incompleteCons.length}件器物保护未完成，不宜展示`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const published = rows.filter(row => row.status === '已发布').length
  const cancelled = rows.filter(row => row.status === '已取消').length
  const closed = rows.filter(row => row.status === '已闭幕').length
  const storedArtifacts = listRows('artifact_reg').filter(r => r.status === '已入库').length
  const completedConservations = listRows('conservation').filter(r => r.status === '已完成' || r.status === '已移交').length
  return {
    publishedPlans: published,
    cancelledPlans: cancelled,
    closedPlans: closed,
    storedArtifacts,
    completedConservations,
    exhibitionRate: rows.length ? Math.round(published / rows.length * 10000) / 100 : 0,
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
    const topic = String(row['展示主题'] || '')
    const route = String(row['参观路线'] || '')
    if (!topic) {
      anomalies.push({ rowId: Number(row.id), message: '展示主题为空' })
    }
    if (!route) {
      anomalies.push({ rowId: Number(row.id), message: '参观路线为空' })
    }
    if (row.status === '已发布') {
      const conservations = listRows('conservation')
      const incomplete = conservations.filter(r => r.status === '处理中')
      if (incomplete.length) {
        anomalies.push({ rowId: Number(row.id), message: `展示发布时仍有${incomplete.length}件器物保护未完成` })
      }
    }
  }
  return anomalies
}