import test from 'node:test'
import assert from 'node:assert/strict'
import { bookEntries, moveToBook, summarize, within, monthBounds } from '../dist/core.mjs'
import { journal, reportPeriod, shiftMonth, spendingInsights, footprints } from '../dist/journal.mjs'
import { readFeatures, emptyFeatures, validFeature } from '../dist/features.mjs'
import { goalCard, journalPanel, stampCalendar } from '../dist/journal-ui.mjs'
import { cardText } from '../dist/postcard.mjs'
import { emptyReplica, mergeLedgerChanges, replicaLedger, sameLedger } from '../dist/sync-ledger.mjs'
import { displayMoney, setPrivacy, syncPrivacy, privacyKey } from '../dist/privacy.mjs'
import { festival, chooseScenery, scenery, sceneLayer, sceneryKey, sceneryControls } from '../dist/scene.mjs'
import { spendingWeek, transaction } from '../dist/ui.mjs'
import { saveLanguage } from '../dist/i18n.mjs'

const categories = [
  { id: 'meals', direction: 'expense', name: '吃喝', parentId: null },
  { id: 'coffee', direction: 'expense', name: '咖啡', parentId: 'meals' },
  { id: 'snack', direction: 'expense', name: '甜品', parentId: 'meals' }
]
const entry = (date, yen, overrides) => ({
  id: 'id', at: date + 'T10:02:00', direction: 'expense', categoryId: 'coffee', currency: 'JPY',
  minor: yen, yen, yuan: yen * 5, note: '海风咖啡', ...overrides
})
const month = '2024-03'
const today = '2024-03-10'
const theme = { country: 'china', season: 'autumn', night: true }
const state = entries => ({ entries, categories, month, currency: 'JPY', features: emptyFeatures() })
const goal = { id: 'wish', name: '旅行', currency: 'JPY', minor: 8000, saved: 2750 }

test('同月日常消费与独立房租、信用卡还款、工资分开汇总，切换币种和日期保持一致', () => {
  const records = [
    entry(today, 850),
    entry(today, 75000, { independent: true, categoryId: 'home-0', note: '房租' }),
    entry(today, 25000, { independent: true, categoryId: 'misc-4', note: '信用卡还款' }),
    entry('2024-03-05', 300000, { independent: true, direction: 'income', categoryId: 'salary', note: '工资' }),
    entry('2024-02-01', 15000, { independent: true }),
    entry('2024-02-01', 425),
    entry(today, 2000, { direction: 'transfer', independent: true })
  ]
  const daily = bookEntries(records)
  const separate = bookEntries(records, true)
  const thisMonth = item => within(item, monthBounds(month))
  const totals = (rows, currency) => {
    const { expense, income, net } = summarize(rows.filter(thisMonth), currency)
    return [expense, income, net]
  }
  assert.deepEqual(totals(daily, 'JPY'), [850, 0, -850])
  assert.deepEqual(totals(separate, 'JPY'), [100000, 300000, 200000])
  assert.deepEqual(totals(separate, 'CNY'), [500000, 1500000, 1000000])
  assert.match(spendingWeek(daily, today, 'JPY'), /支出 ¥850/)
  assert.doesNotMatch(spendingWeek(daily, today, 'JPY'), /100,000/)
  assert.equal(footprints(daily, month, today).recorded, 1)
  assert.equal(footprints(separate, month, today).recorded, 2)
  const dailyReport = spendingInsights(state(daily), today)
  assert.equal(dailyReport.change, 1)
  const special = { ...state(separate), independent: true }
  special.features.budgets.push({ categoryId: null, currency: 'JPY', minor: 500 })
  const report = spendingInsights(special, today)
  assert.equal(report.count, 3)
  assert.equal(report.forecast, null)
  assert.equal(report.over, null)
  assert.equal(journal(separate, categories, 'JPY', reportPeriod(month, true, today), true).expense, 115000)
  assert.equal(journal(daily, categories, 'JPY', reportPeriod(month, true, today), true).expense, 1275)
})

test('移动流水保留原始信息和汇率，独立账的待换算记录不会影响日常统计', () => {
  const original = entry(today, 300, { sourceKey: 'recurring:rent:' + today, yuan: null, fx: {}, note: '房租' })
  const moved = moveToBook(original, true)
  const rows = [entry(today, 100), moved]
  assert.equal(summarize(bookEntries(rows), 'CNY').pending, 0)
  assert.equal(summarize(bookEntries(rows, true), 'CNY').pending, 1)
  assert.deepEqual(moveToBook(moved, false), original)
  assert.equal(moved.independent, true)
  assert.equal(original.independent, undefined)
})

