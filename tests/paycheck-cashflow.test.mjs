import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, monthBounds } from '../dist/core.mjs'
import { canPostCard, cardBillAt, cardCalendar, cardDueDate, cashflow, firstCardDue } from '../dist/cashflow.mjs'
import { cardList, createCardManager } from '../dist/card-manager.mjs'
import { billKey, validFeature } from '../dist/features.mjs'
import { incomeTimingGap, paycheck } from '../dist/paycheck.mjs'
import { balanceResult, payDetails, paycheckReport, paycheckTicket } from '../dist/paycheck-ui.mjs'
import { setPrivacy } from '../dist/privacy.mjs'

const today = '2024-02-15'
const feb = monthBounds('2024-02')
const card = { id: 'paypay', name: 'PayPay卡', categoryId: 'misc-4-0', independent: true, currency: 'JPY',
  cycle: 'monthly', start: '2024-01-31', next: '2024-01-31', anchor: '1900-01-31', minor: 0,
  statements: { '2024-02': 43000, '2024-03': 0, '2024-04': 65000 } }
const manual = { id: 'paid', direction: 'expense', minor: 5000, independent: true, currency: 'JPY',
  categoryId: card.categoryId, at: '2024-02-08T14:05:00' }
const income = { ...manual, id: 'income', direction: 'income', categoryId: 'extra', minor: 8000, at: '2024-02-12T12:15:00' }
const once = { id: 'fixed', name: '其他还款', categoryId: card.categoryId, independent: true, currency: 'JPY',
  cycle: 'once', start: '2024-02-25', next: '2024-02-25', minor: 17000 }
const state = (bills = [card], entries = []) => ({ categories: defaults, features: { bills }, entries, currency: 'JPY' })
const calculate = (ledger, range = feb, opening = null) => paycheck(ledger, range, today, undefined, opening)

test('卡账单按还款月独立，月末钳制可恢复，待出账和免还不混淆', () => {
  assert.equal(cardDueDate('2023-02', 31), '2023-02-28')
  const plan = calculate(state(), { start: '2024-01-25', end: '2024-04-30' })
  assert.deepEqual(plan.items.map(item => [item.day, item.amount]), [
    ['2024-01-31', null], ['2024-02-29', 43000], ['2024-04-30', 65000]
  ])
  assert.equal(plan.pendingStatements, 1)
  assert.equal(plan.pendingRates, 0)
  assert.equal(plan.balance, -108000)
  assert.equal(plan.card, 108000)
  assert.equal(card.minor, 0)
  assert.equal(cardBillAt(once, once.start), once)
  const unknown = calculate(state(), monthBounds('2024-01'))
  assert.deepEqual(balanceResult(unknown), { label: '待出账', amount: null })
  assert.match(paycheckTicket(unknown, 'JPY', today), /未计入 1 笔待出账还款/)
  assert.match(paycheckReport(unknown, 'JPY'), /待出账/)
  assert.match(payDetails(unknown, today, 'JPY'), /data-action="card-statement"/)
  assert.match(cardList(state(), '2024-03', today), /无需还款/)
  assert.equal(calculate(state(), monthBounds('2024-03')).items.length, 0)
})

test('旧月份待出账不阻止后续月份核对，已到期的已知金额优先提醒', () => {
  assert.equal(firstCardDue(card, [], [card], today), '2024-01-31')
  assert.equal(firstCardDue(card, [], [card], '2024-02-29'), '2024-02-29')
  assert.equal(canPostCard(card, '2024-02-29', manual, [], [card], today), true)
  for (const day of ['2024-01-31', '2024-02-28', '2024-03-31']) {
    assert.equal(canPostCard(card, day, manual, [], [card], today), false)
  }
  for (const bad of [{ ...manual, direction: 'income' }, { ...manual, at: '2024-02-16T00:00:00' }]) {
    assert.equal(canPostCard(card, '2024-02-29', bad, [], [card], today), false)
  }
  const old = { ...card, start: '1900-01-31', next: '1900-01-31', statements: { '9999-12': 400 } }
  assert.equal(firstCardDue(old, [], [old], '9999-12-31'), '9999-12-31')
  assert.equal(calculate(state([old]), monthBounds('9999-12')).card, 400)
})

