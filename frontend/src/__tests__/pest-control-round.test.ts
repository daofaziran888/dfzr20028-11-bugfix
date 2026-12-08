import { describe, it, expect, beforeEach } from 'vitest'
import { resetRows, listRows } from '@/data/local-store'
import { runAction } from '@/api/local-service'
import { checkPestControl, generateDashboard } from '@/business'
import {
  listControlRounds,
  summarizeSupplementary,
  controlIntervals,
  summarizeTreeTreatment,
  reviewerQueue,
  submitFieldObservation,
  repointObservationBasis,
  signSupplementaryControl,
  repairDispatchAttribution,
} from '@/business/pest-control-round'

// 每个用例都回到示例数据，避免 jsdom localStorage 缓存互相串。
beforeEach(() => {
  resetRows('pest')
  resetRows('control')
  resetRows('maintain')
  resetRows('field-record')
})

describe('PEST-004 施药轮次：撤回与草稿不占轮次', () => {
  it('只有已确认的施药计入轮次，撤回时刻和草稿回单不占号', () => {
    const rounds = listControlRounds('PEST-004')
    expect(rounds.map((r) => r.controlCode)).toEqual([
      'CONTROL-003',
      'CONTROL-004',
      'CONTROL-005',
      'CONTROL-006',
    ])
    const valid = rounds.filter((r) => r.valid)
    expect(valid.map((r) => r.round)).toEqual([1, 2])
    expect(valid.map((r) => r.controlCode)).toEqual([
      'CONTROL-003',
      'CONTROL-005',
    ])

    // CONTROL-004 已撤回、CONTROL-006 仅草稿，均无轮次号且给出排除原因。
    const withdrawn = rounds.find((r) => r.controlCode === 'CONTROL-004')!
    const draft = rounds.find((r) => r.controlCode === 'CONTROL-006')!
    expect(withdrawn.round).toBeNull()
    expect(withdrawn.excludeReason).toContain('撤回')
    expect(draft.round).toBeNull()
    expect(draft.excludeReason).toContain('草稿')
  })

  it('补防不会被错算成同树的第二次正常防治（按记录类型分列）', () => {
    const summary = summarizeTreeTreatment('TREE-001')
    // 正常防治只有 PEST-001 一次 + PEST-004 第一轮一次。
    expect(summary.normalRounds.map((r) => r.controlCode).sort()).toEqual(
      ['CONTROL-001', 'CONTROL-003'].sort(),
    )
    // 有效的补防只有签名确认的 CONTROL-005。
    expect(summary.supplementaryRounds.map((r) => r.controlCode)).toEqual(['CONTROL-005'])
    // 撤回与草稿进 excluded，不计入有效数。
    expect(summary.excluded.map((r) => r.controlCode).sort()).toEqual(
      ['CONTROL-004', 'CONTROL-006'].sort(),
    )
    expect(summary.validCount).toBe(3)
  })
})

describe('补防回单：确有签名与仅保存草稿各一次，未发生的不算已处理', () => {
  it('签名/草稿/撤回三类归位，processedCount 只认签名确认件', () => {
    const summary = summarizeSupplementary('PEST-004')
    expect(summary.signed.map((r) => r.controlCode)).toEqual(['CONTROL-005'])
    expect(summary.draftOnly.map((r) => r.controlCode)).toEqual(['CONTROL-006'])
    expect(summary.withdrawn.map((r) => r.controlCode)).toEqual(['CONTROL-004'])
    // 未发生的补防（撤回）和传到一半的草稿都不能算「已处理」。
    expect(summary.processedCount).toBe(1)
  })

  it('给传到一半的补防回单补签名后才计入已处理，撤回件不能补签复活', () => {
    const before = summarizeSupplementary('PEST-004')
    expect(before.draftOnly).toHaveLength(1)

    const signResult = signSupplementaryControl(6)
    expect(signResult.ok).toBe(true)

    const after = summarizeSupplementary('PEST-004')
    expect(after.signed.map((r) => r.controlCode).sort()).toEqual(
      ['CONTROL-005', 'CONTROL-006'].sort(),
    )
    expect(after.draftOnly).toHaveLength(0)
    expect(after.processedCount).toBe(2)

    // 已撤回的 CONTROL-004 不允许补签。
    const revive = signSupplementaryControl(4)
    expect(revive.ok).toBe(false)
    expect(revive.message).toContain('撤回')
  })

  it('checkPestControl 与看板不把撤回/草稿算成已防治', () => {
    const pest4 = checkPestControl(4)
    expect(pest4.hasControl).toBe(true) // CONTROL-003、005 已确认
    const noneEffective = checkPestControl(2) // PEST-002 无任何防治
    expect(noneEffective.hasControl).toBe(false)

    const dashboard = generateDashboard()
    // PEST-001/003/004 有有效施药，PEST-002 没有 → 仅 1 条未防治。
    expect(dashboard.alerts.uncontrolledPests).toBe(1)
  })
})

describe('防治间隔：只看相邻有效施药', () => {
  it('PEST-004 间隔只在已确认施药间计算，撤回的 09-15 被跳过', () => {
    const intervals = controlIntervals('PEST-004')
    // 种子态下仅 CONTROL-003（09-08）、CONTROL-005（09-26）已确认，间隔 18 天。
    expect(intervals.map((i) => [i.fromControlCode, i.toControlCode])).toEqual([
      ['CONTROL-003', 'CONTROL-005'],
    ])
    expect(intervals[0].days).toBe(18)
    // 没有任何间隔引用已撤回的 CONTROL-004。
    expect(intervals.some((i) => i.fromControlCode === 'CONTROL-004')).toBe(false)
  })

  it('草稿回单未确认前不产生新间隔，补签名后才出现 09-26 → 10-02 的 6 天间隔', () => {
    expect(
      listControlRounds('PEST-004').find((r) => r.controlCode === 'CONTROL-006')!.round,
    ).toBeNull()
    expect(controlIntervals('PEST-004')).toHaveLength(1)

    expect(signSupplementaryControl(6).ok).toBe(true)
    const intervals = controlIntervals('PEST-004')
    expect(intervals).toHaveLength(2)
    expect(intervals[1]).toMatchObject({
      fromControlCode: 'CONTROL-005',
      toControlCode: 'CONTROL-006',
      days: 6,
    })
  })
})

