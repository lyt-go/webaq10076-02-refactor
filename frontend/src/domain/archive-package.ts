import { listRows } from '@/data/local-store'
import { runAction } from '@/api/local-service'
import type { ActionResult, EntryRow } from '@/data/types'

type JournalCopy = {
  number: string
  progress: string
  exceptions: string
}

export type ArchivePackage = {
  format: 'excavation-journal-handover'
  version: 1
  handover: string
  recipient: string
  date: string
  journals: JournalCopy[]
}

function journalCopies(date: string): JournalCopy[] {
  return listRows('daily_log')
    .filter(row => row['记录日期'] === date && row.status === '已封存')
    .map(row => ({
      number: String(row['登记编号'] || `日志-${row.id}`),
      progress: String(row['发掘进度'] || ''),
      exceptions: String(row['异常说明'] || ''),
    }))
}

export function transferableHandovers(): EntryRow[] {
  return listRows('export_log').filter(row => row.status === '已移交' && Boolean(row['登记编号']))
}

export function buildArchivePackage(handover: string): ArchivePackage {
  const row = transferableHandovers().find(entry => entry['登记编号'] === handover)
  if (!row) throw new Error('找不到已登记移交的批次。')
  const date = String(row['移交日期'])
  const journals = journalCopies(date)
  if (!journals.length) throw new Error('该移交日期没有已封存发掘日志。')
  return {
    format: 'excavation-journal-handover', version: 1, handover,
    recipient: String(row['接收单位']), date, journals,
  }
}

export function readArchivePackage(raw: string): ArchivePackage {
  const value = JSON.parse(raw) as Partial<ArchivePackage> | null
  if (!value || value.format !== 'excavation-journal-handover' || value.version !== 1 ||
      typeof value.handover !== 'string' || !value.handover ||
      typeof value.recipient !== 'string' || typeof value.date !== 'string' ||
      !Array.isArray(value.journals) || !value.journals.length || !value.journals.every(journal =>
        journal && typeof journal.number === 'string' && typeof journal.progress === 'string' &&
        typeof journal.exceptions === 'string')) {
    throw new Error('此文件不是有效的发掘日志移交包。')
  }
  return value as ArchivePackage
}

export function acceptArchivePackage(value: ArchivePackage): ActionResult {
  const row = transferableHandovers().find(entry => entry['登记编号'] === value.handover &&
    entry['移交日期'] === value.date && entry['接收单位'] === value.recipient)
  if (!row) return { ok: false, message: '该移交批次不存在、已签收或与接收单位不符。' }
  const expected = journalCopies(value.date)
  const byNumber = new Map(expected.map(journal => [journal.number, journal]))
  const matched = new Set(value.journals.map(journal => journal.number))
  if (value.journals.length !== expected.length || matched.size !== byNumber.size ||
      !value.journals.every(journal => {
        const original = byNumber.get(journal.number)
        return original && original.progress === journal.progress && original.exceptions === journal.exceptions
      })) {
    return { ok: false, message: '移交包与该日期已封存日志内容不一致。' }
  }
  return runAction('export_log', row.id, '确认签收')
}
