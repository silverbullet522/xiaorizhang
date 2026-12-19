import test from 'node:test'
import assert from 'node:assert/strict'
import { merchantLookup, spendingInsights } from '../dist/journal.mjs'
import { journalPanel } from '../dist/journal-ui.mjs'
import { emptyFeatures, payCycle } from '../dist/features.mjs'
import { setPrivacy } from '../dist/privacy.mjs'

const today = '2026-03-10'
const theme = { country: 'japan', season: 'spring' }
const categories = [
  { id: 'food', direction: 'expense', name: '餐饮', parentId: null },
  { id: 'coffee', direction: 'expense', name: '咖啡', parentId: 'food' },
  { id: 'train', direction: 'expense', name: '电车', parentId: null }
]
const features = emptyFeatures()
features.merchants.push({ id: 'hill', aliases: ['Hill Coffee'], name: '山丘咖啡', categoryId: 'coffee' })
const row = (date, yen, fields) => ({
  at: date + 'T08:30:00', direction: 'expense', categoryId: 'coffee', yen, yuan: 5 * yen, note: '山丘咖啡', ...fields
})
const app = entries => ({ entries, currency: 'JPY', categories, month: '2026-03', features })

test('独立收支按发薪周期比较同期，短月按已过天数对齐，整期比较完整上期', () => {
  const data = { ...app([
    row('2026-01-31', 200), row('2026-02-10', 800), row('2026-02-28', 300), row('2026-03-11', 350)
  ].map(item => ({ ...item, independent:true }))), range:payCycle(today, 31), independent:true }
  data.entries.push(row('2026-03-05', 2000))
  const current = spendingInsights(data, today)
  assert.deepEqual(current.range.previous, { start:'2026-01-31', end:'2026-02-10' })
  assert.equal(current.expense, 300)
  assert.equal(current.change, -0.7)
  assert.equal(current.details.overall.previous.count, 2)
  assert.equal(current.forecast, null)
  assert.match(journalPanel(data, today, theme), /支出较上期同期/)
  const closed = spendingInsights(data, '2026-04-03')
  assert.equal(closed.range.previous.end, '2026-02-27')
  assert.equal(closed.expense, 650)
})

test('月内同期的消费笔数、均价与增量按一级分类和商户别名展开，流水筛选共用匹配规则', () => {
  const data = app([
    row('2026-02-01', 80), row('2026-02-11', 800), row('2026-03-01', 250),
    row(today, 401, { note: 'ＨＩＬＬ coffee - 港店' }), row(today, 100, { categoryId: 'food', note: '' }),
    row(today, 60, { categoryId: 'train', note: '车票' }), row(today, 5000, { direction: 'income' }),
    row(today, 6000, { direction: 'transfer' }), row(today, 9000, { independent: true }), row('2026-03-11', 100)
  ])
  const { overall, increase, frequent, peak } = spendingInsights(data, today).details
  assert.deepEqual(overall.period, { start: '2026-03-01', end: today, amount: 811, count: 4, average: 203 })
  assert.deepEqual(overall.previous, { start: '2026-02-01', end: '2026-02-10', amount: 80, count: 1, average: 80 })
  assert.deepEqual(overall.drivers, [{ category: 'food', amount: 671 }, { category: 'train', amount: 60 }])
  assert.equal(increase.period.average, 250)
  assert.equal(increase.drivers[0].amount, 571)
  assert.equal(increase.drivers[0].shop, 'merchant:hill')
  assert.equal(increase.drivers[1].shop, '')
  assert.equal(frequent.period.count, 2)
  assert.equal(frequent.period.average, 326)
  assert.equal(peak.period.start, today)
  assert.equal(peak.previous, null)
  assert.equal(peak.period.count, 3)
  const lookup = merchantLookup(features.merchants, categories)
  assert.equal(lookup(data.entries[3].note).key, frequent.filter.shop)
  assert.equal(lookup(null).key, '')
  const html = journalPanel(data, today, theme)
  assert.match(html, /主要增幅来源/)
  assert.match(html, /data-category="food" data-shop="merchant:hill"/)
  assert.match(html, /data-start="2026-02-01" data-end="2026-02-10"/)
})

test('支出下降可回看上期消失的分类，连续下降可回看三个月各自的平均值', () => {
  const data = app([
    row('2025-12-01', 500), row('2026-01-01', 300), row('2026-02-01', 200),
    row('2026-02-01', 600, { categoryId: 'train' }), row(today, 100)
  ])
  const { overall, decline } = spendingInsights(data, today).details
  assert.deepEqual(overall.drivers[0], { category: 'train', amount: -600 })
  assert.deepEqual(decline.monthsData.map(p => p.average), [200, 300, 500])
  assert.match(journalPanel(data, today, theme), /data-start="2026-02-01" data-end="2026-02-10" data-category="train"/)
})

test('发薪周期和自选区间只展示区间内的支出，排除另一账本，不误算环比或待换算均价', () => {
  const data = { ...app([
    row('2026-02-24', 200, { independent: true }), row('2026-02-25', 500, { independent: true }),
    row(today, 900), row(today, 720, { categoryId: null, independent: true })
  ]), independent: true, range: { start: '2026-02-25', end: '2026-03-24' }, currency: 'CNY' }
  const { details, forecast } = spendingInsights(data, today)
  assert.equal(details.overall.period.amount, 6100)
  assert.equal(details.overall.period.average, 3050)
  assert.equal(details.overall.previous, null)
  assert.equal(details.category.filter.category, '')
  assert.equal(forecast, null)
  data.entries[1].yuan = null
  assert.equal(spendingInsights(data, today).details, undefined)
  assert.match(journalPanel(data, today, theme), /1 笔待换算/)
  assert.doesNotMatch(journalPanel(app([]), today, theme), /data-action="insight-ledger"/)
})

test('展开参数转义用户输入，隐藏模式移除备注、精确金额和流水跳转参数', t => {
  const note = '小店" <em>咖啡</em>'
  const data = app([row(today, 31587, { note }), row(today, 31587, { note })])
  const html = journalPanel(data, today, theme)
  assert.match(html, /data-label="小店&quot; &lt;em&gt;咖啡&lt;\/em&gt;"/)
  assert.doesNotMatch(html, /<em>/)
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem() {}, removeItem() {} } })
  t.after(() => {
    setPrivacy(false)
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  setPrivacy(true)
  assert.doesNotMatch(journalPanel(data, today, theme), /小店|31,587|63,174|data-shop|insight-ledger/)
})
