import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, monthBounds } from '../dist/core.mjs'
import { beforePayday, paycheck } from '../dist/paycheck.mjs'
import { payDetails, paycheckHero, paycheckReport, paycheckTicket, salaryResult } from '../dist/paycheck-ui.mjs'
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

test('缺工资、刚好够、超支和待换算分别提示，不把未知金额当零', () => {
  assert.deepEqual(salaryResult(calculate([])), { label: '先记工资', amount: null })
  assert.deepEqual(salaryResult(calculate([rent])), { label: '还需工资', amount: 80000 })
  assert.deepEqual(salaryResult(calculate([salary, { ...rent, minor: 200000 }])), { label: '工资刚好够', amount: 0 })
  assert.deepEqual(salaryResult(calculate([salary, { ...rent, minor: 200001 }])), { label: '工资缺口', amount: 1, short: true })
  const pending = calculate([salary], [{ ...card, currency: 'USD' }])
  assert.deepEqual(salaryResult(pending), { label: '待换算', amount: null })
  assert.doesNotMatch(ticket(pending), /占工资|NaN/)
})

test('确认还款只改变进度，退款不掩盖工资不足', () => {
  const entries = [salary, rent, { ...salary, id: 'refund', categoryId: 'extra', minor: 10000 }]
  const plan = calculate(entries, [card])
  assert.deepEqual(salaryResult(plan), { label: '预计工资缺口', amount: 5000, short: true })
  assert.match(ticket(plan), /占工资 102\.5%/)
  assert.match(ticket(plan), /其他收入 ¥10,000 · 预计净额 ¥5,000/)
  const details = payDetails(plan, today, 'JPY')
  assert.match(details, /收入合计[\s\S]*210,000/)
  assert.match(details, /提前入账/)
  assert.match(details, /信用卡 &lt;A&gt;/)
  assert.doesNotMatch(details, /信用卡 <A>/)
  const posted = calculate([...entries, { ...rent, minor: card.minor, categoryId: 'misc-4', sourceKey: 'recurring:card:2026-12-20' }], [card])
  assert.equal(posted.salaryBalance, plan.salaryBalance)
  assert.equal(posted.paid, 205000)
  assert.equal(salaryResult(posted).label, '工资缺口')
  assert.doesNotMatch(payDetails(posted, today, 'JPY'), /提前入账/)
})

test('工资占比在临界值两侧不误报刚好够', () => {
  const html = minor => ticket(calculate([salary], [{ ...card, minor }]))
  assert.match(html(199999), /&lt;100%/)
  assert.match(html(200000), /占工资 100%/)
  assert.match(html(200001), /&gt;100%/)
})

test('月末有结余时也能提示发薪前第一笔覆盖不了的账单，同日发薪按当天合并', () => {
  const part = { ...salary, minor: 100000 }
  const plan = calculate([part, rent], [payday, card])
  assert.equal(salaryResult(plan).label, '预计工资结余')
  assert.deepEqual(beforePayday(plan, today), { day: '2026-12-20', short: 105000 })
  assert.match(ticket(plan), /12月20日 付款早于发薪，差 ¥105,000/)
  for (const next of ['2026-12-19', card.next]) {
    assert.equal(beforePayday(calculate([], [card, { ...payday, next, start: next }]), today), null)
  }
  assert.equal(beforePayday(calculate([], [card, { ...payday, next: today, start: today }]), today), null)
  assert.deepEqual(beforePayday(calculate([rent], [payday]), today), { day: today, short: 80000 })
  assert.equal(beforePayday(calculate([], [payday, { ...card, currency: 'CNY' }]), today), null)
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
    assert.doesNotMatch(html, /¥|125,000|&lt;A&gt;|PayPay卡|card-face|占工资|预计工资缺口|pay-short|pay-allocation|pay-note/)
  } finally {
    setPrivacy(false)
    delete globalThis.localStorage
  }
})