describe('复查员下一步可实领的工作', () => {
  it('列出所有缺已归档复查的有效施药，撤回/草稿施药不入队', () => {
    const queue = reviewerQueue()
    const codes = queue.map((item) => item.controlCode)
    // CONTROL-002、003 已有归档复查；其余有效施药入队。
    expect(codes).toContain('CONTROL-001')
    expect(codes).toContain('CONTROL-005')
    expect(codes).not.toContain('CONTROL-002')
    expect(codes).not.toContain('CONTROL-003')
    // 撤回与草稿永远不是可领工作。
    expect(codes).not.toContain('CONTROL-004')
    expect(codes).not.toContain('CONTROL-006')
  })

  it('可按病虫害过滤，PEST-004 下一步是补防 CONTROL-005 的复查', () => {
    const queue = reviewerQueue('PEST-004')
    // CONTROL-003 已有归档复查；CONTROL-005 还欠一次复查。
    expect(queue.map((item) => item.controlCode)).toEqual(['CONTROL-005'])
    expect(queue[0].reason).toContain('复查')
  })
})

describe('到场观察交回：说明依据的原施药', () => {
  it('网络恢复后草稿到场观察可交回，并锚定已确认的原施药', () => {
    // field-record #2 是掉线留下的草稿，依据 CONTROL-005（已确认）。
    const result = submitFieldObservation(2, 'CONTROL-005')
    expect(result.ok).toBe(true)
    const saved = listRows('field-record').find((r) => Number(r.id) === 2)!
    expect(saved.status).toBe('已确认')
    expect(saved['依据防治编号']).toBe('CONTROL-005')

    // 交回后进入复查员队列核销：CONTROL-005 不再欠复查。
    expect(reviewerQueue('PEST-004').map((i) => i.controlCode)).not.toContain('CONTROL-005')
  })

  it('不能把到场观察锚定到已撤回或不存在的施药', () => {
    const withdrawn = submitFieldObservation(2, 'CONTROL-004')
    expect(withdrawn.ok).toBe(false)
    expect(withdrawn.message).toContain('已确认')
    const missing = submitFieldObservation(2, 'CONTROL-999')
    expect(missing.ok).toBe(false)
  })

  it('已归档记录不能重复交回', () => {
    const again = submitFieldObservation(1, 'CONTROL-003')
    expect(again.ok).toBe(false)
    expect(again.message).toContain('归档')
  })
})

describe('归属锁定：另一轮施药不得挪走本轮已归档现场记录', () => {
  it('已归档（已确认）现场记录的依据防治编号不可改挂', () => {
    // field-record #1 已归档、依据 CONTROL-003，尝试改挂到 CONTROL-005 必须被拒。
    const blocked = repointObservationBasis(1, 'CONTROL-005')
    expect(blocked.ok).toBe(false)
    expect(blocked.message).toContain('锁定')
    const stillAnchored = listRows('field-record').find((r) => Number(r.id) === 1)!
    expect(stillAnchored['依据防治编号']).toBe('CONTROL-003')
  })

  it('未归档草稿在依据有效时允许改挂，并同步病虫害与树木归属', () => {
    // field-record #2 是草稿，允许在有效施药间改挂。
    const ok = repointObservationBasis(2, 'CONTROL-003')
    expect(ok.ok).toBe(true)
    const moved = listRows('field-record').find((r) => Number(r.id) === 2)!
    expect(moved['依据防治编号']).toBe('CONTROL-003')
    expect(moved['病虫害编号']).toBe('PEST-004')
    // 不允许改挂到撤回件。
    const bad = repointObservationBasis(2, 'CONTROL-004')
    expect(bad.ok).toBe(false)
  })

  it('服务层同样冻结归档记录：撤回等动作一律拒绝', () => {
    const result = runAction('field-record', 1, '撤回记录')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('锁定')
    const frozen = listRows('field-record').find((r) => Number(r.id) === 1)!
    expect(frozen.status).toBe('已确认')
  })
})

describe('养护派工归属修复', () => {
  it('错挂到撤回施药的派工改挂到同病虫害的有效补防', () => {
    // 种子数据里 maintain #2 错挂到已撤回的 CONTROL-004。
    const before = listRows('maintain').find((r) => Number(r.id) === 2)!
    expect(before['关联防治编号']).toBe('CONTROL-004')

    const repaired = repairDispatchAttribution(2)
    expect(repaired.ok).toBe(true)
    expect(repaired.from).toBe('CONTROL-004')
    expect(repaired.to).toBe('CONTROL-005')

    const after = listRows('maintain').find((r) => Number(r.id) === 2)!
    expect(after['关联防治编号']).toBe('CONTROL-005')
    expect(after.abnormal).toBe(false)
  })

  it('已正确指向有效施药的派工不被改动', () => {
    // 先把派工修到有效施药，再调用一次应为幂等无操作。
    repairDispatchAttribution(2)
    const again = repairDispatchAttribution(2)
    expect(again.ok).toBe(true)
    expect(again.message).toContain('归属正确')
  })
})
