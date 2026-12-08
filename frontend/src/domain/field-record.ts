import type { EntryRow } from '@/data/types'

export const MODULE = 'field-record'
export const ENTITY = '现场记录'
export const NAME = '现场记录'
export const OPERATION_TERM = "提交确认"
// 现场记录（到场观察/复查）必须写明它依据的是哪一次施药，归档后该归属不可再被改写。
export const FIELDS = ["树木编号", "病虫害编号", "现场日期", "记录类型", "依据防治编号", "观察结论", "记录员"]
export const REQUIRED_FIELDS = ["树木编号", "病虫害编号", "现场日期", "依据防治编号"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"提交确认": "待确认", "提交现场记录": "已确认", "撤回记录": "已撤回"}
// 已确认即视为「已归档」：归档记录的依据防治编号会被业务层锁定。
export const ARCHIVED_STATUS = "已确认"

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
