import type { EntryRow } from '@/data/types'
import { listRows } from '@/data/local-store'

export const MODULE = 'export_log'
export const ENTITY = '资料移交'
export const NAME = '资料移交'
export const OPERATION_TERM = "登记移交"
export const FIELDS = ["资料类型", "接收单位", "移交日期", "登记编号", "记录员", "最后记录", "备注"]
export const REQUIRED_FIELDS = ["资料类型", "接收单位", "移交日期"]
export const STATUS_ORDER = ["待整理", "已移交", "已签收", "已归档"]
export const ACTION_RULES: Record<string, string> = {"登记移交": "已移交", "确认签收": "已签收", "归档资料": "已归档"}

const VALID_EXPORT_TYPES = ['图纸', '照片', '发掘记录', '器物卡片', '地层登记表', '测绘数据', '采样报告', '综合报告']

export function validate(values: Record<string, string>): string[] {
  const missing = REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
  const warnings: string[] = []
  const exportType = (values['资料类型'] || '').trim()
  if (exportType && !VALID_EXPORT_TYPES.includes(exportType)) {
    warnings.push(`资料类型应为${VALID_EXPORT_TYPES.join('、')}之一`)
  }
  return missing.length ? missing : warnings
}

export function validateCrossModule(values: Record<string, string>): string[] {
  const issues: string[] = []
  const exportType = (values['资料类型'] || '').trim()
  if (exportType === '图纸') {
    const drawings = listRows('drawing_log')
    const unaudited = drawings.filter(row => row.status !== '已审核' && row.status !== '已归档')
    if (unaudited.length) {
      issues.push(`有${unaudited.length}幅图纸尚未审核，不应移交`)
    }
  }
  if (exportType === '照片') {
    const photos = listRows('photo_record')
    const unarchived = photos.filter(row => row.status !== '已归档')
    if (unarchived.length) {
      issues.push(`有${unarchived.length}张照片尚未归档，不建议移交`)
    }
  }
  return issues
}

export function aggregations(rows: EntryRow[]) {
  const transferred = rows.filter(row => row.status === '已移交').length
  const signed = rows.filter(row => row.status === '已签收').length
  const archived = rows.filter(row => row.status === '已归档').length
  const typeDist: Record<string, number> = {}
  for (const row of rows) {
    const t = String(row['资料类型'] || '未知')
    typeDist[t] = (typeDist[t] || 0) + 1
  }
  return {
    transferredBatches: transferred,
    signedBatches: signed,
    archivedBatches: archived,
    signRate: transferred ? Math.round(signed / transferred * 10000) / 100 : 0,
    archiveRate: rows.length ? Math.round(archived / rows.length * 10000) / 100 : 0,
    dataTypeDistribution: typeDist,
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
    const exportType = String(row['资料类型'] || '')
    if (exportType && !VALID_EXPORT_TYPES.includes(exportType)) {
      anomalies.push({ rowId: Number(row.id), message: `资料类型"${exportType}"未识别` })
    }
    if (row.status === '已移交') {
      const date = String(row['移交日期'] || '')
      if (date) {
        const elapsed = Date.now() - new Date(date).getTime()
        if (elapsed > 30 * 24 * 3600 * 1000) {
          anomalies.push({ rowId: Number(row.id), message: '资料移交超过30天未签收' })
        }
      }
    }
  }
  return anomalies
}