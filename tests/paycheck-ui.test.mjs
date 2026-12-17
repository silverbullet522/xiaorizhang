import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, monthBounds } from '../dist/core.mjs'
import { incomeTimingGap, paycheck } from '../dist/paycheck.mjs'
import { balanceResult, payDetails, paycheckHero, paycheckReport, paycheckTicket } from '../dist/paycheck-ui.mjs'
import { setPrivacy } from '../dist/privacy.mjs'

const today = '2026-12-17'
const period = monthBounds('2026-12')
const salary = { id: 'pay', categoryId: 'salary', minor: 200000, currency: 'JPY', independent: true,
  direction: 'income', at: today + 'T10:00:00' }
const rent = { ...salary, id: 'rent', direction: 'expense', categoryId: 'home-0', minor: 80000 }
const card = { id: 'card', categoryId: 'misc-4', minor: 125000, currency: 'JPY', independent: true,
  name: '信用卡 <A>', cycle: 'once', next: '2026-12-20', start: '2026-12-20' }
const payday = { ...card, id: 'wage', name: '发薪', categoryId: 'salary', direction: 'income', minor: 230000,
  next: '2026-12-25', start: '2026-12-25' }
const calculate = (entries, bills = []) => paycheck({ entries, features: { bills }, categories: defaults, currency: 'JPY' }, period, today)
const ticket = plan => paycheckTicket(plan, 'JPY', today)

test('空账本、收支持平、收入不足和待换算各有对应提示', () => {
  assert.deepEqual(balanceResult(calculate([])), { label: '暂无收支', amount: null })
  assert.deepEqual(balanceResult(calculate([rent])), { label: '收支缺口', amount: 80000, short: true })
  assert.deepEqual(balanceResult(calculate([salary, { ...rent, minor: 200000 }])), { label: '收支持平', amount: 0 })
  assert.deepEqual(balanceResult(calculate([salary, { ...rent, minor: 200001 }])), { label: '收支缺口', amount: 1, short: true })
  const pending = calculate([salary], [{ ...card, currency: 'USD' }])
  assert.deepEqual(balanceResult(pending), { label: '待换算', amount: null })
  const pendingIncome = calculate([rent, { ...salary, categoryId: 'extra', currency: 'USD' }])
  assert.deepEqual(balanceResult(pendingIncome), { label: '待换算', amount: null })
  assert.doesNotMatch(ticket(pendingIncome), /占收入|NaN/)
})

test('退款覆盖原有缺口，首页、报表和明细金额一致，确认还款只改变进度', () => {
  const entries = [salary, rent, { ...salary, id: 'refund', categoryId: 'extra', minor: 10000 }]
  const plan = calculate(entries, [card])
  assert.deepEqual(balanceResult(plan), { label: '预计结余', amount: 5000, short: false })
  assert.match(paycheckHero(plan, 'JPY', today, '12月', ''), /预计结余[\s\S]*¥5,000/)
  assert.match(paycheckReport(plan, 'JPY'), /预计结余[\s\S]*¥5,000/)
  assert.match(ticket(plan), /占收入 97\.6%/)
  assert.match(ticket(plan), /收入合计[\s\S]*210,000/)
  const details = payDetails(plan, today, 'JPY')
  assert.match(details, /收入合计[\s\S]*210,000/)
  assert.match(details, /提前入账/)
  assert.match(details, /信用卡 &lt;A&gt;/)
  assert.doesNotMatch(details, /信用卡 <A>/)
  const posted = calculate([...entries, { ...rent, minor: card.minor, categoryId: 'misc-4', sourceKey: 'recurring:card:2026-12-20' }], [card])
  assert.equal(posted.balance, plan.balance)
  assert.equal(posted.paid, 205000)
  assert.equal(balanceResult(posted).label, '收支结余')
  assert.doesNotMatch(payDetails(posted, today, 'JPY'), /提前入账/)
})

test('收入占比在临界值两侧保留收支差异', () => {
  const html = minor => ticket(calculate([salary], [{ ...card, minor }]))
  assert.match(html(199999), /&lt;100%/)
  assert.match(html(200000), /占收入 100%/)
  assert.match(html(200001), /&gt;100%/)
})

test('来自其他分类的计划收入参与预计结余和到账时间提醒', () => {
  const part = { ...salary, minor: 100000 }
  const refund = { ...payday, name: '退款', categoryId: 'extra-3' }
  const plan = calculate([part, rent], [refund, card])
  assert.deepEqual(balanceResult(plan), { label: '预计结余', amount: 125000, short: false })
  assert.deepEqual(incomeTimingGap(plan, today), { day: '2026-12-20', short: 105000 })
  assert.match(ticket(plan), /12月20日 预计资金缺口 ¥105,000/)
  assert.match(ticket(plan), /待到账 ¥230,000/)
  for (const next of ['2026-12-19', card.next]) {
    assert.equal(incomeTimingGap(calculate([], [card, { ...refund, next, start: next }]), today), null)
  }
  assert.equal(incomeTimingGap(calculate([], [card, { ...refund, next: today, start: today }]), today), null)
  assert.deepEqual(incomeTimingGap(calculate([rent], [refund]), today), { day: today, short: 80000 })
  assert.equal(incomeTimingGap(calculate([], [refund, { ...card, currency: 'CNY' }]), today), null)
  assert.deepEqual(balanceResult(calculate([], [refund])), { label: '预计结余', amount: 230000, short: false })
  assert.deepEqual(balanceResult(calculate([{ ...part, categoryId: null }])), { label: '收支结余', amount: 100000, short: false })
})

test('分卡计划保留自定义账单名和卡种，隐私模式隐藏卡种、金额、占比和缺口状态', () => {
  const plan = calculate([salary, rent], [{ ...card, categoryId: 'misc-4-0' }])
  const details = payDetails(plan, today, 'JPY')
  assert.match(details, /信用卡 &lt;A&gt;/)
  assert.match(details, /PayPay卡 · 信用卡 &lt;A&gt;/)
  assert.match(details, /card-face/)
  globalThis.localStorage = { setItem() {}, removeItem() {} }
  try {
    setPrivacy(true)
    const html = [paycheckHero(plan, 'JPY', today, '12月', ''), ticket(plan), paycheckReport(plan, 'JPY'),
      payDetails(plan, today, 'JPY')].join('')
    assert.match(html, /••••/)
    assert.doesNotMatch(html, /¥|125,000|&lt;A&gt;|PayPay卡|card-face|占收入|预计缺口|pay-short|pay-allocation|pay-note/)
  } finally {
    setPrivacy(false)
    delete globalThis.localStorage
  }
})
