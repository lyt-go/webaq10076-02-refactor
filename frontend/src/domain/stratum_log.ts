import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'stratum_log'
export const ENTITY = '地层登记'
export const NAME = '地层登记'
export const OPERATION_TERM = "登记地层"
export const FIELDS = ["地层编号", "土色", "包含物", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["地层编号", "土色", "包含物"]
export const STATUS_ORDER = ["待登记", "已登记", "已移交", "已复核"]
export const ACTION_RULES: Record<string, string> = {"登记地层": "已登记", "移交复核": "已移交", "退回重记": "待登记"}

const VALID_SOIL_COLORS = ['灰褐', '黄褐', '黑灰', '红褐', '浅黄', '灰白', '深褐', '青灰']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const soilColor = (values['土色'] || '').trim()
  if (soilColor && !VALID_SOIL_COLORS.includes(soilColor)) {
    warnings.push(`土色建议为${VALID_SOIL_COLORS.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const stratumId = (values['地层编号'] || '').trim()
  const remark = (values['备注'] || '').trim()
  if (stratumId) {
    const units = listRows('excav_unit')
    const relatedUnits = units.filter(row =>
      String(row['备注'] || '').includes(stratumId) || remark.includes(String(row['探方编号'] || ''))
    )
    if (!relatedUnits.length && units.length > 0) {
      issues.push('该地层未关联任何发掘单元')
    }
  }
  const inclusions = (values['包含物'] || '').trim()
  if (inclusions) {
    const artifacts = listRows('artifact_reg')
    const relatedArtifacts = artifacts.filter(row =>
      String(row['器物类型'] || '').includes(inclusions) || inclusions.includes(String(row['器物类型'] || ''))
    )
    if (relatedArtifacts.length) {
      issues.push(`有${relatedArtifacts.length}件器物与包含物描述相关`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const registered = rows.filter(row => row.status === '已登记').length
  const reviewed = rows.filter(row => row.status === '已复核').length
  const colorDist: Record<string, number> = {}
  for (const row of rows) {
    const c = String(row['土色'] || '未知')
    colorDist[c] = (colorDist[c] || 0) + 1
  }
  const relatedArtifacts = listRows('artifact_reg').filter(row =>
    rows.some(stratum => String(row['出土位置'] || '').includes(String(stratum['地层编号'] || '')))
  ).length
  const relatedUnits = listRows('excav_unit').filter(row =>
    rows.some(stratum =>
      String(row['探方编号'] || '').includes(String(stratum['备注'] || '')) ||
      String(stratum['备注'] || '').includes(String(row['探方编号'] || ''))
    )
  ).length
  return {
    registeredStrata: registered,
    reviewedStrata: reviewed,
    soilColorDistribution: colorDist,
    relatedArtifacts,
    relatedUnits,
    registrationRate: rows.length ? Math.round(registered / rows.length * 10000) / 100 : 0,
    reviewRate: rows.length ? Math.round(reviewed / rows.length * 10000) / 100 : 0,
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
    const soilColor = String(row['土色'] || '')
    const inclusions = String(row['包含物'] || '')
    if (soilColor && !VALID_SOIL_COLORS.includes(soilColor)) {
      anomalies.push({ rowId: Number(row.id), message: `土色"${soilColor}"不在标准色谱中` })
    }
    if (!inclusions) {
      anomalies.push({ rowId: Number(row.id), message: '包含物信息为空' })
    }
  }
  return anomalies
}