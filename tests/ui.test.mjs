import test from 'node:test'
import assert from 'node:assert/strict'
import { amountMarkup, spendingWeek } from '../dist/ui.mjs'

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
