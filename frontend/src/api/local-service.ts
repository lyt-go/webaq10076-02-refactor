import { MODULE_BY_KEY } from '@/data/modules'
import { allRows, listRows, resetRows, saveRows } from '@/data/local-store'
import { surveyChecks } from '@/data/survey-check'
import type { ActionResult, EntryRow, ModuleMeta, OverviewResult, PageResult } from '@/data/types'
import { domainFor } from '@/domain'

// 会写进数据的「往回走」动作：命中就把这条记录标成异常态，看板上能一眼看出来。
const NEGATIVE_ACTIONS = ['撤回', '撤销', '作废', '拒绝', '驳回', '停用', '忽略', '下线', '回滚']

export function moduleMeta(key: string): ModuleMeta {
  const meta = MODULE_BY_KEY.get(key)
  if (!meta) {
    throw new Error(`没有登记名为 ${key} 的业务模块`)
  }
  return meta
}

export function filterRows(rows: EntryRow[], filters: Record<string, string>): EntryRow[] {
  const pairs = Object.entries(filters).filter(([, value]) => value.trim() !== '')
  if (pairs.length === 0) {
    return rows
  }
  return rows.filter((row) =>
    pairs.every(([field, value]) => String(row[field] ?? '').includes(value.trim())),
  )
}

export function listEntries(key: string, filters: Record<string, string> = {}): PageResult {
  const matched = filterRows(listRows(key), filters)
  return { items: matched, total: matched.length, page: 1, size: matched.length }
}

export function createEntry(key: string, values: Record<string, string>): ActionResult {
  const meta = moduleMeta(key)
  const missing = domainFor(key).validate(values)
  if (missing.length) {
    return { ok: false, message: `缺少必填字段：${missing.join('、')}` }
  }
  const rows = listRows(key)
  const id = Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
  const entry: EntryRow = {
    id,
    ...Object.fromEntries(meta.fields.map((field) => [field, values[field]?.trim() ?? ''])),
    status: meta.statuses[0],
    pending: true,
    abnormal: false,
  }
  saveRows(key, [...rows, entry])
  return { ok: true, message: `${meta.entity}已登记` }
}

export function receiveSurveyCheck(id: string): ActionResult {
  const check = surveyChecks().find(receipt => receipt.id === id)
  if (!check) return { ok: false, message: '找不到这份剖面复测，请返回图册核对。' }
  const match = listRows('grid_survey').find(row => row['方格编号'] === check.grid)
  if (match && match.status !== '待布设') {
    return { ok: false, message: `${check.grid} 已经办理布设，请在测绘布方查阅。` }
  }
  if (!match) {
    const result = createEntry('grid_survey', {
      方格编号: check.grid,
      坐标基准: '北岭步道现场复测',
      布设日期: check.checkedAt.slice(0, 10),
      备注: `${check.name}剖面 ${check.start} 至 ${check.finish} 米`,
    })
    if (!result.ok) return result
  }
  const row = listRows('grid_survey').find(candidate => candidate['方格编号'] === check.grid)
  if (!row) return { ok: false, message: '布方登记未保存，请重试。' }
  const result = runAction('grid_survey', row.id, '布设网格')
  return result.ok ? { ok: true, message: `${check.grid} 已布设。` } : result
}

