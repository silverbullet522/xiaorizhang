import test from 'node:test'
import assert from 'node:assert/strict'
import { csvRows, duplicatePreviews, importRows } from '../dist/core.mjs'
import {
  billCycles, billKey, budgetUsage, dailyAllowance, canPostBill, emptyFeatures, findMerchantRule, firstUnpostedDate, ledgerCsv,
  nextBillDate, nextFutureBillDate, pendingFeatureRestore, validFeature
} from '../dist/features.mjs'

test('PayPay 以交易明细区分同号付款和多笔退款，并可匹配旧流水', () => {
  const [headers, ...data] = csvRows([
    '取引日,出金金額（円）,入金金額（円）,取引内容,取引先,取引番号',
    '2026/10/20 10:00:00,-,300,返金,店,A1',
    '2026/10/18 10:00:00,-,100,返金,店,A1',
    '2026/10/16 10:00:00,900,-,支払い,店,A1',
    '2026/10/20 10:00:00,-,300,返金,店,A1'
  ].join('\n'))
  const rows = importRows({ headers, rows: data.map((cells, i) => ({ cells, number: i + 2 })) }, {})
  assert.deepEqual(duplicatePreviews(rows, []).map(row => row.duplicate), [false, false, false, true])
  const old = { ...rows[0].entry, id: 'test-existing', sourceKey: 'statement:A1', note: '用户改过备注' }
  const previews = duplicatePreviews(rows, [old])
  assert.deepEqual(previews.map(row => row.duplicate), [true, false, false, true])
  assert.equal(previews[0].match.entry.id, old.id)
  assert.equal(duplicatePreviews(rows, [])[3].match.number, 2)
  const edited = { ...rows[2].entry, at: '2026-11-01T00:00:00', minor: 1200 }
  assert.equal(duplicatePreviews(rows, [edited])[2].duplicate, true)
})

const categories = [{ id: 'food', parentId: null, direction: 'expense' }, { id: 'delivery', parentId: 'food', direction: 'expense' }]
const expense = (at, yen, yuan, categoryId = 'delivery') => ({ at, yen, yuan, categoryId, direction: 'expense' })

test('商户别名接收全角和门店后缀，分类仍要符合收支方向', () => {
  const rule = { id: 'rocket', name: 'Rocket Now', aliases: ['ROCKETNOW JPN'], categoryId: 'delivery' }
  assert.deepEqual(findMerchantRule([rule], 'ＲＯＣＫＥＴＮＯＷ ＪＰＮ - 東京', categories, 'expense'),
    { rule, note: 'Rocket Now', categoryId: 'delivery' })
  assert.equal(findMerchantRule([rule], 'Rocket Now', categories, 'income').categoryId, null)
})

test('预算按币种汇总子分类和待换算笔数', () => {
  const entries = [expense('2026-02-28T23:30:00', 800, 3800), expense('2026-03-03T10:00:00', 1000, 4800),
    expense('2026-03-31T10:00:00', 400, null), { ...expense('2026-03-31T11:00:00', 10000, 50000), direction: 'income' }]
  const [budget] = budgetUsage(entries, categories, [{ id: 'b1', categoryId: 'food', currency: 'CNY', minor: 5000 }], '2026-03')
  assert.deepEqual([budget.spent, budget.pending, budget.remaining], [4800, 1, 200])
})

test('固定账单在短月顺延到月末，下一月恢复原日期并跳过已记的期次', () => {
  const bill = { id: 'test-rent', start: '2024-01-31', next: '2024-01-31', cycle: 'monthly' }
  assert.equal(nextBillDate(bill, bill.start), '2024-02-29')
  assert.equal(nextBillDate(bill, '2024-02-29'), '2024-03-31')
  assert.equal(firstUnpostedDate(bill, new Set([billKey(bill.id, bill.next)])), '2024-02-29')
  assert.equal(nextBillDate({ start: '2024-02-29', cycle: 'yearly' }, '2024-02-29'), '2025-02-28')
  assert.equal(nextBillDate({ cycle: 'weekly' }, '2024-02-28'), '2024-03-06')
})

const repayment = { id: 'card', name: '信用卡还款', categoryId: null, currency: 'JPY', minor: 45000,
  independent: true, start: '2027-01-05', next: '2027-01-05', cycle: 'once' }