function preferences(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  } })
  t.after(() => {
    saveLanguage('zh-CN')
    setPrivacy(false)
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  return values
}

test('未完月份和年度按同期比较，完整月份对比整月，闰日及跨年取有效日期', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftMonth('1900-01', -1), null)
  assert.equal(shiftMonth('9999-12', 1), null)
  assert.deepEqual(reportPeriod(month, false, today), {
    start: '2024-03-01', end: today, last: '2024-03-31',
    previous: { start: '2024-02-01', end: '2024-02-10' }
  })
  assert.equal(reportPeriod(month, false, '2024-03-30').previous.end, '2024-02-29')
  assert.equal(reportPeriod('2024-02', false, today).previous.end, '2024-01-31')
  assert.equal(reportPeriod('2024-02', true, '2024-02-29').previous.end, '2023-02-28')
  assert.equal(reportPeriod('2025-01', false, today).previous, null)
})

test('按自然月和父分类统计，同期不含上月后半月，别名归并，估算按同币种总预算对照', () => {
  const app = state([
    entry('2024-02-02', 400), entry('2024-02-15', 800),
    entry('2024-03-02', 200), entry(today, 300, { categoryId: 'snack', note: 'SEABREEZE - 港口店' }),
    entry(today, 8000, { direction: 'transfer' }), entry('2024-03-11', 1200)
  ])
  app.features.merchants.push({ id: 'sea', name: '海风咖啡', aliases: ['Sea Breeze'], categoryId: 'coffee' })
  app.features.budgets.push({ categoryId: null, minor: 10, currency: 'CNY' },
    { categoryId: 'meals', minor: 800, currency: 'JPY' }, { categoryId: null, minor: 1300, currency: 'JPY' })
  const report = spendingInsights(app, today)
  assert.equal(report.count, 2)
  assert.equal(report.expense, 500)
  assert.equal(report.change, .25)
  assert.deepEqual(report.increase, { id: 'meals', extra: 100 })
  assert.equal(report.category.key, 'meals')
  assert.equal(report.category.amount, 500)
  assert.equal(report.frequent.name, '海风咖啡')
  assert.equal(report.frequent.count, 2)
  assert.equal(report.frequent.amount, 500)
  assert.equal(report.forecast, 1550)
  assert.equal(report.over, 250)
  assert.equal(report.savings, null)
  assert.equal(report.peak.key, today)
  assert.equal(report.bins.length, 31)
  assert.equal(report.bins[9].expense, 300)
  assert.equal(spendingInsights(app, '2024-03-06').forecast, null)
  assert.equal(spendingInsights(app, '2024-04-01').forecast, null)
})

test('趋势需要连续三个完整月份，缺月、未换算和自选区间都不推断走势', () => {
  const app = state([entry('2023-12-30', 500), entry('2024-01-02', 300),
    entry('2024-02-01', 200), entry(today, 50)])
  assert.deepEqual(spendingInsights(app, today).decline, { id: 'meals', difference: 300, end: '2024-02' })
  const custom = spendingInsights({ ...app, range: { start: '2023-12-31', end: '2024-02-02' } }, today)
  assert.equal(custom.expense, 500)
  assert.equal(custom.forecast, null)
  assert.equal(custom.change, null)
  assert.equal(custom.decline, undefined)
  app.entries[1].yen = null
  assert.equal(spendingInsights(app, today).decline, undefined)
  app.entries.splice(1, 1)
  assert.equal(spendingInsights(app, today).decline, undefined)
})

test('年报按月汇总，净收支、储蓄率、无支出记录天数排除未来和转账', () => {
  const entries = [
    entry('2023-03-10', 100), entry('2023-03-11', 700), entry('2024-01-01', 300, { direction: 'income' }),
    entry('2024-02-02', 10, { direction: 'transfer' }), entry('2024-02-29', 20, { note: 'ＣＡＦＥ' }),
    entry('2024-02-29', 30, { note: 'Cafe!' }), entry(today, 70, { note: '' }), entry('2024-04-01', 600)
  ]
  const report = journal(entries, categories, 'CNY', reportPeriod(month, true, today), true)
  assert.equal(report.bins.length, 12)
  assert.equal(report.bins[1].expense, 250)
  assert.equal(report.frequent.amount, 250)
  assert.equal(report.income, 1500)
  assert.equal(report.net, 900)
  assert.equal(report.savings, .6)
  assert.equal(report.change, .2)
  assert.equal(report.quiet, 68)
  assert.equal(report.recorded, 3)
  assert.equal(report.forecast, null)
  assert.match(cardText(report, categories, false).change, /较上年同期 \+20%/)
})

test('待换算会保留支出日期并提示小计，不误报为零消费或推算结余', () => {
  const app = state([entry('2024-02-01', 10), entry(today, 100, { yuan: null }), entry('2024-03-01', 200, { direction: 'income' })])
  const report = spendingInsights({ ...app, currency: 'CNY' }, today)
  assert.equal(report.pending, 1)
  assert.equal(report.quiet, 9)
  assert.equal(report.change, null)
  assert.equal(report.savings, null)
  assert.equal(report.forecast, null)
  assert.match(cardText(report, categories, false).note, /1 笔待换算/)
  const empty = spendingInsights({ ...app, month: '2024-04' }, today)
  assert.equal(empty.count, 0)
  assert.equal(empty.elapsed, 0)
  assert.equal(empty.quiet, 0)
  assert.equal(empty.change, null)
})

