import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'grid_survey'
export const ENTITY = '测绘布方'
export const NAME = '测绘布方'
export const OPERATION_TERM = "布设网格"
export const FIELDS = ["方格编号", "坐标基准", "布设日期", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["方格编号", "坐标基准", "布设日期"]
export const STATUS_ORDER = ["待布设", "已布设", "已调整", "已锁定"]
export const ACTION_RULES: Record<string, string> = {"布设网格": "已布设", "调整坐标": "已调整", "锁定网格": "已锁定"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const gridId = (values['方格编号'] || '').trim()
  if (gridId && !/^G\d+[NSEW]?$/.test(gridId)) {
    warnings.push('方格编号格式应为G+数字（如G01）')
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const gridId = (values['方格编号'] || '').trim()
  if (gridId) {
    const units = listRows('excav_unit')
    const relatedUnits = units.filter(row =>
      String(row['探方编号'] || '').includes(gridId)
    )
    if (!relatedUnits.length && units.length > 0) {
      issues.push('该网格未关联任何发掘单元')
    }
    if (relatedUnits.length) {
      issues.push(`该网格对应${relatedUnits.length}个发掘单元`)
    }
  }
  const remark = (values['备注'] || '').trim()
  if (remark) {
    const drawings = listRows('drawing_log')
    if (drawings.some(row => String(row['备注'] || '').includes('布方'))) {
      issues.push('已有绘图记录了布方信息')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const deployed = rows.filter(row => row.status === '已布设').length
  const adjusted = rows.filter(row => row.status === '已调整').length
  const locked = rows.filter(row => row.status === '已锁定').length
  const coordSet = new Set(rows.map(row => String(row['坐标基准'] || '')))
  const relatedUnits = listRows('excav_unit').filter(row =>
    rows.some(grid => String(row['探方编号'] || '').includes(String(grid['方格编号'] || '')))
  ).length
  return {
    deployedGrids: deployed,
    adjustedGrids: adjusted,
    lockedGrids: locked,
    uniqueCoordinates: coordSet.size,
    relatedUnits,
    deployRate: rows.length ? Math.round(deployed / rows.length * 10000) / 100 : 0,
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
  const seenGrids = new Map<string, number>()
  for (const row of rows) {
    const gridId = String(row['方格编号'] || '')
    if (gridId) {
      const c = (seenGrids.get(gridId) || 0) + 1
      seenGrids.set(gridId, c)
    }
  }
  for (const row of rows) {
    const gridId = String(row['方格编号'] || '')
    if (gridId && (seenGrids.get(gridId) || 0) > 1) {
      anomalies.push({ rowId: Number(row.id), message: `方格编号${gridId}存在重复布设` })
    }
  }
  return anomalies
}