test('提前跨月还款只抵扣原期，调整还款日或变更账本不会重新生成同月还款', () => {
  const early = { ...manual, sourceKey: billKey(card.id, '2024-04-30') }
  const ledger = state([card], [early])
  assert.equal(calculate(ledger).card, 48000)
  assert.equal(calculate(ledger, monthBounds('2024-04')).card, 0)
  assert.equal(canPostCard(card, '2024-04-30', manual, [early], [card], today), false)
  const moved = { ...card, anchor: '1900-01-25', start: '2024-01-25', next: '2024-01-25' }
  const relocated = { ...early, independent: false, categoryId: null }
  assert.equal(canPostCard(moved, '2024-04-25', manual, [relocated], [moved], today), false)
  assert.match(cardList(ledger, '2024-04', today), /已还/)
  assert.equal(calculate(state([moved], [relocated])).card, 43000)
})

test('同卡手记、单次或固定计划优先于按月金额，其他卡和日常消费不会误抵扣', () => {
  assert.equal(calculate(state([card], [manual])).card, 5000)
  assert.equal(calculate(state([card, once])).card, 17000)
  assert.equal(calculate(state([card, once], [manual])).card, 22000)
  assert.equal(calculate(state([card], [{ ...manual, independent: false }])).card, 43000)
  assert.equal(calculate(state([card], [{ ...manual, categoryId: 'misc-4-1' }])).card, 48000)
  assert.equal(canPostCard(card, '2024-02-29', manual, [manual], [card], today), false)
  assert.equal(canPostCard(card, '2024-02-29', manual, [], [once, card], today), false)
  assert.match(cardList(state([card, once]), '2024-02', today), /2月25日[\s\S]*已有还款计划/)
  const fixed = { ...once, cycle: 'monthly' }
  const skipped = { ...card, statements: { ...card.statements, '2024-01': 0 } }
  assert.equal(firstCardDue(skipped, [], [fixed, skipped], today), null)
  assert.equal(calculate(state([card, fixed]), monthBounds('2024-04')).card, fixed.minor)
  const paused = { ...card, categoryId: null, next: null }
  const uncategorized = { ...manual, categoryId: null }
  assert.equal(cardCalendar(paused, [uncategorized], [paused]).at('2024-02').inactive, true)
  assert.equal(firstCardDue(paused, [], [paused]), null)
  assert.equal(calculate(state([paused])).items.length, 0)
  assert.match(cardList(state([paused], [uncategorized]), '2024-02', today), /请重新选卡/)
})

test('余额时间线计入期初本金，收支和工资结余不变，最低余额按每天结束时计算', () => {
  const wage = { ...once, id: 'salary', direction: 'income', categoryId: 'salary', minor: 35000,
    next: '2024-02-28', start: '2024-02-28' }
  const ledger = state([once, wage], [manual, income])
  const plan = calculate(ledger, feb, 10000)
  assert.equal(plan.income, 43000)
  assert.equal(plan.balance, 21000)
  assert.equal(plan.cashBalance, 3000)
  assert.deepEqual(incomeTimingGap(plan, today), { day: once.next, short: 4000 })
  const timeline = cashflow(plan, today)
  assert.deepEqual(timeline.rows.map(row => row.after), [5000, 13000, -4000, 31000])
  assert.deepEqual(timeline.lowest, { day: once.next, balance: -4000 })
  assert.match(payDetails(plan, today, 'JPY'), /2月25日 最低余额 −¥4,000[\s\S]*缺口 ¥4,000/)
  const covered = calculate(ledger, feb, 14000)
  assert.equal(incomeTimingGap(covered, today), null)
  assert.equal(covered.balance, plan.balance)
  const sameDay = { ...income, at: '2024-02-08T17:00:00' }
  const combined = cashflow(calculate(state([], [sameDay, manual])), today)
  assert.deepEqual(combined.rows.map(row => row.after), [-5000, 3000])
  assert.deepEqual(combined.lowest, { day: '2024-02-08', balance: 3000 })
})

