import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'tool_check'
export const ENTITY = '工具核验'
export const NAME = '工具核验'
export const OPERATION_TERM = "核验工具"
export const FIELDS = ["工具名称", "完好程度", "核验日期", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["工具名称", "完好程度", "核验日期"]
export const STATUS_ORDER = ["待核验", "完好", "已报废", "已补充"]
export const ACTION_RULES: Record<string, string> = {"核验工具": "完好", "标记报废": "已报废", "补充工具": "已补充"}

const VALID_CONDITIONS = ['完好', '轻微磨损', '需修复', '待报废', '已报废']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const condition = (values['完好程度'] || '').trim()
  if (condition && !VALID_CONDITIONS.includes(condition)) {
    warnings.push(`完好程度应为${VALID_CONDITIONS.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const toolName = (values['工具名称'] || '').trim()
  if (toolName) {
    const staffShifts = listRows('staff_shift')
    const activeShifts = staffShifts.filter(row => row.status === '已排班')
    if (!activeShifts.length && staffShifts.length > 0) {
      issues.push('当前无排班人员，工具核验无法分配责任人')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const intact = rows.filter(row => row.status === '完好').length
  const scrapped = rows.filter(row => row.status === '已报废').length
  const replaced = rows.filter(row => row.status === '已补充').length
  const conditionDist: Record<string, number> = {}
  for (const row of rows) {
    const c = String(row['完好程度'] || '未知')
    conditionDist[c] = (conditionDist[c] || 0) + 1
  }
  return {
    intactTools: intact,
    scrappedTools: scrapped,
    replacedTools: replaced,
    scrapRate: rows.length ? Math.round(scrapped / rows.length * 10000) / 100 : 0,
    conditionDistribution: conditionDist,
    inspectionRate: rows.length ? Math.round(intact / rows.length * 10000) / 100 : 0,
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
    const condition = String(row['完好程度'] || '')
    if (condition && !VALID_CONDITIONS.includes(condition)) {
      anomalies.push({ rowId: Number(row.id), message: `完好程度"${condition}"未识别` })
    }
    if (condition === '待报废' && row.status === '完好') {
      anomalies.push({ rowId: Number(row.id), message: '待报废工具仍标记为完好状态' })
    }
  }
  return anomalies
}