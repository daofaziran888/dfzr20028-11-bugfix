/** 巡查分析看板：统计报告、异常汇总。 */
import { allRows, listRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

interface DashboardData {
  date: string
  overview: {
    totalTrees: number
    totalGrowthRecords: number
    totalPests: number
    totalControls: number
    totalRoutes: number
  }
  alerts: {
    uncontrolledPests: number
    growthWarnings: number
    expiringDonations: number
    budgetIssues: number
  }
  treeStatusDistribution: Record<string, number>
  speciesDistribution: Record<string, number>
}

export function generateDashboard(): DashboardData {
  const today = new Date().toISOString().slice(0, 10)
  const trees = listRows('tree')
  const growth = listRows('growth')

  // 树种分布
  const speciesDist: Record<string, number> = {}
  for (const t of trees) {
    const species = String(t['树种'] ?? '未知')
    speciesDist[species] = (speciesDist[species] || 0) + 1
  }

  // 树木状态分布
  const statusDist: Record<string, number> = {}
  for (const t of trees) {
    const status = String(t.status)
    statusDist[status] = (statusDist[status] || 0) + 1
  }

  // 未防治病虫害数：只有已确认的施药才算落实，撤回/草稿的防治记录不计入。
  const pests = listRows('pest')
  const controls = listRows('control')
  const controlledPestCodes = new Set(
    controls
      .filter((c: EntryRow) => String(c.status) === '已确认')
      .map((c: EntryRow) => String(c['病虫害编号'])),
  )
  let uncontrolledPests = 0
  for (const p of pests) {
    const pestCode = `PEST-${String(p.id).padStart(3, '0')}`
    if (!controlledPestCodes.has(pestCode)) uncontrolledPests++
  }

  // 生长数据异常（通过growth-alert逻辑估算）
  const growthWarnings = detectGrowthWarnings()

  // 认养到期
  const donations = listRows('donation')
  const now = new Date()
  let expiringDonations = 0
  for (const d of donations) {
    const term = String(d['认养期限'] ?? '')
    const match = term.match(/至(\d{4}-\d{2}-\d{2})/)
    if (match) {
      try {
        const expiry = new Date(match[1])
        const days = Math.ceil((expiry.getTime() - now.getTime()) / (86400000))
        if (days <= 30) expiringDonations++
      } catch { /* skip */ }
    }
  }

  return {
    date: today,
    overview: {
      totalTrees: trees.length,
      totalGrowthRecords: growth.length,
      totalPests: pests.length,
      totalControls: controls.length,
      totalRoutes: listRows('route').length,
    },
    alerts: {
      uncontrolledPests,
      growthWarnings,
      expiringDonations,
      budgetIssues: 0,  // 需要逐项计算，此处简化
    },
    treeStatusDistribution: statusDist,
    speciesDistribution: speciesDist,
  }
}

function detectGrowthWarnings(): number {
  let warnings = 0
  const growth = listRows('growth')
  const treeGroups: Record<string, EntryRow[]> = {}
  for (const g of growth) {
    const code = String(g['树木编号'])
    if (!treeGroups[code]) treeGroups[code] = []
    treeGroups[code].push(g)
  }
  for (const [, records] of Object.entries(treeGroups)) {
    if (records.length >= 2) {
      records.sort((a, b) => String(a['测量日期']).localeCompare(String(b['测量日期'])))
      const first = records[0]
      const last = records[records.length - 1]
      const firstHeight = parseFloat(String(first['树高'] ?? '0'))
      const lastHeight = parseFloat(String(last['树高'] ?? '0'))
      const yearsDiff = Math.max(
        (new Date(String(last['测量日期'])).getTime() - new Date(String(first['测量日期'])).getTime()) /
          (365 * 86400000),
        0.5,
      )
      if (yearsDiff > 0 && (lastHeight - firstHeight) / yearsDiff < 0.05) {
        warnings++
      }
    }
  }
  return warnings
}