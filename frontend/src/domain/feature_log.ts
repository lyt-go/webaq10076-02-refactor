import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'feature_log'
export const ENTITY = '遗迹记录'
export const NAME = '遗迹记录'
export const OPERATION_TERM = "登记遗迹"
export const FIELDS = ["遗迹类型", "分布范围", "保存状况", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["遗迹类型", "分布范围", "保存状况"]
export const STATUS_ORDER = ["待登记", "已登记", "已测绘", "已保护"]
export const ACTION_RULES: Record<string, string> = {"登记遗迹": "已登记", "完成测绘": "已测绘", "标记保护": "已保护"}

const VALID_FEATURE_TYPES = ['灰坑', '房址', '窑址', '墓葬', '沟渠', '柱洞', '灶坑', '其他']
const VALID_CONDITIONS = ['完好', '较好', '一般', '较差', '残损']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const featureType = (values['遗迹类型'] || '').trim()
  if (featureType && !VALID_FEATURE_TYPES.includes(featureType)) {
    warnings.push(`遗迹类型应为${VALID_FEATURE_TYPES.join('、')}之一`)
  }
  const condition = (values['保存状况'] || '').trim()
  if (condition && !VALID_CONDITIONS.includes(condition)) {
    warnings.push(`保存状况应为${VALID_CONDITIONS.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const range = (values['分布范围'] || '').trim()
  const featureType = (values['遗迹类型'] || '').trim()
  if (range) {
    const drawings = listRows('drawing_log')
    const relatedDrawings = drawings.filter(row =>
      String(row['备注'] || '').includes(range) || range.includes(String(row['图幅编号'] || ''))
    )
    if (!relatedDrawings.length && drawings.length > 0) {
      issues.push('该遗迹未有对应的绘图记录')
    }
  }
  if (featureType === '墓葬') {
    const burials = listRows('burial_log')
    const relatedBurials = burials.filter(row =>
      String(row['备注'] || '').includes(range)
    )
    if (!relatedBurials.length && burials.length > 0) {
      issues.push('墓葬类遗迹未在墓葬登记中找到相关记录')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const registered = rows.filter(row => row.status === '已登记').length
  const surveyed = rows.filter(row => row.status === '已测绘').length
  const protected_ = rows.filter(row => row.status === '已保护').length
  const typeDist: Record<string, number> = {}
  for (const row of rows) {
    const t = String(row['遗迹类型'] || '未知')
    typeDist[t] = (typeDist[t] || 0) + 1
  }
  const relatedDrawings = listRows('drawing_log').filter(row =>
    rows.some(feature => String(row['备注'] || '').includes(String(feature['分布范围'] || '')))
  ).length
  const relatedBurials = listRows('burial_log').filter(row =>
    rows.some(feature => String(feature['遗迹类型'] || '') === '墓葬')
  ).length
  return {
    registeredFeatures: registered,
    surveyedFeatures: surveyed,
    protectedFeatures: protected_,
    featureTypeDistribution: typeDist,
    relatedDrawings,
    relatedBurials,
    surveyRate: rows.length ? Math.round(surveyed / rows.length * 10000) / 100 : 0,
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
    const featureType = String(row['遗迹类型'] || '')
    const condition = String(row['保存状况'] || '')
    if (featureType && !VALID_FEATURE_TYPES.includes(featureType)) {
      anomalies.push({ rowId: Number(row.id), message: `遗迹类型"${featureType}"未识别` })
    }
    if (condition && !VALID_CONDITIONS.includes(condition)) {
      anomalies.push({ rowId: Number(row.id), message: `保存状况"${condition}"不在标准范围内` })
    }
    if (condition === '残损' && row.status === '已登记') {
      anomalies.push({ rowId: Number(row.id), message: '残损遗迹需优先保护处理' })
    }
  }
  return anomalies
}