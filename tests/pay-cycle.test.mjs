import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyFeatures, payCycle, pendingFeatureRestore, readFeatures, validFeature } from '../dist/features.mjs'
import { offsetDate } from '../dist/core.mjs'

test('发薪周期独立钳制每月日期，跨年与闰年都首尾相接', () => {
  assert.deepEqual(payCycle('2026-01-24', 25), { start:'2025-12-25', end:'2026-01-24', payday:25 })
  assert.deepEqual(payCycle('2024-02-29', 31), { start:'2024-02-29', end:'2024-03-30', payday:31 })
  assert.equal(payCycle('2023-02-28', 31, 1).start, '2023-03-31')
  assert.equal(payCycle('2023-02-28', 31, -1).start, '2023-01-31')
  for (let day = 1; day <= 31; day++) {
    for (let m = 0; m < 25; m++) {
      const cycle = payCycle('2023-01-31', day, m)
      const next = payCycle(cycle.start, day, 1)
      assert.equal(offsetDate(cycle.end, 1), next.start)
      assert.deepEqual(payCycle(next.start, day, -1), cycle)
    }
  }
  assert.equal(payCycle('2026-01-01', 32), null)
  assert.equal(payCycle('2026-02-29', 25), null)
})

test('期初余额按日期币种隔离，备份含零值与负值且不覆盖本机已有设置', () => {
  const opening = { id:'2026-01-25-JPY', start:'2026-01-25', currency:'JPY', minor:0 }
  const yuan = { ...opening, currency:'CNY', id:'2026-01-25-CNY', minor:-500 }
  const features = readFeatures({ openings:[opening, yuan, { ...opening, currency:'CNY' }] }, new Map())
  assert.deepEqual(features.openings, [opening, yuan])
  assert.equal(pendingFeatureRestore(emptyFeatures(), features).openingsRestored, 2)
  assert.equal(pendingFeatureRestore(features, features).openingsRestored, 0)
})

test('每月还款计划校验账本、日期、金额并区分未知和免还', () => {
  const cards = new Map([['card','expense']])
  const bill = { id:'r', categoryId:'card', name:'Card', start:'2026-01-31', next:'2026-01-31', anchor:'1900-01-31', cycle:'monthly',
    minor:0, independent:true, currency:'JPY', statements:{ '2026-01':0, '2026-02':1234 } }
  assert.deepEqual(validFeature('bills', bill, cards), bill)
  for (const change of [{ statements:{ '2026-13':1 } }, { statements:{ '2026-01':-1 } }, { statements:[] },
    { independent:false }, { cycle:'weekly' }, { minor:100 }, { next:null }]) {
    assert.equal(validFeature('bills',{...bill,...change},cards),null)
  }
})
