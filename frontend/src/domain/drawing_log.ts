import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'drawing_log'
export const ENTITY = '绘图记录'
export const NAME = '绘图记录'
export const OPERATION_TERM = "完成绘制"
export const FIELDS = ["图幅编号", "绘图类型", "比例尺", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["图幅编号", "绘图类型", "比例尺"]
export const STATUS_ORDER = ["待绘制", "已绘制", "已审核", "已归档"]
export const ACTION_RULES: Record<string, string> = {"完成绘制": "已绘制", "提交审核": "已审核", "归档图纸": "已归档"}

const VALID_DRAWING_TYPES = ['平面图', '剖面图', '地层柱状图', '器物线图', '遗迹平面图', '探方总图']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const drawingType = (values['绘图类型'] || '').trim()
  if (drawingType && !VALID_DRAWING_TYPES.includes(drawingType)) {
    warnings.push(`绘图类型应为${VALID_DRAWING_TYPES.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const drawingId = (values['图幅编号'] || '').trim()
  const remark = (values['备注'] || '').trim()
  if (drawingId) {
    const features = listRows('feature_log')
    const relatedFeatures = features.filter(row =>
      String(row['分布范围'] || '').includes(drawingId) || remark.includes(String(row['分布范围'] || ''))
    )
    if (!relatedFeatures.length && features.length > 0) {
      issues.push('该图幅未关联任何遗迹记录')
    }
    const units = listRows('excav_unit')
    if (units.length > 0 && !units.some(row =>
      String(row['探方编号'] || '').includes(drawingId) || remark.includes(String(row['探方编号'] || '')))) {
      issues.push('绘图未绑定任何探方编号')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const drawn = rows.filter(row => row.status === '已绘制').length
  const audited = rows.filter(row => row.status === '已审核').length
  const archived = rows.filter(row => row.status === '已归档').length
  const typeDist: Record<string, number> = {}
  for (const row of rows) {
    const t = String(row['绘图类型'] || '未知')
    typeDist[t] = (typeDist[t] || 0) + 1
  }
  const relatedFeatures = listRows('feature_log').filter(row => row.status === '已测绘').length
  return {
    drawnCount: drawn,
    auditedCount: audited,
    archivedCount: archived,
    completionRate: rows.length ? Math.round(drawn / rows.length * 10000) / 100 : 0,
    auditRate: rows.length ? Math.round(audited / rows.length * 10000) / 100 : 0,
    drawingTypeDistribution: typeDist,
    relatedSurveyedFeatures: relatedFeatures,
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
    const drawingType = String(row['绘图类型'] || '')
    if (drawingType && !VALID_DRAWING_TYPES.includes(drawingType)) {
      anomalies.push({ rowId: Number(row.id), message: `绘图类型"${drawingType}"未识别` })
    }
  }
  return anomalies
}
