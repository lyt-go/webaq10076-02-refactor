import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'excav_unit'
export const ENTITY = '发掘单元'
export const NAME = '发掘单元'
export const OPERATION_TERM = "开启单元"
export const FIELDS = ["探方编号", "发掘区域", "发掘队长", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["探方编号", "发掘区域", "发掘队长"]
export const STATUS_ORDER = ["待开启", "发掘中", "已完成", "已回填"]
export const ACTION_RULES: Record<string, string> = {"开启单元": "发掘中", "标记发掘中": "发掘中", "完成回填": "已完成"}

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const gridId = (values['探方编号'] || '').trim()
  if (gridId && !/^T\d+[NSEW]?\d*$/.test(gridId)) {
    warnings.push('探方编号格式应为T+数字（如T0101）')
  }
  const rows = listRows(MODULE)
  if (gridId && rows.some(row => row['探方编号'] === gridId)) {
    warnings.push(`探方编号 ${gridId} 已被使用`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const gridId = (values['探方编号'] || '').trim()
  const area = (values['发掘区域'] || '').trim()
  if (gridId) {
    const grids = listRows('grid_survey')
    const relatedGrids = grids.filter(row =>
      String(row['方格编号'] || '').includes(gridId) || gridId.includes(String(row['方格编号'] || ''))
    )
    if (!relatedGrids.length && grids.length > 0) {
      issues.push('该探方编号未出现在已布设的测绘网格中')
    }
  }
  if (area) {
    const stratums = listRows('stratum_log')
    const relatedStrata = stratums.filter(row =>
      String(row['备注'] || '').includes(area) || area.includes(String(row['地层编号'] || ''))
    )
    if (relatedStrata.length) {
      issues.push(`发掘区域已有${relatedStrata.length}层地层登记`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const active = rows.filter(row => row.status === '发掘中').length
  const completed = rows.filter(row => row.status === '已完成').length
  const backfilled = rows.filter(row => row.status === '已回填').length
  const areaSet = new Set(rows.map(row => String(row['发掘区域'] || '')))
  const relatedStrata = listRows('stratum_log').filter(row =>
    rows.some(unit => String(row['备注'] || '').includes(String(unit['探方编号'] || '')))
  ).length
  const relatedArtifacts = listRows('artifact_reg').filter(row =>
    rows.some(unit => String(row['出土位置'] || '').includes(String(unit['探方编号'] || '')))
  ).length
  return {
    activeUnits: active,
    completedUnits: completed,
    backfilledUnits: backfilled,
    uniqueAreas: areaSet.size,
    completionRate: rows.length ? Math.round(completed / rows.length * 10000) / 100 : 0,
    relatedStrata,
    relatedArtifacts,
    excavationScore: calcExcavationScore(active, completed, rows.length),
  }
}

function calcExcavationScore(active: number, completed: number, total: number): number {
  if (!total) return 0
  return Math.round(((active * 0.3 + completed * 0.7) / total) * 100)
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
    const gridId = String(row['探方编号'] || '')
    if (gridId) {
      const c = (seenGrids.get(gridId) || 0) + 1
      seenGrids.set(gridId, c)
    }
    const area = String(row['发掘区域'] || '')
    if (!area) {
      anomalies.push({ rowId: Number(row.id), message: `探方${gridId}缺少发掘区域` })
    }
    const grids = listRows('grid_survey')
    if (gridId && grids.length > 0 && !grids.some(r => String(r['方格编号'] || '').includes(gridId))) {
      anomalies.push({ rowId: Number(row.id), message: `探方${gridId}在测绘网格中不存在` })
    }
  }
  for (const [gridId, count] of seenGrids) {
    if (count > 1) {
      anomalies.push({ rowId: 0, message: `探方编号${gridId}存在${count}个重复发掘单元` })
    }
  }
  return anomalies
}