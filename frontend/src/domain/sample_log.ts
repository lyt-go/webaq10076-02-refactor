import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'sample_log'
export const ENTITY = '采样记录'
export const NAME = '采样记录'
export const OPERATION_TERM = "确认采样"
export const FIELDS = ["样本编号", "采样方法", "样本用途", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["样本编号", "采样方法", "样本用途"]
export const STATUS_ORDER = ["待确认", "已确认", "已送检", "结果已回"]
export const ACTION_RULES: Record<string, string> = {"确认采样": "已确认", "登记送检": "已送检", "录入结果": "结果已回"}

const VALID_SAMPLE_METHODS = ['浮选', '筛选', '碳十四', '植硅体', '孢粉', '淀粉粒', '其他']
const VALID_SAMPLE_USES = ['测年', '植物遗存', '动物遗存', '土壤分析', '成分分析', '教学展示', '其他']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const method = (values['采样方法'] || '').trim()
  if (method && !VALID_SAMPLE_METHODS.includes(method)) {
    warnings.push(`采样方法应为${VALID_SAMPLE_METHODS.join('、')}之一`)
  }
  const use = (values['样本用途'] || '').trim()
  if (use && !VALID_SAMPLE_USES.includes(use)) {
    warnings.push(`样本用途应为${VALID_SAMPLE_USES.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const sampleId = (values['样本编号'] || '').trim()
  if (sampleId) {
    const strata = listRows('stratum_log')
    const relatedStrata = strata.filter(row =>
      String(row['备注'] || '').includes(sampleId)
    )
    if (!relatedStrata.length && strata.length > 0) {
      issues.push('该样本未关联任何地层登记')
    }
  }
  const use = (values['样本用途'] || '').trim()
  if (use === '测年') {
    const features = listRows('feature_log')
    if (features.length && !features.some(r => String(r['备注'] || '').includes('测年'))) {
      issues.push('测年样本需对应年代参照的遗迹记录')
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const confirmed = rows.filter(row => row.status === '已确认').length
  const sent = rows.filter(row => row.status === '已送检').length
  const returned = rows.filter(row => row.status === '结果已回').length
  const methodDist: Record<string, number> = {}
  for (const row of rows) {
    const m = String(row['采样方法'] || '未知')
    methodDist[m] = (methodDist[m] || 0) + 1
  }
  const useDist: Record<string, number> = {}
  for (const row of rows) {
    const u = String(row['样本用途'] || '未知')
    useDist[u] = (useDist[u] || 0) + 1
  }
  return {
    confirmedSamples: confirmed,
    sentSamples: sent,
    returnedResults: returned,
    submissionRate: confirmed ? Math.round(sent / confirmed * 10000) / 100 : 0,
    returnRate: sent ? Math.round(returned / sent * 10000) / 100 : 0,
    methodDistribution: methodDist,
    useDistribution: useDist,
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
    const method = String(row['采样方法'] || '')
    const use = String(row['样本用途'] || '')
    if (method && !VALID_SAMPLE_METHODS.includes(method)) {
      anomalies.push({ rowId: Number(row.id), message: `采样方法"${method}"未识别` })
    }
    if (use && !VALID_SAMPLE_USES.includes(use)) {
      anomalies.push({ rowId: Number(row.id), message: `样本用途"${use}"未识别` })
    }
    if (row.status === '已送检' && use === '教学展示') {
      anomalies.push({ rowId: Number(row.id), message: '教学展示样本无需送检' })
    }
  }
  return anomalies
}