import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'photo_record'
export const ENTITY = '拍照记录'
export const NAME = '拍照记录'
export const OPERATION_TERM = "完成拍摄"
export const FIELDS = ["拍摄对象", "拍摄角度", "比例尺", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["拍摄对象", "拍摄角度", "比例尺"]
export const STATUS_ORDER = ["待拍摄", "已拍摄", "已退回", "已归档"]
export const ACTION_RULES: Record<string, string> = {"完成拍摄": "已拍摄", "退回重拍": "待拍摄", "归档照片": "已归档"}

const VALID_ANGLES = ['正北', '正南', '正西', '正东', '剖面', '俯视', '特写']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const angle = (values['拍摄角度'] || '').trim()
  if (angle && !VALID_ANGLES.includes(angle)) {
    warnings.push(`拍摄角度应为${VALID_ANGLES.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const subject = (values['拍摄对象'] || '').trim()
  if (subject) {
    const artifacts = listRows('artifact_reg')
    const relatedArtifacts = artifacts.filter(row =>
      String(row['器物编号'] || '').includes(subject) || subject.includes(String(row['器物类型'] || ''))
    )
    if (!relatedArtifacts.length && artifacts.length > 0) {
      const features = listRows('feature_log')
      const relatedFeatures = features.filter(row =>
        String(row['遗迹类型'] || '').includes(subject) || subject.includes(String(row['遗迹类型'] || ''))
      )
      if (!relatedFeatures.length && features.length > 0) {
        issues.push('拍摄对象未匹配到已知器物或遗迹')
      }
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const shot = rows.filter(row => row.status === '已拍摄').length
  const archived = rows.filter(row => row.status === '已归档').length
  const angleDist: Record<string, number> = {}
  for (const row of rows) {
    const a = String(row['拍摄角度'] || '未知')
    angleDist[a] = (angleDist[a] || 0) + 1
  }
  const relatedArtifacts = listRows('artifact_reg').filter(row =>
    rows.some(photo => String(row['器物编号'] || '').includes(String(photo['拍摄对象'] || '')))
  ).length
  return {
    shotPhotos: shot,
    archivedPhotos: archived,
    shootingRate: rows.length ? Math.round(shot / rows.length * 10000) / 100 : 0,
    angleDistribution: angleDist,
    relatedArtifacts,
    missingScaleCount: rows.filter(r => !r['比例尺'] || String(r['比例尺']).trim() === '').length,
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
    const angle = String(row['拍摄角度'] || '')
    const scale = String(row['比例尺'] || '')
    if (angle && !VALID_ANGLES.includes(angle)) {
      anomalies.push({ rowId: Number(row.id), message: `拍摄角度"${angle}"未识别` })
    }
    if (!scale || scale.trim() === '') {
      anomalies.push({ rowId: Number(row.id), message: '缺少比例尺信息' })
    }
  }
  return anomalies
}