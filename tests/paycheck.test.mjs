import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, monthBounds } from '../dist/core.mjs'
import { billKey } from '../dist/features.mjs'
import { paycheck } from '../dist/paycheck.mjs'

const today = '2024-03-15'
const march = monthBounds('2024-03')
const income = { direction: 'income' }
const entry = (day, minor, categoryId, extra = {}) => ({
  at: day + 'T10:02:00', independent: true, direction: 'expense', currency: 'JPY', minor, categoryId, ...extra
})
const bill = (id, start, minor, categoryId, extra = {}) => ({
  id, start, next: start, cycle: 'monthly', independent: true, currency: 'JPY', minor, categoryId, ...extra
})
const state = (entries, bills = [], currency = 'JPY') => ({ entries, features: { bills }, categories: defaults, currency })

test('旧版还款、分卡还款、卡片计划和自定义卡都只扣一次，日常刷卡不混入', () => {
  const input = state([
    entry(today, 100000, 'salary', income), entry(today, 1000, 'misc-4'), entry(today, 2000, 'misc-4-0'),
    entry(today, 3000, 'misc-4-1'), entry(today, 4000, 'mine'), entry(today, 5000, 'misc-4-2', { independent: false })
  ], [bill('mercard', '2024-03-27', 6000, 'misc-4-2')])
  input.categories = [...defaults, { id: 'mine', parentId: 'misc-4', name: '自定义卡' }]
  const plan = paycheck(input, march, today)
  assert.equal(plan.card, 16000)
  assert.equal(plan.otherExpense, 0)
  assert.equal(plan.paid, 10000)
  assert.equal(plan.balance, 84000)
  input.categories = input.categories.map(item => item.id === 'misc-4' ? { ...item, id: 'restored', presetId: item.id }
    : item.parentId === 'misc-4' ? { ...item, parentId: 'restored' } : item)
  input.entries[1].categoryId = 'restored'
  assert.equal(paycheck(input, march, today).card, 16000)
})

test('预计结余包含所有独立收入，当前净额取当日及之前已入账的独立收支', () => {
  const input = state([
    entry('2024-03-28', 120000, 'misc-4'), entry(today, 20000, 'extra-3', income),
    entry('2024-03-01', 100000, 'salary-0', income), entry('2024-03-03', 80000, 'home-0'),
    entry(today, 500, 'food', { independent: false }), entry(today, 999, null, { direction: 'transfer' }),
    entry(today, 999, 'extra', { ...income, independent: false }),
    entry('2024-04-01', 999, 'extra', income)
  ], [
    bill('payday', '2024-03-25', 110000, 'salary', income),
    bill('tax', '2024-03-06', 15000, 'misc-1', { cycle: 'once' }),
    bill('sub', today, 1000, 'comm', { independent: false })
  ])
  const snapshot = structuredClone(input)
  const { items, ...totals } = paycheck(input, march, today)
  assert.deepEqual(totals, {
    income: 230000, expense: 215000, received: 120000,
    paid: 80000, rent: 80000, card: 120000, otherExpense: 15000, balance: 15000,
    cashBalance: 40000, pendingRates: 0, estimated: false
  })
  assert.deepEqual(items.map(item => [item.kind, item.planned]), [
    ['salary', false], ['rent', false], ['otherExpense', true], ['otherIncome', false], ['salary', true], ['card', true]
  ])
  assert.equal(items[2].bill, input.features.bills[1])
  assert.equal(items[2].first, true)
  assert.equal(items[5].entry, input.entries[0])
  assert.deepEqual(input, snapshot)
})

test('提前跨月付款、改期改金额或移至日常账本后，按原期次去重', () => {
  const posted = due => ({ sourceKey: billKey('weekly', due) })
  const input = state([
    entry('2024-02-29', 100, 'home-0', posted('2024-03-01')),
    entry('2024-03-10', 80, 'home-0', posted('2024-03-08')),
    entry('2024-03-22', 100, 'home-0', { ...posted('2024-03-22'), independent: false })
  ], [
    bill('weekly', '2024-03-01', 100, 'home-0', { cycle: 'weekly' }),
    bill('done', today, 99, 'home-0', { cycle: 'once', next: null })
  ])
  const result = paycheck(input, march, today)
  assert.deepEqual(result.items.map(item => [item.day, item.amount, item.first]), [
    ['2024-03-10', 80, undefined], [today, 100, true], ['2024-03-29', 100, false]
  ])
  assert.equal(result.paid, 80)
  assert.equal(result.expense, 280)
})

