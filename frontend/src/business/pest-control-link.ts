/** 病虫害与防治措施联动：检查病虫害是否有对应防治记录。 */
import { listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

// 只有已确认的施药才算落实；撤回的施药时刻、仅存草稿的回单都不能算已防治。
const EFFECTIVE_STATUS = '已确认'

interface PestStatus {
  pestId: number
  treeCode: string
  pestType: string
  severity: string
  date: string
  hasControl: boolean
  controlRecords: Array<{
    controlId: number
    method: string
    drugName: string
    result: string
    status: string
    effective: boolean
  }>
  warning: string
}

/** 检查指定病虫害是否有防治记录 */
export function checkPestControl(pestId: number): PestStatus {
  const pest = listRows('pest').find((r: EntryRow) => Number(r.id) === pestId)
  if (!pest) throw new Error(`病虫害记录${pestId}不存在`)

  const pestCode = `PEST-${String(pestId).padStart(3, '0')}`
  const controls = listRows('control').filter(
    (r: EntryRow) => String(r['病虫害编号']) === pestCode,
  )
  const effectiveControls = controls.filter((r: EntryRow) => String(r.status) === EFFECTIVE_STATUS)

  let warning = ''
  if (effectiveControls.length === 0) {
    if (controls.length === 0) {
      warning = `⚠ 病虫害「${pest['病虫害种类']}」(危害程度:${pest['危害程度']})暂无防治记录`
    } else {
      warning = `⚠ 病虫害「${pest['病虫害种类']}」(危害程度:${pest['危害程度']})的施药均未确认（撤回/草稿），不算已防治`
    }
  }

  return {
    pestId,
    treeCode: String(pest['树木编号']),
    pestType: String(pest['病虫害种类']),
    severity: String(pest['危害程度']),
    date: String(pest['发现日期']),
    hasControl: effectiveControls.length > 0,
    controlRecords: controls.map((c: EntryRow) => ({
      controlId: Number(c.id),
      method: String(c['防治方法']),
      drugName: String(c['用药名称']),
      result: String(c['效果评估']),
      status: String(c.status),
      effective: String(c.status) === EFFECTIVE_STATUS,
    })),
    warning,
  }
}

/** 扫描所有未防治的病虫害 */
export function scanUncontrolledPests(): PestStatus[] {
  const results: PestStatus[] = []
  const pestRows = listRows('pest')
  for (const pest of pestRows) {
    const status = checkPestControl(Number(pest.id))
    if (!status.hasControl) {
      results.push(status)
    }
  }
  return results
}