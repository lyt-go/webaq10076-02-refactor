import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'season_summary'
export const ENTITY = '季度简报'
export const NAME = '季度简报'
export const OPERATION_TERM = "提交简报"
export const FIELDS = ["报告季度", "发掘成果", "出土数量", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["报告季度", "发掘成果", "出土数量"]
export const STATUS_ORDER = ["待编辑", "已提交", "已驳回", "已审核"]
export const ACTION_RULES: Record<string, string> = {"提交简报": "已提交", "驳回重报": "待编辑", "审核通过": "已审核"}

const VALID_QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const quarter = (values['报告季度'] || '').trim()
  if (quarter && !VALID_QUARTERS.includes(quarter)) {
    warnings.push(`报告季度格式应为${VALID_QUARTERS.join('、')}之一`)
  }
  const artifactCount = parseInt((values['出土数量'] || '').trim(), 10)
  if (isNaN(artifactCount) || artifactCount < 0) {
    warnings.push('出土数量必须为非负整数')
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const artifactCount = parseInt((values['出土数量'] || '').trim(), 10)
  const quarter = (values['报告季度'] || '').trim()
  if (quarter) {
    const artifacts = listRows('artifact_reg')
    const actualCount = artifacts.length
    if (artifactCount > actualCount * 2) {
      issues.push(`出土数量${artifactCount}远超器物登记总数${actualCount}，需核实`)
    }
    const units = listRows('excav_unit')
    const completedUnits = units.filter(r => r.status === '已完成' || r.status === '已回填').length
    if (!completedUnits) {
      issues.push('该季度没有已完成的发掘单元')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const submitted = rows.filter(row => row.status === '已提交').length
  const audited = rows.filter(row => row.status === '已审核').length
  const totalArtifacts = rows.reduce((sum, row) => {
    const n = parseInt(String(row['出土数量'] || '0'), 10)
    return sum + (isNaN(n) ? 0 : n)
  }, 0)
  const quarterDist: Record<string, number> = {}
  for (const row of rows) {
    const q = String(row['报告季度'] || '未知')
    quarterDist[q] = (quarterDist[q] || 0) + 1
  }
  const allArtifacts = listRows('artifact_reg').length
  const allUnits = listRows('excav_unit').filter(r => r.status === '已完成').length
  return {
    submittedSummaries: submitted,
    auditedSummaries: audited,
    totalReportedArtifacts: totalArtifacts,
    actualArtifacts: allArtifacts,
    completedUnits: allUnits,
    quarterDistribution: quarterDist,
    auditRate: rows.length ? Math.round(audited / rows.length * 10000) / 100 : 0,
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
    const quarter = String(row['报告季度'] || '')
    const artifactCount = parseInt(String(row['出土数量'] || ''), 10)
    if (quarter && !VALID_QUARTERS.includes(quarter)) {
      anomalies.push({ rowId: Number(row.id), message: `报告季度"${quarter}"格式不正确` })
    }
    if (isNaN(artifactCount)) {
      anomalies.push({ rowId: Number(row.id), message: '出土数量无效' })
    }
    if (artifactCount === 0) {
      anomalies.push({ rowId: Number(row.id), message: '出土数量为0，确认是否有遗漏登记' })
    }
  }
  return anomalies
}