export function runAction(key: string, id: number, action: string): ActionResult {
  const meta = moduleMeta(key)
  const target = domainFor(key).actionTarget(action)
  if (!target) {
    return { ok: false, message: `${meta.entity}没有登记「${action}」这个动作` }
  }
  const rows = listRows(key)
  const index = rows.findIndex((row) => Number(row.id) === id)
  if (index < 0) {
    return { ok: false, message: `没有找到编号为 ${id} 的${meta.entity}` }
  }
  const hold = meta.hold
  if (hold && action === hold.action) {
    const link = rows[index][hold.match_field]
    if (!link || listRows(hold.source).some(row => row[hold.match_field] === link && row.status === hold.source_status)) {
      return { ok: false, message: hold.message }
    }
  }
  const lastStatus = meta.statuses[meta.statuses.length - 1]
  const updated: EntryRow = {
    ...rows[index],
    status: target,
    pending: target !== lastStatus && target !== '已确认',
    abnormal: NEGATIVE_ACTIONS.some((verb) => action.startsWith(verb)),
  }
  const next = [...rows]
  next[index] = updated
  saveRows(key, next)

  // 跨模块联动钩子
  if (key === 'excav_unit' && action === '开启单元') {
    syncStrataOnUnitOpen(updated)
    syncGridOnUnitOpen(updated)
  }
  if (key === 'excav_unit' && action === '完成回填') {
    syncBackfillOnUnitComplete(updated)
    syncArtifactsOnUnitBackfill(updated)
  }
  if (key === 'stratum_log' && action === '登记地层') {
    syncArtifactsOnStratumRegister(updated)
  }
  if (key === 'artifact_reg' && action === '分配编号') {
    triggerConservationOnFragileArtifact(updated)
  }
  if (key === 'artifact_reg' && action === '登记入库') {
    updateConservationOnArtifactStored(updated)
  }
  if (key === 'feature_log' && action === '登记遗迹') {
    syncDrawingOnFeatureRegister(updated)
    syncBurialOnFeature(updated)
  }
  if (key === 'drawing_log' && action === '完成绘制') {
    updateFeatureOnDrawingComplete(updated)
  }
  if (key === 'sample_log' && action === '确认采样') {
    triggerDrawingOnSample(updated)
  }
  if (key === 'conservation' && action === '移交库房') {
    updateArtifactOnConservationDone(updated)
  }
  if (key === 'daily_log' && action === '封存日志') {
    syncExportOnLogSeal(updated)
  }
  if (key === 'backfill_log' && action === '申请验收') {
    updateUnitOnBackfillAccept(updated)
  }
  if (key === 'burial_log' && action === '完成清理') {
    syncArtifactsOnBurialClean(updated)
  }

  return { ok: true, message: `${meta.entity}已${action}，当前状态「${target}」` }
}

// ===== 跨模块联动实现 =====

