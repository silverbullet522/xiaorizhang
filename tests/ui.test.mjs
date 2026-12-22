import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { amountMarkup, budgetRoute, daySeal, landmark, spendingWeek, ticketStub, transaction } from '../dist/ui.mjs'
import { countries } from '../dist/seasons.mjs'
import { ticketNumber } from '../dist/album.mjs'

test('票根和当日印章随风景变化，自定义时段不显示月份编号', () => {
  const stamps = new Set()
  for (const [key, { place }] of Object.entries(countries)) {
    const number = ticketNumber(key, '2026-12')
    const stub = ticketStub(key, number)
    assert.ok(stub.includes(landmark(key)) && stub.includes(place))
    assert.ok(daySeal(key).includes(landmark(key)))
    assert.doesNotMatch(stub, /undefined/)
    stamps.add(landmark(key))
    assert.ok(stub.includes('№ ' + number))
    const custom = ticketStub(key, '')
    assert.doesNotMatch(custom, /№/)
    assert.match(custom, /data-action="album" data-value="tickets"/)
  }
  assert.equal(stamps.size, Object.keys(countries).length)
  for (const fraction of [0, 0.375, 1]) assert.ok(budgetRoute(fraction).includes('--used:' + fraction))
})

test('时间轴保留人民币分位和时间，转义备注且日元不补小数', () => {
  const entry = { id: '1', direction: 'expense', currency: 'CNY', minor: 123405, yuan: 123405, note: '<下午茶>', at: '2026-04-30T16:08:00' }
  const html = transaction(entry, [], 'CNY', true)
  assert.match(html, /1,234<span class="money-decimals">\.05<\/span>/)
  assert.match(html, /16:08/)
  assert.match(html, /&lt;下午茶&gt;/)
  assert.doesNotMatch(html, /<下午茶>/)
  const yen = transaction({ ...entry, currency: 'JPY', yen: entry.minor }, [], 'JPY')
  assert.match(yen, /123,405/)
  assert.doesNotMatch(yen, /money-decimals/)
})

test('离线清单包含所有应用模块、样式和风景资源', () => {
  const folder = new URL('../dist/', import.meta.url)
  const worker = readFileSync(new URL('sw.js', folder), 'utf8')
  for (const path of readdirSync(folder).filter(name => /\.(mjs|css|svg)$/.test(name))) {
    assert.ok(worker.includes("'" + path + "'"), path)
  }
})

test('金额排版只缩小正负号和货币符号，保留全部数字和小数位', () => {
  for (const [prefix, digits] of [['¥', '0'], ['−¥', '12,345'], ['+¥', '7.30'], ['−$', '1,000.05']]) {
    assert.equal(amountMarkup(prefix + digits), `<span class="money-prefix">${prefix}</span>${digits}`)
  }
  assert.equal(amountMarkup('—'), '—')
})

test('首页七日图跨年时仅汇总至今天为止的七天支出', () => {
  const entries = [
    { at: '2025-12-25T23:59:59', direction: 'expense', yen: 800 },
    { at: '2025-12-26T00:00:00', direction: 'expense', yen: 100 },
    { at: '2026-01-01T09:05:02', direction: 'income', yen: 600 },
    { at: '2026-01-01T10:10:00', direction: 'transfer', yen: 300 },
    { at: '2026-01-01T11:00:00', direction: 'expense', yen: 80 },
    { at: '2026-01-01T23:59:59', direction: 'expense', yen: 120 },
    { at: '2026-01-02T00:00:00', direction: 'expense', yen: 400 }
  ]
  const html = spendingWeek(entries, '2026-01-01', 'JPY')
  assert.deepEqual([...html.matchAll(/data-level="([^"]+)"/g)].map(match => Number(match[1])), [0.5, 0, 0, 0, 0, 0, 1])
  assert.match(html, /1月1日 支出 ¥200/)
})

test('七日图按当前币种汇总，标明待换算支出，空账本不显示虚构金额', () => {
  const html = spendingWeek([
    { at: '2026-04-01T12:00:00', direction: 'expense', yen: 150, yuan: 735 },
    { at: '2026-04-01T13:00:00', direction: 'expense', yen: 200, yuan: null }
  ], '2026-04-01', 'CNY')
  assert.match(html, /4月1日 支出 ¥7\.35/)
  assert.match(html, /1 笔待换算/)
  assert.equal(spendingWeek([], '2026-04-01', 'JPY').match(/data-level="0"/g).length, 7)
})

test('常见商户显示专属图标，保留卡面和备注转义', () => {
  const entry = { id: '2', direction: 'expense', currency: 'JPY', minor: 120, yen: 120, categoryId: 'c', at: '2026-06-01T10:30:00' }
  for (const note of ['ＦａｍｉｌｙＭａｒｔ', 'セブン-イレブン', '星巴克', '麦当劳', 'LAWSON']) {
    const row = transaction({ ...entry, note: note + '<img>' }, [], 'JPY')
    assert.match(row, /merchant-art/)
    assert.doesNotMatch(row, /<img>/)
    assert.doesNotMatch(transaction({ ...entry, note }, [{id:'c',icon:'credit-card'}], 'JPY'), /merchant-art/)
  }
})