test('长期未入账的计划跨区间推算，保留周几、月末和闰日规则', () => {
  const input = state([], [
    bill('a', '1900-01-01', 1, null, { cycle: 'weekly' }),
    bill('b', '2000-01-31', 1, null), bill('c', '2000-02-29', 1, null, { cycle: 'yearly' }),
    bill('d', '2024-02-28', 1, null, { cycle: 'once' })
  ])
  const { items } = paycheck(input, { start: '2024-02-29', end: march.end }, today)
  assert.deepEqual(items.map(item => item.day), [
    '2024-02-29', '2024-02-29', '2024-03-04', '2024-03-11', '2024-03-18', '2024-03-25', '2024-03-31'
  ])
  assert.ok(items.every(item => item.planned && !item.first))
  assert.deepEqual(paycheck(input, { start: '2025-02-28', end: '2025-02-28' }, today)
    .items.map(item => item.bill.id), ['b', 'c'])
})

test('识别恢复后的预设分类和未分类的多语言快捷备注，保留明确指定的分类', () => {
  const input = state([
    ...['工资收入', '給与', ' Salary ', '薪資', '工资调整'].map(note => entry(today, 1, null, { ...income, note })),
    entry(today, 2, 'extra', { ...income, note: '工资' }), entry(today, 4, 'restored', income),
    entry(today, 8, 'custom', income), entry(today, 5, 'restored-rent')
  ], [bill('credit', today, 11, null, { name: '信用卡还款' })])
  input.categories = [...defaults, { id: 'restored', presetId: 'salary' }, { id: 'custom', parentId: 'restored' },
    { id: 'restored-rent', presetId: 'home-0' }]
  const result = paycheck(input, march, today)
  assert.deepEqual(['salary', 'otherIncome'].map(kind => result.items.filter(item => item.kind === kind)
    .reduce((total, item) => total + item.amount, 0)), [16, 3])
  assert.deepEqual([result.income, result.rent, result.card, result.balance], [19, 5, 11, 3])
})

test('优先保留已有折算，实际流水按当天汇率，计划按今日参考汇率', () => {
  const input = state([
    entry('2024-03-01', 10000, 'salary', { ...income, yuan: 52500 }),
    entry('2024-03-02', 1000, 'home-0'), entry('2024-03-22', 1000, 'misc-4', { currency: 'USD' })
  ], [bill('subscription', '2024-03-27', 300, null)], 'CNY')
  const calls = []
  const result = paycheck(input, march, today, day => {
    calls.push(day)
    return { CNY: { rate: day === today ? 0.05 : 0.06, date: day }, USD: { rate: 0.01, date: day } }
  })
  assert.deepEqual(calls, ['2024-03-02', today])
  assert.deepEqual(result.items.map(item => item.amount), [52500, 6000, 5000, 1500])
  assert.equal(result.estimated, true)
  assert.equal(result.pendingRates, 0)
  assert.equal(result.balance, 40000)
  assert.equal(input.entries[1].yuan, undefined)
})

test('缺少汇率时相关金额和结余等待换算', () => {
  const input = state([entry(today, 50000, 'salary', income), entry(today, 1000, 'home-0')],
    [bill('unknown', today, 2000, 'misc-4', { currency: 'USD' })])
  const result = paycheck(input, march, today)
  assert.equal(result.pendingRates, 1)
  assert.equal(result.estimated, false)
  assert.equal(result.items[2].amount, null)
  for (const key of ['expense', 'card', 'balance']) assert.equal(result[key], null)
  assert.equal(result.cashBalance, 49000)
  input.entries.push(entry(today, 500, 'extra', { ...income, currency: 'CNY' }))
  const updated = paycheck(input, march, today)
  assert.equal(updated.pendingRates, 2)
  for (const key of ['received', 'income', 'cashBalance']) assert.equal(updated[key], null)
})