test('一次性还款只保留原定日期，已记账或已结束后不再生成下一期', () => {
  const valid = item => validFeature('bills', item, new Map())
  const ended = { ...repayment, next: null }
  assert.deepEqual(billCycles, ['weekly', 'monthly', 'yearly', 'once'])
  assert.deepEqual(valid(repayment), repayment)
  assert.deepEqual(valid(ended), ended)
  assert.equal(valid({ ...repayment, next: '2027-02-05' }), null)
  assert.equal(nextBillDate(repayment, repayment.start), null)
  assert.equal(nextFutureBillDate(repayment.start, repayment.start, 'once'), null)
  assert.equal(firstUnpostedDate(ended, new Set()), null)
  assert.equal(firstUnpostedDate(repayment, new Set([billKey(repayment.id, repayment.start)])), null)
})

test('独立账单只可提前确认最早一期，实际入账日不得晚于今天，日常账单仍须到期', () => {
  const today = '2026-12-31'
  const entry = { ...expense(today + 'T23:59:59', 45000, null, null), independent: true }
  const due = repayment.start
  const posted = new Set([billKey(repayment.id, due)])
  const canPost = (bill, date, item = entry, keys = new Set()) => canPostBill(bill, date, item, keys, today)
  assert.ok(canPost(repayment, due))
  assert.ok(!canPost(repayment, due, { ...entry, at: '2027-01-01T00:00:00' }))
  assert.ok(!canPost(repayment, due, { ...entry, at: '2026-11-31T12:00:00' }))
  assert.ok(!canPost(repayment, due, { ...entry, direction: 'income' }))
  assert.ok(!canPost(repayment, due, entry, posted))
  assert.ok(!canPost({ ...repayment, next: null }, due))
  const salary = { ...repayment, direction: 'income', cycle: 'monthly' }
  const income = { ...entry, direction: 'income' }
  assert.ok(canPost(salary, due, income))
  assert.ok(!canPost(salary, '2027-02-05', income))
  assert.ok(canPost(salary, '2027-02-05', income, posted))
  const daily = { id: 'daily', start: due, next: due, cycle: 'monthly' }
  assert.ok(!canPost(daily, due))
  assert.ok(canPost({ ...daily, start: today, next: today }, today))
})

test('零流水备份仅填补本地空列表，保留日常和独立计划并映射分类', () => {
  const current = { ...emptyFeatures(), budgets: [{ id: 'local' }], merchants: [{ id: 'shop' }] }
  const rent = { id: 'rent', name: '房租', start: '2026-12-01', next: '2027-01-01', cycle: 'monthly',
    minor: 60000, currency: 'JPY', categoryId: 'home' }
  const ended = { ...repayment, id: 'old', next: null }
  const goals = [{ id: 'goal' }]
  const incoming = { ...emptyFeatures(), bills: [rent, ended, repayment], goals }
  const result = pendingFeatureRestore(current, incoming, id => id === 'home' ? 'local-home' : id)
  assert.deepEqual(result, {
    features: { ...current, goals, bills: [{ ...rent, categoryId: 'local-home' }, repayment] },
    billsRestored: 2, goalsRestored: true
  })
  assert.equal(rent.categoryId, 'home')
  assert.deepEqual(current.bills, [])
  const occupied = { ...current, bills: [ended] }
  assert.deepEqual(pendingFeatureRestore(occupied, incoming, () => assert.fail('已有模板时不应新增分类')), {
    features: { ...occupied, goals }, billsRestored: 0, goalsRestored: true
  })
  const existing = { ...current, goals: [{ id: 'other' }] }
  assert.deepEqual(pendingFeatureRestore(existing, incoming), {
    features: { ...existing, bills: [rent, repayment] }, billsRestored: 2, goalsRestored: false
  })
  assert.deepEqual(pendingFeatureRestore(current, { ...incoming, bills: [ended] }), {
    features: { ...current, goals }, goalsRestored: true
  })
  assert.deepEqual(pendingFeatureRestore(current, { ...incoming, goals: [] }), {
    features: { ...current, bills: [rent, repayment] }, billsRestored: 2
  })
})

test('总预算和分类预算只计算日常支出，独立收支不占用额度也不增加待换算笔数', () => {
  const budgets = [
    { id: 'total', categoryId: null, currency: 'JPY', minor: 2500 },
    { id: 'food', categoryId: 'food', currency: 'JPY', minor: 2000 }
  ]
  const entries = [
    expense('2026-03-03T10:00:00', 1000, 5000),
    expense('2026-03-04T10:00:00', 1700, 8500, null),
    expense('2026-03-05T10:00:00', null, 2500, null),
    expense('2026-02-28T23:59:59', 4000, 20000, null),
    { ...expense('2026-03-06T09:00:00', 70000, null), independent: true },
    { ...expense('2026-03-06T09:30:00', null, 25000), independent: true },
    { ...expense('2026-03-06T10:00:00', 800, 4000, null), direction: 'income' }
  ]
  const result = budgetUsage(entries, categories, budgets, '2026-03')
  assert.deepEqual(result.map(item => [item.spent, item.remaining, item.pending]), [[2700, -200, 1], [1000, 1000, 0]])
  const [cny] = budgetUsage(entries, categories, [{ ...budgets[1], currency: 'CNY' }], '2026-03')
  assert.deepEqual([cny.spent, cny.pending], [5000, 0])
  assert.deepEqual(validFeature('budgets', budgets[0], new Map()), budgets[0])
})