test('邮戳按流水日去重，计算月内连续记录，转账也能查阅', () => {
  const entries = [entry('2024-03-01', 500), entry('2024-03-01', 30), entry('2024-03-02', 5, { direction: 'transfer' }),
    entry(today, 12), entry('2024-03-11', 42)]
  const stamps = footprints(entries, month, today)
  assert.equal(stamps.days.length, 31)
  assert.equal(stamps.days[0].count, 2)
  assert.equal(stamps.best, 2)
  assert.equal(stamps.recorded, 3)
  assert.equal(stamps.offset, 5)
  assert.match(stampCalendar(entries, month, today, theme), /jiangnan.svg#autumn-night-still/)
  assert.match(spendingWeek(entries, today, 'JPY'), /data-action="footprints" data-value="2024-03"/)
})

test('隐私模式下金额不会进入金额文本、工具提示、图片文案或无障碍标签', t => {
  const values = preferences(t)
  const app = state([entry(today, 19347), entry(today, 19347)])
  const data = spendingInsights(app, today)
  const card = hidden => JSON.stringify(cardText(data, categories, hidden))
  assert.match(card(false), /海风咖啡/)
  assert.doesNotMatch(card(true), /¥|海风咖啡|38,694/)
  setPrivacy(true)
  assert.equal(values.get(privacyKey), '1')
  assert.equal(displayMoney(19347, 'JPY'), '••••')
  const panel = journalPanel(app, today, theme)
  assert.doesNotMatch(panel, /海风咖啡/)
  for (const html of [panel, goalCard(goal, theme), spendingWeek(app.entries, today, 'JPY'),
    transaction(app.entries[0], categories, 'JPY')]) {
    assert.doesNotMatch(html, /¥|19,347|38,694|2,750/)
    assert.match(html, /••••/)
  }
  values.delete(privacyKey)
  assert.equal(syncPrivacy(), true)
  assert.equal(syncPrivacy(), false)
  assert.equal(displayMoney(19347, 'JPY'), '¥19,347')
})

test('储蓄目标独立于收支，校验金额并兼容旧设置和同步副本', () => {
  const valid = item => validFeature('goals', { ...goal, ...item }, new Map())
  for (const bad of [{ saved: -1 }, { saved: null }, { minor: 0 }, { name: '  ' }, { currency: 'USD' }, { saved: 1.5 }])
    assert.equal(valid(bad), null)
  assert.equal(valid({ saved: 0 }).saved, 0)
  assert.match(goalCard(valid({ saved: 10000 }), theme), /已达成/)
  assert.match(goalCard(valid({ name: '<海边>' }), theme), /&lt;海边&gt;/)
  const base = emptyReplica()
  const old = replicaLedger(base)
  delete old.features.goals
  assert.deepEqual(readFeatures(old.features, new Map()).goals, [])
  assert.ok(sameLedger(old, replicaLedger(base)))
  const ledger = { ...old, features: { ...old.features, goals: [goal] } }
  const replica = mergeLedgerChanges(base, ledger, [], { time: 500, id: 'device' })
  assert.deepEqual(replicaLedger(replica).features.goals, [goal])
  assert.equal(replicaLedger(replica).entries.length, 0)
})

test('天气、节日和猫咪在本机独立保存，损坏的设置可回退', t => {
  const values = preferences(t)
  const date = new Date(2026, 11, 25)
  assert.equal(festival(date), 'christmas')
  assert.equal(festival(new Date(2026, 11, 31)), 'year')
  assert.equal(festival(new Date(2026, 0, 1)), 'year')
  assert.equal(festival(new Date(2026, 1, 17)), 'lunar')
  assert.equal(festival(new Date(2026, 1, 24)), 'off')
  values.set(sceneryKey, 'broken')
  assert.deepEqual(scenery(date), { motion: 'system', weather: 'clear', holiday: 'auto', cat: 'visit', outfit: 'local', event: 'christmas' })
  chooseScenery('motion', 'on')
  chooseScenery('holiday', 'off')
  chooseScenery('weather', 'rain')
  chooseScenery('weather', 'invalid')
  chooseScenery('cat', 'stay')
  assert.deepEqual(scenery(date), { motion: 'on', weather: 'rain', holiday: 'off', cat: 'stay', outfit: 'local', event: 'off' })
  assert.match(sceneLayer(scenery(date), theme), /visitor stay/)
  assert.doesNotMatch(sceneLayer(scenery(date), { ...theme, country: 'usa' }), /visitor stay/)
})

test('新面板在繁中、日语和英文下显示对应的本地文案', t => {
  preferences(t)
  for (const [lang, heading, weather] of [['zh-TW', '消費洞察', '天氣'], ['ja', '支出の発見', '天気'], ['en', 'Spending insights', 'Weather']]) {
    saveLanguage(lang)
    assert.ok(journalPanel(state([entry(today, 100)]), today, theme).includes(heading))
    assert.ok(sceneryControls(theme, scenery()).includes(weather))
  }
})
