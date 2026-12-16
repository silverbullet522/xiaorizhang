import test from 'node:test'
import assert from 'node:assert/strict'
import { breakdown, trend } from '../dist/charts.mjs'
import { summarize } from '../dist/core.mjs'
import { setPrivacy } from '../dist/privacy.mjs'

const categories = [
  { id: 'cat', name: 'A & B', parentId: null },
  { id: 'sub', name: '茶室', parentId: 'cat' }
]
const entry = (day, yen, options = {}) => ({
  at: day + 'T12:00:00', direction: 'expense', categoryId: 'cat', yen, yuan: yen * 5, ...options
})
const period = { start: '2024-01-30', end: '2024-03-01' }
const entries = [
  entry('2024-01-30', 4000),
  entry('2024-02-29', 12340, { categoryId: 'sub' }),
  entry('2024-02-29', 323, { direction: 'transfer' }),
  entry('2024-02-29', 33, { categoryId: null }),
  entry('2024-03-01', 125000, { direction: 'income', categoryId: null })
]

test('面积图按 31 天翻页，闰日可进入明细，最后一页仅一天时保留相同纵轴', () => {
  const totals = summarize(entries, 'JPY')
  const first = trend(totals, period, 'JPY')
  const last = trend(totals, period, 'JPY', 3)
  const countDays = html => [...html.matchAll(/class="flow-slot"/g)].length
  assert.equal(countDays(first), 31)
  assert.equal(countDays(last), 1)
  assert.match(first, /data-value="-1" disabled/)
  assert.match(last, /data-value="2" disabled/)
  assert.match(first, /data-expense="¥12,373" data-start="2024-02-29" data-end="2024-02-29"\s*data-action="drill-day"/)
  assert.match(first, /data-start="2024-02-28" data-end="2024-02-28"\s*aria-disabled="true"/)
  assert.match(last, /data-income="¥125,000"/)
  assert.match(first, /id="wash-expense"/)
  assert.match(last, /id="wash-income"/)
  assert.equal(first.match(/class="flow-scale".*?<\/div>/)[0], last.match(/class="flow-scale".*?<\/div>/)[0])
  assert.doesNotMatch(first + last, /NaN|Infinity/)
})

test('环图按一级分类汇总，子分类按总支出计算占比，未分类和收入各自可下钻', () => {
  const html = breakdown(entries, categories, 'expense', 'CNY')
  const arcs = html.match(/class="share-arcs".*?<\/g>/)[0]
  assert.equal([...arcs.matchAll(/data-action="drill-category"/g)].length, 2)
  assert.match(arcs, /data-value="cat"/)
  assert.match(arcs, /data-value=""/)
  assert.doesNotMatch(arcs, /data-value="sub"/)
  assert.match(html, /¥818\.65/)
  assert.match(html, /A &amp; B/)
  assert.match(html, /data-value="sub"[^]*?¥617\.00[^]*?75\.4%/)
  const income = breakdown(entries, categories, 'income', 'JPY')
  assert.match(income, /<circle data-action="drill-category" data-value=""/)
  assert.match(income, /¥125,000/)
  assert.doesNotMatch(income, /茶室/)
})

test('没有已换算的收支时不生成虚假曲线或可点击分类', () => {
  const pending = [entry('2024-02-29', 200, { yuan: null })]
  const graph = trend(summarize(pending, 'CNY'), period, 'CNY')
  const donut = breakdown(pending, categories, 'expense', 'CNY')
  assert.match(graph, /此期间暂无收支/)
  assert.match(donut, /此期间暂无支出分类数据/)
  assert.doesNotMatch(graph + donut, /NaN|Infinity|wash-expense|drill-category|drill-day/)
})

test('隐藏金额覆盖交互标签、刻度、图例以及点按时读取的数据', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem() {}, removeItem() {} } })
  t.after(() => {
    setPrivacy(false)
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  setPrivacy(true)
  const graph = trend(summarize(entries, 'JPY'), period, 'JPY')
  const donut = breakdown(entries, categories, 'expense', 'JPY')
  assert.doesNotMatch(graph + donut, /¥|12,373|16,373|15万/)
  assert.match(graph, /data-expense="••••"/)
  assert.match(graph, /aria-label="[^"]*收入 ••••，支出 ••••"/)
  assert.match(donut, />••••</)
})
