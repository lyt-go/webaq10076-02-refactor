import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'conservation'
export const ENTITY = '文物保护'
export const NAME = '文物保护'
export const OPERATION_TERM = "开始处理"
export const FIELDS = ["器物编号", "保护措施", "处理日期", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["器物编号", "保护措施", "处理日期"]
export const STATUS_ORDER = ["待处理", "处理中", "已完成", "已移交"]
export const ACTION_RULES: Record<string, string> = {"开始处理": "处理中", "完成保护": "已完成", "移交库房": "已移交"}

const VALID_MEASURES = ['清理', '加固', '粘接', '脱盐', '封护', '干燥', '除霉', '其他']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const measure = (values['保护措施'] || '').trim()
  if (measure && !VALID_MEASURES.includes(measure)) {
    warnings.push(`保护措施应为${VALID_MEASURES.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const artifactId = (values['器物编号'] || '').trim()
  if (artifactId) {
    const artifacts = listRows('artifact_reg')
    const relatedArtifacts = artifacts.filter(row =>
      String(row['器物编号'] || '').includes(artifactId)
    )
    if (!relatedArtifacts.length && artifacts.length > 0) {
      issues.push('该器物编号未在器物登记中找到，请核对')
    }
    if (relatedArtifacts.length) {
      const relatedStatus = relatedArtifacts[0].status
      if (relatedStatus === '已借出') {
        issues.push('器物已借出，保护处理需等待归还')
      }
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const processing = rows.filter(row => row.status === '处理中').length
  const completed = rows.filter(row => row.status === '已完成').length
  const transferred = rows.filter(row => row.status === '已移交').length
  const measureDist: Record<string, number> = {}
  for (const row of rows) {
    const m = String(row['保护措施'] || '未知')
    measureDist[m] = (measureDist[m] || 0) + 1
  }
  const relatedArtifacts = listRows('artifact_reg').filter(row =>
    rows.some(cons => String(row['器物编号'] || '').includes(String(cons['器物编号'] || '')))
  ).length
  return {
    processingConservations: processing,
    completedConservations: completed,
    transferredConservations: transferred,
    completionRate: rows.length ? Math.round(completed / rows.length * 10000) / 100 : 0,
    measureDistribution: measureDist,
    relatedArtifacts,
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
    const measure = String(row['保护措施'] || '')
    const artifactId = String(row['器物编号'] || '')
    if (measure && !VALID_MEASURES.includes(measure)) {
      anomalies.push({ rowId: Number(row.id), message: `保护措施"${measure}"未识别` })
    }
    if (!artifactId) {
      anomalies.push({ rowId: Number(row.id), message: '缺少器物编号' })
    }
  }
  return anomalies
}