import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'research_note'
export const ENTITY = '研究札记'
export const NAME = '研究札记'
export const OPERATION_TERM = "完善札记"
export const FIELDS = ["主题", "记录日期", "关联探方", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["主题", "记录日期", "关联探方"]
export const STATUS_ORDER = ["草稿", "已完善", "已引用", "已归档"]
export const ACTION_RULES: Record<string, string> = {"完善札记": "已完善", "标记引用": "已引用", "归档札记": "已归档"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const topic = (values['主题'] || '').trim()
  if (topic && topic.length < 4) {
    warnings.push('研究生题描述过于简略，建议详细记录')
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const gridId = (values['关联探方'] || '').trim()
  const topic = (values['主题'] || '').trim()
  if (gridId) {
    const units = listRows('excav_unit')
    const relatedUnit = units.find(row => String(row['探方编号'] || '') === gridId)
    if (!relatedUnit && units.length > 0) {
      issues.push('关联探方未在发掘单元中找到')
    }
  }
  if (topic) {
    const artifacts = listRows('artifact_reg')
    const relatedArtifacts = artifacts.filter(row =>
      String(row['器物类型'] || '').includes(topic) || topic.includes(String(row['器物类型'] || ''))
    )
    if (relatedArtifacts.length) {
      issues.push(`有${relatedArtifacts.length}件器物与札记主题相关，可引用`)
    }
    const features = listRows('feature_log')
    if (features.some(row => String(row['遗迹类型'] || '').includes(topic))) {
      issues.push('已有遗迹记录涉及该主题')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const completed = rows.filter(row => row.status === '已完善').length
  const cited = rows.filter(row => row.status === '已引用').length
  const archived = rows.filter(row => row.status === '已归档').length
  const gridSet = new Set(rows.map(row => String(row['关联探方'] || '')))
  const relatedUnits = listRows('excav_unit').filter(row =>
    gridSet.has(String(row['探方编号'] || ''))
  ).length
  return {
    completedNotes: completed,
    citedNotes: cited,
    archivedNotes: archived,
    uniqueReferencedGrids: gridSet.size,
    relatedUnits,
    completionRate: rows.length ? Math.round(completed / rows.length * 10000) / 100 : 0,
    citationRate: completed ? Math.round(cited / completed * 10000) / 100 : 0,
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
    const topic = String(row['主题'] || '')
    const gridId = String(row['关联探方'] || '')
    if (!topic || topic.trim().length === 0) {
      anomalies.push({ rowId: Number(row.id), message: '研究主题为空' })
    }
    if (!gridId) {
      anomalies.push({ rowId: Number(row.id), message: '关联探方为空' })
    }
    if (row.status === '草稿' && topic.length > 100) {
      anomalies.push({ rowId: Number(row.id), message: '草稿札记主题过长，建议精简后完善' })
    }
  }
  return anomalies
}
