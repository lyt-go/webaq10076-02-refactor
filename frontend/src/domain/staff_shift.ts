import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'staff_shift'
export const ENTITY = '人员排班'
export const NAME = '人员排班'
export const OPERATION_TERM = "排班"
export const FIELDS = ["值班日期", "在岗人员", "岗位说明", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["值班日期", "在岗人员", "岗位说明"]
export const STATUS_ORDER = ["待排班", "已排班", "已调整", "已归档"]
export const ACTION_RULES: Record<string, string> = {"排班": "已排班", "调整排班": "已调整", "归档排班": "已归档"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const staff = (values['在岗人员'] || '').trim()
  if (staff && staff.split(/[,，、\s]+/).length < 2) {
    warnings.push('在岗人员建议至少2人')
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const staff = (values['在岗人员'] || '').trim()
  if (staff) {
    const units = listRows('excav_unit')
    const activeStaff = new Set(units.filter(r => r.status === '发掘中').map(r => String(r['发掘队长'] || '')))
    if (activeStaff.size > 0) {
      const staffList = staff.split(/[,，、\s]+/)
      const missing = [...activeStaff].filter(s => !staffList.some(ss => ss.includes(s)))
      if (missing.length) {
        issues.push(`发掘队长${missing.join('、')}不在排班中，发掘单元无人负责`)
      }
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const scheduled = rows.filter(row => row.status === '已排班').length
  const adjusted = rows.filter(row => row.status === '已调整').length
  const archived = rows.filter(row => row.status === '已归档').length
  const allStaff = new Set<string>()
  for (const row of rows) {
    const staff = String(row['在岗人员'] || '')
    staff.split(/[,，、\s]+/).filter(Boolean).forEach(s => allStaff.add(s.trim()))
  }
  const activeUnits = listRows('excav_unit').filter(r => r.status === '发掘中').length
  return {
    scheduledShifts: scheduled,
    adjustedShifts: adjusted,
    archivedShifts: archived,
    totalStaff: allStaff.size,
    activeUnits,
    scheduleRate: rows.length ? Math.round(scheduled / rows.length * 10000) / 100 : 0,
    staffPerShift: rows.length ? Math.round(allStaff.size / rows.length) : 0,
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
    const staff = String(row['在岗人员'] || '')
    if (!staff || staff.trim().length === 0) {
      anomalies.push({ rowId: Number(row.id), message: '在岗人员为空' })
    }
    if (staff.split(/[,，、\s]+/).filter(Boolean).length < 2) {
      anomalies.push({ rowId: Number(row.id), message: '在岗人员少于2人' })
    }
  }
  return anomalies
}