test('未确认收入和待出账不虚增可用余额，待换算不展示确定缺口', () => {
  const pending = { ...once, id: 'wage', direction: 'income', categoryId: 'salary', start: today, next: today }
  const debt = { ...card, statements: {} }
  const plan = calculate(state([debt, pending], [income]), feb, -1000)
  assert.equal(plan.income, income.minor + pending.minor)
  assert.deepEqual(cashflow(plan, today).rows.map(row => row.after), [7000, 7000, 7000])
  assert.match(payDetails(plan, today, 'JPY'), /到期未确认的收入暂不计入余额/)
  const unknown = calculate(state([{ ...card, currency: 'USD' }], [income]))
  assert.equal(unknown.pendingRates, 1)
  assert.equal(cashflow(unknown, today).lowest, null)
  assert.equal(cashflow(unknown, today).rows.at(-1).after, null)
  assert.doesNotMatch(payDetails(unknown, today, 'JPY'), /最低余额|缺口 ¥|NaN/)
})

test('隐私模式不显示余额时间线、卡名、金额或还款状态', () => {
  const ledger = state()
  const plan = calculate(ledger, feb, 12345)
  globalThis.localStorage = { setItem() {}, removeItem() {} }
  try {
    setPrivacy(true)
    const html = payDetails(plan, today, 'JPY') + cardList(ledger, '2024-02', today)
    assert.match(html, /••••/)
    assert.doesNotMatch(html, /余额时间线|PayPay|card-face|¥|12,345|43,000|缺口|已还|待还|已过还款日/)
  } finally {
    setPrivacy(false)
    delete globalThis.localStorage
  }
})

function managerFixture(bills = []) {
  const ledger = state(bills)
  const directions = new Map(defaults.map(item => [item.id, item.direction]))
  let html
  const manager = createCardManager({
    state: ledger, today: () => today, period: () => ({ start: '2024-01-26', end: '2024-02-25' }),
    openDialog: (_, body) => { html = body },
    formError: message => { html = message },
    saveFeature: (list, value, previous) => {
      const valid = validFeature(list, value, directions)
      assert.ok(valid)
      assert.equal(previous, ledger.features.bills[0])
      ledger.features.bills = [valid]
      return 'saved'
    },
    onSaved: () => {}
  })
  const submit = (dataset, values) => manager.forms[dataset.due ? 'card-statement-form' : 'card-settings-form']({
    dataset, isConnected: true,
    elements: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]))
  })
  return { manager, submit, html: () => html, stored: () => ledger.features.bills[0] }
}

test('管理卡片可建卡、跨月填金额和修改、留空清除或设免还，按币种保留小数', async () => {
  const { manager, html, submit, stored } = managerFixture()
  manager.actions['card-manager']({})
  assert.match(html(), /2024年2月/)
  manager.actions['card-settings']({})
  assert.match(html(), /data-id="" data-month="2024-02"/)
  await submit({ month: '2024-02', id: '' }, { day: '31', category: card.categoryId, currency: 'CNY', amount: '180.23' })
  const { id } = stored()
  assert.equal(stored().start, '2024-02-29')
  assert.equal(stored().anchor, '1900-01-31')
  assert.deepEqual(stored().statements, { '2024-02': 18023 })
  assert.match(html(), /180\.23 CNY/)
  const due = '2024-03-31'
  const change = amount => {
    manager.actions['card-statement']({ value: id, due })
    return submit({ id, due, month: '2024-03' }, { amount })
  }
  await change('-1')
  assert.match(html(), /请输入零或有效的正数金额/)
  await change('450')
  assert.deepEqual(stored().statements, { '2024-02': 18023, '2024-03': 45000 })
  await change('0')
  assert.match(html(), /无需还款/)
  await change('')
  assert.match(html(), /待出账/)
  assert.deepEqual(stored().statements, { '2024-02': 18023 })
})

test('按月固定还款可沿用原计划标识转换，原金额只用于首月', async () => {
  const fixed = { ...once, cycle: 'monthly', start: '2023-12-25', sourceEntryId: 'old-payment' }
  const { manager, html, submit, stored } = managerFixture([fixed])
  manager.actions['card-manager']({})
  assert.match(html(), /改为按月填金额/)
  manager.editBill(fixed.id)
  assert.match(html(), /value="17000"/)
  await submit({ id: fixed.id, month: '2024-02' }, { day: '25', category: card.categoryId, amount: '17000' })
  assert.equal(stored().id, fixed.id)
  assert.equal(stored().sourceEntryId, fixed.sourceEntryId)
  assert.equal(stored().start, '2024-02-25')
  assert.deepEqual(stored().statements, { '2024-02': 17000 })
  assert.equal(cardBillAt(stored(), '2024-03-25').minor, null)
})
