import type { EntryRow } from '@/data/types'

export const MODULE = 'control'
export const ENTITY = '防治记录'
export const NAME = '防治措施'
export const OPERATION_TERM = "提交确认"
export const FIELDS = ["病虫害编号", "记录类型", "签名状态", "防治方法", "用药名称", "用药量", "施药日期", "施药人", "效果评估"]
export const REQUIRED_FIELDS = ["病虫害编号", "防治方法", "用药名称"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交确认": "待确认", "提交防治记录": "已确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