function syncStrataOnUnitOpen(unit: EntryRow): void {
  const gridId = String(unit['探方编号'] || '').trim()
  if (!gridId) return
  const strata = listRows('stratum_log')
  const newId = Math.max(0, ...strata.map(r => Number(r.id) || 0)) + 1
  const stratumEntry: EntryRow = {
    id: newId,
    地层编号: `${gridId}-L1`,
    土色: '待发掘',
    包含物: '待记录',
    登记编号: `STR-${String(newId).padStart(4, '0')}`,
    记录员: String(unit['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: `由${gridId}开启时自动创建首层登记`,
    status: '待登记',
    pending: true,
    abnormal: false,
  }
  saveRows('stratum_log', [...strata, stratumEntry])
}

function syncGridOnUnitOpen(unit: EntryRow): void {
  const gridId = String(unit['探方编号'] || '').trim()
  if (!gridId) return
  const grids = listRows('grid_survey')
  const relatedGrids = grids.filter(row => String(row['方格编号'] || '').includes(gridId))
  if (!relatedGrids.length) return
  const updatedGrids = grids.map(row => {
    if (String(row['方格编号'] || '').includes(gridId) && row.status === '已布设') {
      return { ...row, status: '已调整', pending: true }
    }
    return row
  })
  saveRows('grid_survey', updatedGrids)
}

function syncBackfillOnUnitComplete(unit: EntryRow): void {
  const gridId = String(unit['探方编号'] || '').trim()
  if (!gridId) return
  const backfills = listRows('backfill_log')
  const exists = backfills.some(row => String(row['探方编号'] || '') === gridId)
  if (exists) return
  const newId = Math.max(0, ...backfills.map(r => Number(r.id) || 0)) + 1
  const backfillEntry: EntryRow = {
    id: newId,
    探方编号: gridId,
    回填日期: new Date().toISOString().slice(0, 10),
    回填方式: '原土回填',
    登记编号: `BF-${String(newId).padStart(4, '0')}`,
    记录员: String(unit['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: `由${gridId}完成回填时自动生成`,
    status: '待回填',
    pending: true,
    abnormal: false,
  }
  saveRows('backfill_log', [...backfills, backfillEntry])
}

function syncArtifactsOnUnitBackfill(unit: EntryRow): void {
  const gridId = String(unit['探方编号'] || '').trim()
  if (!gridId) return
  const artifacts = listRows('artifact_reg')
  const affected = artifacts.filter(row => String(row['出土位置'] || '').includes(gridId) && row.status === '待登记')
  if (!affected.length) return
  const updatedArtifacts = artifacts.map(row => {
    if (String(row['出土位置'] || '').includes(gridId) && row.status === '待登记') {
      return { ...row, status: '已编号', pending: false }
    }
    return row
  })
  saveRows('artifact_reg', updatedArtifacts)
}

function syncArtifactsOnStratumRegister(stratum: EntryRow): void {
  const inclusions = String(stratum['包含物'] || '').trim()
  if (!inclusions || inclusions === '待记录') return
  const artifacts = listRows('artifact_reg')
  const relatedArtifacts = artifacts.filter(row =>
    String(row['器物类型'] || '').includes(inclusions) && row.status === '待登记'
  )
  if (!relatedArtifacts.length) return
  const updatedArtifacts = artifacts.map(row => {
    if (String(row['器物类型'] || '').includes(inclusions) && row.status === '待登记') {
      return { ...row, status: '已编号', pending: false }
    }
    return row
  })
  saveRows('artifact_reg', updatedArtifacts)
}

function triggerConservationOnFragileArtifact(artifact: EntryRow): void {
  const artifactType = String(artifact['器物类型'] || '').trim()
  const fragileTypes = ['玉器', '骨器', '青铜器']
  if (!fragileTypes.includes(artifactType)) return
  const conservations = listRows('conservation')
  const artifactId = String(artifact['器物编号'] || '').trim()
  const hasConservation = conservations.some(row => String(row['器物编号'] || '') === artifactId)
  if (hasConservation) return
  const newId = Math.max(0, ...conservations.map(r => Number(r.id) || 0)) + 1
  const consEntry: EntryRow = {
    id: newId,
    器物编号: artifactId,
    保护措施: '需评估',
    处理日期: new Date().toISOString().slice(0, 10),
    登记编号: `CSV-${String(newId).padStart(4, '0')}`,
    记录员: String(artifact['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: `由易损器物${artifactType}自动触发保护`,
    status: '待处理',
    pending: true,
    abnormal: false,
  }
  saveRows('conservation', [...conservations, consEntry])
}

function updateConservationOnArtifactStored(artifact: EntryRow): void {
  const artifactId = String(artifact['器物编号'] || '').trim()
  if (!artifactId) return
  const conservations = listRows('conservation')
  const affected = conservations.filter(row =>
    String(row['器物编号'] || '') === artifactId && row.status === '待处理'
  )
  if (!affected.length) return
  const updatedConservations = conservations.map(row => {
    if (String(row['器物编号'] || '') === artifactId && row.status === '待处理') {
      return { ...row, status: '处理中', pending: true }
    }
    return row
  })
  saveRows('conservation', updatedConservations)
}

function syncDrawingOnFeatureRegister(feature: EntryRow): void {
  const range = String(feature['分布范围'] || '').trim()
  if (!range) return
  const drawings = listRows('drawing_log')
  const exists = drawings.some(row => String(row['备注'] || '').includes(range))
  if (exists) return
  const newId = Math.max(0, ...drawings.map(r => Number(r.id) || 0)) + 1
  const drawingEntry: EntryRow = {
    id: newId,
    图幅编号: `DWG-${String(newId).padStart(4, '0')}`,
    绘图类型: '遗迹平面图',
    比例尺: '1:20',
    登记编号: `DRW-${String(newId).padStart(4, '0')}`,
    记录员: String(feature['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: `由遗迹${range}登记时自动创建`,
    status: '待绘制',
    pending: true,
    abnormal: false,
  }
  saveRows('drawing_log', [...drawings, drawingEntry])
}

function syncBurialOnFeature(feature: EntryRow): void {
  const featureType = String(feature['遗迹类型'] || '').trim()
  if (featureType !== '墓葬') return
  const burials = listRows('burial_log')
  const range = String(feature['分布范围'] || '').trim()
  const exists = burials.some(row => String(row['备注'] || '').includes(range))
  if (exists) return
  const newId = Math.max(0, ...burials.map(r => Number(r.id) || 0)) + 1
  const burialEntry: EntryRow = {
    id: newId,
    墓号: `M${String(newId).padStart(3, '0')}`,
    墓葬形制: '待确认',
    开口层位: '待发掘',
    登记编号: `BRL-${String(newId).padStart(4, '0')}`,
    记录员: String(feature['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: `由遗迹${range}自动生成墓葬记录`,
    status: '待发掘',
    pending: true,
    abnormal: false,
  }
  saveRows('burial_log', [...burials, burialEntry])
}

function updateFeatureOnDrawingComplete(drawing: EntryRow): void {
  const remark = String(drawing['备注'] || '').trim()
  if (!remark) return
  const features = listRows('feature_log')
  const affected = features.filter(row =>
    String(row['分布范围'] || '').includes(remark) || remark.includes(String(row['分布范围'] || ''))
  )
  if (!affected.length) return
  const updatedFeatures = features.map(row => {
    if ((String(row['分布范围'] || '').includes(remark) || remark.includes(String(row['分布范围'] || ''))) && row.status === '已登记') {
      return { ...row, status: '已测绘', pending: false }
    }
    return row
  })
  saveRows('feature_log', updatedFeatures)
}

function triggerDrawingOnSample(sample: EntryRow): void {
  const sampleMethod = String(sample['采样方法'] || '').trim()
  if (sampleMethod !== '孢粉' && sampleMethod !== '植硅体') return
  const drawings = listRows('drawing_log')
  const hasColumn = drawings.some(row => String(row['绘图类型'] || '') === '地层柱状图')
  if (hasColumn) return
  const newId = Math.max(0, ...drawings.map(r => Number(r.id) || 0)) + 1
  const drawingEntry: EntryRow = {
    id: newId,
    图幅编号: `DWG-${String(newId).padStart(4, '0')}`,
    绘图类型: '地层柱状图',
    比例尺: '1:100',
    登记编号: `DRW-${String(newId).padStart(4, '0')}`,
    记录员: String(sample['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: `由${sampleMethod}采样确认时自动创建`,
    status: '待绘制',
    pending: true,
    abnormal: false,
  }
  saveRows('drawing_log', [...drawings, drawingEntry])
}

function updateArtifactOnConservationDone(conservation: EntryRow): void {
  const artifactId = String(conservation['器物编号'] || '').trim()
  if (!artifactId) return
  const artifacts = listRows('artifact_reg')
  const affected = artifacts.filter(row =>
    String(row['器物编号'] || '') === artifactId && row.status === '已编号'
  )
  if (!affected.length) return
  const updatedArtifacts = artifacts.map(row => {
    if (String(row['器物编号'] || '') === artifactId && row.status === '已编号') {
      return { ...row, status: '已入库', pending: false }
    }
    return row
  })
  saveRows('artifact_reg', updatedArtifacts)
}

function syncExportOnLogSeal(log: EntryRow): void {
  const date = String(log['记录日期'] || '').trim()
  if (!date) return
  const exports = listRows('export_log')
  const hasExport = exports.some(row => String(row['移交日期'] || '') === date)
  if (hasExport) return
  const newId = Math.max(0, ...exports.map(r => Number(r.id) || 0)) + 1
  const exportEntry: EntryRow = {
    id: newId,
    资料类型: '发掘记录',
    接收单位: '考古队资料室',
    移交日期: date,
    登记编号: `EXP-${String(newId).padStart(4, '0')}`,
    记录员: String(log['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: '由日志封存时自动生成资料移交',
    status: '待整理',
    pending: true,
    abnormal: false,
  }
  saveRows('export_log', [...exports, exportEntry])
}

function updateUnitOnBackfillAccept(backfill: EntryRow): void {
  const gridId = String(backfill['探方编号'] || '').trim()
  if (!gridId) return
  const units = listRows('excav_unit')
  const affected = units.filter(row =>
    String(row['探方编号'] || '') === gridId && row.status === '已完成'
  )
  if (!affected.length) return
  const updatedUnits = units.map(row => {
    if (String(row['探方编号'] || '') === gridId && row.status === '已完成') {
      return { ...row, status: '已回填', pending: false }
    }
    return row
  })
  saveRows('excav_unit', updatedUnits)
}

function syncArtifactsOnBurialClean(burial: EntryRow): void {
  const burialId = String(burial['墓号'] || '').trim()
  if (!burialId) return
  const artifacts = listRows('artifact_reg')
  const newId = Math.max(0, ...artifacts.map(r => Number(r.id) || 0)) + 1
  const artifactEntry: EntryRow = {
    id: newId,
    器物编号: `AR-${String(newId).padStart(4, '0')}`,
    出土位置: `${burialId}_随葬`,
    器物类型: '陶器',
    登记编号: `ART-${String(newId).padStart(4, '0')}`,
    记录员: String(burial['记录员'] || ''),
    最后记录: new Date().toISOString().slice(0, 10),
    备注: `由${burialId}清理完成自动生成随葬品`,
    status: '待登记',
    pending: true,
    abnormal: false,
  }
  saveRows('artifact_reg', [...artifacts, artifactEntry])
}

export function resetModule(key: string): PageResult {
  resetRows(key)
  return listEntries(key)
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+@-]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function exportEntries(
  key: string,
  filters: Record<string, string> = {},
): { filename: string; content: string } {
  const meta = moduleMeta(key)
  const header = ['id', ...meta.fields, 'status']
  const lines = [header.map(csvCell).join(',')]
  for (const row of filterRows(listRows(key), filters)) {
    lines.push([row.id, ...meta.fields.map((field) => row[field] ?? ''), row.status].map(csvCell).join(','))
  }
  return { filename: `${meta.key}.csv`, content: `\uFEFF${lines.join('\n')}` }
}

export function downloadEntries(key: string, filters: Record<string, string> = {}): void {
  const { filename, content } = exportEntries(key, filters)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function loadOverview(): OverviewResult {
  const rows = allRows()
  const modules = [...MODULE_BY_KEY.values()].map((meta) => {
    const entries = rows[meta.key] ?? []
    return {
      name: meta.name,
      created: entries.length,
      pending: entries.filter((row) => row.pending).length,
      abnormal: entries.filter((row) => row.abnormal).length,
    }
  })
  const cards = [
    { label: '业务模块', value: modules.length },
    { label: '登记总量', value: modules.reduce((sum, item) => sum + item.created, 0) },
    { label: '待处理', value: modules.reduce((sum, item) => sum + item.pending, 0) },
    { label: '异常量', value: modules.reduce((sum, item) => sum + item.abnormal, 0) },
  ]
  return { cards, modules }
}

export function crossModuleAnalysis(): { key: string; name: string; crossCheckCount: number }[] {
  const modules = [...MODULE_BY_KEY.values()]
  return modules.map(meta => {
    const rows = listRows(meta.key)
    let crossCheckCount = 0
    const domain = domainFor(meta.key)
    if (domain.validateCrossModule) {
      for (const row of rows) {
        const values: Record<string, string> = {}
        for (const field of meta.fields) {
          values[field] = String(row[field] ?? '')
        }
        const issues = domain.validateCrossModule(values)
        crossCheckCount += issues.length
      }
    }
    return { key: meta.key, name: meta.name, crossCheckCount }
  })
}

export function detectAnomalies(key: string): { rowId: number; message: string }[] {
  const domain = domainFor(key)
  if (domain.detectAnomalies) {
    return domain.detectAnomalies(listRows(key))
  }
  return []
}

export function getAggregations(key: string): Record<string, unknown> | null {
  const domain = domainFor(key)
  if (domain.aggregations) {
    return domain.aggregations(listRows(key))
  }
  return null
}