test('固定收入和支出分别校验分类，旧账单仍默认为日常支出', () => {
  const directions = new Map([['salary', 'income'], ['home-0', 'expense']])
  const rent = { id: 'rent', name: '房租', categoryId: 'home-0', currency: 'JPY', minor: 70000,
    start: '2026-03-01', next: '2026-04-01', cycle: 'monthly' }
  const salary = { ...rent, id: 'pay', name: '工资', categoryId: 'salary', direction: 'income', independent: true }
  const valid = item => validFeature('bills', item, directions)
  assert.deepEqual(valid({ ...rent, direction: 'expense', independent: false }), rent)
  assert.deepEqual(valid({ ...rent, independent: true }), { ...rent, independent: true })
  assert.deepEqual(valid(salary), salary)
  assert.equal(valid({ ...salary, categoryId: null }).direction, 'income')
  assert.equal(valid({ ...salary, categoryId: 'home-0' }), null)
  assert.equal(valid({ ...rent, categoryId: 'salary' }), null)
  assert.equal(valid({ ...rent, categoryId: null, direction: 'transfer' }), null)
  assert.equal(valid({ ...rent, independent: 'false' }), null)
})

test('从旧流水创建固定账单时跨过已过去的期次并保留原扣款日', () => {
  const source = '2024-01-31'
  assert.equal(nextFutureBillDate(source, '2024-02-01', 'monthly'), '2024-02-29')
  assert.equal(nextFutureBillDate(source, '2024-02-29', 'monthly'), '2024-03-31')
  assert.equal(nextFutureBillDate(source, '2024-02-07', 'weekly'), '2024-02-14')
  const bill = { id: 'bill', categoryId: null, currency: 'JPY', minor: 1800, name: '网络费',
    start: '2024-02-29', next: '2024-02-29', cycle: 'monthly', anchor: source, sourceEntryId: 'test-entry' }
  const saved = validFeature('bills', bill, new Map())
  assert.deepEqual(saved, bill)
  assert.equal(nextBillDate(saved, saved.next), '2024-03-31')
})

test('CSV 保留原币金额、单元格引号与换行，并中和主动公式', () => {
  const entry = { at: '2026-11-19T08:30:00', currency: 'CNY', minor: 1024, yen: 230, yuan: 1024,
    categoryId: 'delivery', note: '＝1+1,"测试"\n第二行', direction: 'expense' }
  const csv = ledgerCsv([entry], ['日期'], () => '餐饮 / 外卖', () => '支出')
  assert.equal(csv.charCodeAt(0), 0xFEFF)
  assert.deepEqual(csvRows(csv.slice(1))[1],
    ['2026-11-19 08:30:00', '支出', 'CNY', '10.24', '餐饮 / 外卖', "'" + entry.note, '230', '10.24'])
  const headers = ['日期', '收支类型', '币种', '原币金额', '分类', '备注', '折算日元', '折算人民币', '账本']
  const combined = ledgerCsv([entry, { ...entry, independent: true }], headers, () => '餐饮 / 外卖', () => '支出',
    item => item.independent ? '独立收支' : '日常收支')
  assert.deepEqual(csvRows(combined.slice(1)).map(row => row[8]), ['账本', '日常收支', '独立收支'])
})

test('每日可用按本月含今天的天数向下取整，缺汇率、非当月或分类预算不估算', () => {
  const budget = { remaining: 1001, categoryId: null, pending: 0 }
  const allowance = (day, fields) => dailyAllowance({ ...budget, ...fields }, '2024-02', day)
  assert.deepEqual(allowance('2024-02-27'), { days: 3, minor: 333 })
  assert.deepEqual(allowance('2024-02-29'), { days: 1, minor: 1001 })
  assert.equal(allowance('2024-02-01', { remaining: -2 }).minor, 0)
  assert.equal(allowance('2024-02-01', { categoryId: 'a' }), null)
  assert.equal(allowance('2024-02-01', { pending: 1 }), null)
  assert.equal(allowance('2024-03-01'), null)
})
