/**
 * 病虫害防治轮次与现场记录归属。
 *
 * 关键规则（对应野外补传药单场景）：
 * 1. 只有「已确认」的施药才算数；已撤回的施药时刻、仅保存草稿的补防回单都不能算「已处理」。
 * 2. 轮次只在有效施药之间递增：撤回/草稿记录不占用轮次号。
 * 3. 现场记录（到场观察/复查）必须写明依据的原施药；已归档（已确认）记录的依据锁定，
 *    同树另一轮施药不得把本轮已归档的现场记录挪过去。
 * 4. 养护派工只能挂在有效施药上；挂到撤回/草稿施药的派工可修复到同病虫害的有效施药。
 */
import { listRows, saveRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'

export const CONTROL_VALID_STATUS = '已确认'
export const CONTROL_WITHDRAWN_STATUS = '已撤回'
export const TYPE_SUPPLEMENT = '补防'
export const TYPE_NORMAL = '正常防治'
export const SIGN_SIGNED = '有签名'
const FIELD_ARCHIVED_STATUS = '已确认'

export interface ControlRound {
  controlId: number
  controlCode: string
  pestCode: string
  recordType: string
  signature: string
  applicationDate: string
  status: string
  valid: boolean
  /** 仅有效施药有轮次号；撤回/草稿为 null。 */
  round: number | null
  excludeReason: string
}

export interface ControlInterval {
  pestCode: string
  fromControlCode: string
  toControlCode: string
  fromDate: string
  toDate: string
  days: number
}

export interface SupplementarySummary {
  pestCode: string
  signed: ControlRound[]
  draftOnly: ControlRound[]
  withdrawn: ControlRound[]
  /** 只有确有签名并已确认的补防才算已处理。 */
  processedCount: number
}

export interface TreeTreatmentSummary {
  treeCode: string
  normalRounds: ControlRound[]
  supplementaryRounds: ControlRound[]
  excluded: ControlRound[]
  validCount: number
}

export interface ReviewerWorkItem {
  pestCode: string
  treeCode: string
  controlId: number
  controlCode: string
  recordType: string
  applicationDate: string
  reason: string
}

export function controlCodeOf(controlId: number): string {
  return `CONTROL-${String(controlId).padStart(3, '0')}`
}

function pestCodeOf(pestId: number): string {
  return `PEST-${String(pestId).padStart(3, '0')}`
}

function findControlByCode(code: string): EntryRow | undefined {
  return listRows('control').find((row) => controlCodeOf(Number(row.id)) === code)
}

function isValidControl(row: EntryRow): boolean {
  return String(row.status) === CONTROL_VALID_STATUS
}

function treeCodeOfPest(pestCode: string): string {
  const pestId = Number(String(pestCode).replace(/^PEST-/, ''))
  const pest = listRows('pest').find((row) => Number(row.id) === pestId)
  return pest ? String(pest['树木编号']) : ''
}

function toRound(row: EntryRow, round: number | null, excludeReason: string): ControlRound {
  return {
    controlId: Number(row.id),
    controlCode: controlCodeOf(Number(row.id)),
    pestCode: String(row['病虫害编号']),
    recordType: String(row['记录类型'] ?? TYPE_NORMAL),
    signature: String(row['签名状态'] ?? ''),
    applicationDate: String(row['施药日期'] ?? ''),
    status: String(row.status),
    valid: round !== null,
    round,
    excludeReason,
  }
}

/** 列出某条病虫害下的施药轮次；轮次号只在有效（已确认）施药之间递增。 */
export function listControlRounds(pestCode: string): ControlRound[] {
  const rows = listRows('control')
    .filter((row) => String(row['病虫害编号']) === pestCode)
    .sort((a, b) => {
      const byDate = String(a['施药日期'] ?? '').localeCompare(String(b['施药日期'] ?? ''))
      return byDate !== 0 ? byDate : Number(a.id) - Number(b.id)
    })

  let round = 0
  return rows.map((row) => {
    if (isValidControl(row)) {
      round += 1
      return toRound(row, round, '')
    }
    const reason =
      String(row.status) === CONTROL_WITHDRAWN_STATUS
        ? '施药时刻已撤回，未实际发生'
        : '仅保存草稿/未确认，不能算已处理'
    return toRound(row, null, reason)
  })
}

/** 补防回单汇总：确有签名、仅保存草稿、已撤回各归各类。 */
export function summarizeSupplementary(pestCode: string): SupplementarySummary {
  const rounds = listControlRounds(pestCode).filter((item) => item.recordType === TYPE_SUPPLEMENT)
  const signed = rounds.filter((item) => item.valid && item.signature === SIGN_SIGNED)
  const draftOnly = rounds.filter((item) => item.status === '草稿')
  const withdrawn = rounds.filter((item) => item.status === CONTROL_WITHDRAWN_STATUS)
  return {
    pestCode,
    signed,
    draftOnly,
    withdrawn,
    processedCount: signed.length,
  }
}

/** 防治间隔：仅统计相邻两次有效施药之间的天数。 */
export function controlIntervals(pestCode: string): ControlInterval[] {
  const valid = listControlRounds(pestCode).filter((item) => item.valid)
  const intervals: ControlInterval[] = []
  for (let i = 1; i < valid.length; i += 1) {
    const prev = valid[i - 1]
    const current = valid[i]
    const days = Math.round(
      (new Date(current.applicationDate).getTime() - new Date(prev.applicationDate).getTime()) /
        86400000,
    )
    intervals.push({
      pestCode,
      fromControlCode: prev.controlCode,
      toControlCode: current.controlCode,
      fromDate: prev.applicationDate,
      toDate: current.applicationDate,
      days,
    })
  }
  return intervals
}

/** 按树汇总：正常防治轮次、补防轮次与被排除的无效施药分开列。 */
export function summarizeTreeTreatment(treeCode: string): TreeTreatmentSummary {
  const pestCodes = listRows('pest')
    .filter((row) => String(row['树木编号']) === treeCode)
    .map((row) => pestCodeOf(Number(row.id)))

  const rounds = pestCodes.flatMap((code) => listControlRounds(code))
  const normalRounds = rounds.filter((item) => item.valid && item.recordType !== TYPE_SUPPLEMENT)
  const supplementaryRounds = rounds.filter(
    (item) => item.valid && item.recordType === TYPE_SUPPLEMENT,
  )
  const excluded = rounds.filter((item) => !item.valid)
  return {
    treeCode,
    normalRounds,
    supplementaryRounds,
    excluded,
    validCount: normalRounds.length + supplementaryRounds.length,
  }
}

/** 复查员下一步可实领的工作：有效施药里还没有已归档复查的那些。 */
export function reviewerQueue(pestCode?: string): ReviewerWorkItem[] {
  const controls = listRows('control').filter((row) =>
    pestCode ? String(row['病虫害编号']) === pestCode : true,
  )
  const archivedRecords = listRows('field-record').filter(
    (row) => String(row.status) === FIELD_ARCHIVED_STATUS,
  )

  const items: ReviewerWorkItem[] = []
  for (const control of controls) {
    if (!isValidControl(control)) continue
    const code = controlCodeOf(Number(control.id))
    // 只要存在锚定该施药的已归档现场记录（复查或到场观察），就视为已有到场跟进，不再入队。
    const hasFollowUp = archivedRecords.some(
      (row) => String(row['依据防治编号']) === code,
    )
    if (hasFollowUp) continue
    const pc = String(control['病虫害编号'])
    items.push({
      pestCode: pc,
      treeCode: treeCodeOfPest(pc),
      controlId: Number(control.id),
      controlCode: code,
      recordType: String(control['记录类型'] ?? TYPE_NORMAL),
      applicationDate: String(control['施药日期'] ?? ''),
      reason: '施药已确认，尚缺已归档复查',
    })
  }
  return items.sort((a, b) => a.applicationDate.localeCompare(b.applicationDate))
}

/** 网络恢复后交回到场观察：写明它依据的原施药，依据必须是已确认的施药。 */
export function submitFieldObservation(
  fieldRecordId: number,
  basisControlCode: string,
): ActionResult {
  const rows = listRows('field-record')
  const index = rows.findIndex((row) => Number(row.id) === fieldRecordId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${fieldRecordId} 的现场记录` }

  const target = rows[index]
  if (String(target.status) === FIELD_ARCHIVED_STATUS) {
    return { ok: false, message: '现场记录已归档，不能重复交回或改写依据' }
  }
  const basis = findControlByCode(basisControlCode)
  if (!basis) return { ok: false, message: `依据施药 ${basisControlCode} 不存在` }
  if (!isValidControl(basis)) {
    return { ok: false, message: `依据施药 ${basisControlCode} 不是已确认状态，不能作为现场记录依据` }
  }

  const pestCode = String(basis['病虫害编号'])
  const updated: EntryRow = {
    ...target,
    status: FIELD_ARCHIVED_STATUS,
    pending: false,
    abnormal: false,
    病虫害编号: pestCode,
    树木编号: treeCodeOfPest(pestCode),
    依据防治编号: basisControlCode,
  }
  const next = [...rows]
  next[index] = updated
  saveRows('field-record', next)
  return { ok: true, message: `现场记录已交回归档，依据原施药 ${basisControlCode}` }
}

/** 改写现场记录依据：未归档才可改；已归档记录锁定，防止被另一轮施药挪走。 */
export function repointObservationBasis(
  fieldRecordId: number,
  newControlCode: string,
): ActionResult {
  const rows = listRows('field-record')
  const index = rows.findIndex((row) => Number(row.id) === fieldRecordId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${fieldRecordId} 的现场记录` }

  const target = rows[index]
  if (String(target.status) === FIELD_ARCHIVED_STATUS) {
    return {
      ok: false,
      message: '现场记录已归档，其依据的原施药已锁定，不能改挂到同树另一轮施药',
    }
  }
  const basis = findControlByCode(newControlCode)
  if (!basis) return { ok: false, message: `目标施药 ${newControlCode} 不存在` }
  if (!isValidControl(basis)) {
    return { ok: false, message: `目标施药 ${newControlCode} 未确认，不能作为依据` }
  }

  const pestCode = String(basis['病虫害编号'])
  const updated: EntryRow = {
    ...target,
    病虫害编号: pestCode,
    树木编号: treeCodeOfPest(pestCode),
    依据防治编号: newControlCode,
  }
  const next = [...rows]
  next[index] = updated
  saveRows('field-record', next)
  return { ok: true, message: `现场记录依据已改挂到 ${newControlCode}` }
}

/** 给补防回单补签名：只有未确认且无签名的补防能签，撤回件不能补签复活。 */
export function signSupplementaryControl(controlId: number): ActionResult {
  const rows = listRows('control')
  const index = rows.findIndex((row) => Number(row.id) === controlId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${controlId} 的防治记录` }

  const target = rows[index]
  if (String(target['记录类型']) !== TYPE_SUPPLEMENT) {
    return { ok: false, message: '只有补防回单需要补签名' }
  }
  if (String(target.status) === CONTROL_WITHDRAWN_STATUS) {
    return { ok: false, message: '补防已撤回，不能补签当作已处理' }
  }
  if (String(target['签名状态']) === SIGN_SIGNED && isValidControl(target)) {
    return { ok: false, message: '补防回单已有签名，无需重复签名' }
  }

  const updated: EntryRow = {
    ...target,
    status: CONTROL_VALID_STATUS,
    pending: false,
    abnormal: false,
    签名状态: SIGN_SIGNED,
  }
  const next = [...rows]
  next[index] = updated
  saveRows('control', next)
  return { ok: true, message: `补防回单 ${controlCodeOf(controlId)} 已签名确认` }
}

/**
 * 修复养护派工归属：派工错挂到撤回/草稿施药时，改挂到同病虫害下真正有效的施药。
 * 优先选择同记录类型（补防→补防）的有效施药，否则取日期最近的有效施药。
 */
export function repairDispatchAttribution(maintainId: number): ActionResult & {
  from?: string
  to?: string
} {
  const rows = listRows('maintain')
  const index = rows.findIndex((row) => Number(row.id) === maintainId)
  if (index < 0) return { ok: false, message: `没有找到编号为 ${maintainId} 的养护派工` }

  const dispatch = rows[index]
  const linkedCode = String(dispatch['关联防治编号'] ?? '')
  const linked = linkedCode ? findControlByCode(linkedCode) : undefined
  if (linked && isValidControl(linked)) {
    return { ok: true, message: `派工归属正确，仍指向有效施药 ${linkedCode}` }
  }
  if (!linked) {
    return { ok: false, message: '派工未关联防治记录，无法判定原病虫害，需人工补录' }
  }

  const pestCode = String(linked['病虫害编号'])
  const sameType = String(linked['记录类型'] ?? TYPE_NORMAL)
  const candidates = listRows('control').filter(
    (row) => String(row['病虫害编号']) === pestCode && isValidControl(row),
  )
  if (candidates.length === 0) {
    return { ok: false, message: `病虫害 ${pestCode} 下没有有效施药，无可改挂目标` }
  }
  const preferred =
    candidates.find((row) => String(row['记录类型'] ?? TYPE_NORMAL) === sameType) ??
    candidates.sort((a, b) =>
      String(b['施药日期'] ?? '').localeCompare(String(a['施药日期'] ?? '')),
    )[0]
  const toCode = controlCodeOf(Number(preferred.id))

  const updated: EntryRow = {
    ...dispatch,
    关联防治编号: toCode,
    abnormal: false,
  }
  const next = [...rows]
  next[index] = updated
  saveRows('maintain', next)
  return {
    ok: true,
    message: `派工归属已修复：${linkedCode} → ${toCode}`,
    from: linkedCode,
    to: toCode,
  }
}
