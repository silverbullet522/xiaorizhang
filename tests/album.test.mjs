import test from 'node:test'
import assert from 'node:assert/strict'
import { albumMarkup, albumMonths, bindAlbum, ticketNumber } from '../dist/album.mjs'
import { postage } from '../dist/postcard.mjs'
import { countries } from '../dist/seasons.mjs'

const today = '2024-04-12'
const month = '2024-04'
const theme = { country: 'china', season: 'spring', night: true }
const entry = (date, yen, direction = 'expense') => ({
  at: date + 'T12:30:00', categoryId: 'meals', yen, yuan: yen * 5, direction, note: '私密备注'
})
const state = {
  entries: [
    entry('2024-04-13', 9999), entry('2024-02-29', 200), entry('2024-04-12', 3510, 'income'),
    entry('2024-03-28', 9000, 'transfer'), entry('2024-02-29', 350), entry('2023-12-25', 2700)
  ],
  categories: [{ id: 'meals', name: '<用餐>', parentId: null }], currency: 'JPY'
}

test('相册按年筛选，闰日多笔只算一天，结束后才有纪念车票', () => {
  const groups = albumMonths(state.entries, '2024', today)
  assert.deepEqual(groups.map(g => [g.month, g.season, g.entries.length, g.days.size, g.complete]), [
    ['2024-02', 'winter', 2, 1, true],
    ['2024-03', 'spring', 1, 1, true],
    ['2024-04', 'spring', 1, 1, false]
  ])
  assert.equal(albumMonths(state.entries, '2023', '2023-12-31')[0].complete, false)
  assert.equal(albumMonths(state.entries, '2023', '2024-01-01')[0].complete, true)
})

test('收藏册按新到旧排列，只有转账的月份不链接空账单', () => {
  const html = albumMarkup(state, theme, today, month, 'tickets')
  assert.deepEqual(html.match(/№ CN·\d{6}/g), ['№ CN·202403', '№ CN·202402'])
  assert.equal(html.match(/data-action="album-review"/g).length, 1)
  assert.match(html, /data-action="album-review" data-value="month" data-month="2024-02"/)
  assert.match(html, /记账 1 天 · 流水 2 笔/)
  assert.doesNotMatch(html, /¥|私密备注/)
  assert.equal(ticketNumber('usa', '2025-02'), 'US·202502')
})

test('年度封面与每个收支月份可分别导出，隐藏金额时无明文及原始备注', () => {
  const html = albumMarkup(state, theme, today, month)
  assert.equal(html.match(/class="album-page"/g).length, 3)
  assert.match(html, /data-action="album-review" data-value="year"/)
  assert.match(html, /jiangnan.svg#winter-night-still/)
  assert.match(html, /jiangnan.svg#spring-night-still/)
  assert.match(html, /¥2,960/)
  assert.match(html, /&lt;用餐&gt;/)
  assert.doesNotMatch(html, /<用餐>|私密备注|9,999|9,000|2,700/)
  const hidden = albumMarkup(state, theme, today, month, 'year', true)
  assert.doesNotMatch(hidden, /¥|私密备注|3,510|2,960|data-hidden="0"/)
  assert.match(hidden, /••••/)
  const yuan = albumMarkup({ ...state, currency: 'CNY' }, theme, today, month)
  assert.match(yuan, /¥148\.00/)
})

test('空相册可跳到最近有记录的年份，待换算提示保留', () => {
  const html = albumMarkup(state, theme, today, '2022-12', 'tickets')
  assert.match(html, /前往 2024 年/)
  assert.doesNotMatch(html, /№|¥/)
  const waiting = { ...state, entries: [{ ...entry(today, 400), yuan: null }], currency: 'CNY' }
  const book = albumMarkup(waiting, theme, today, month)
  assert.match(book, /1 笔待换算/)
  assert.doesNotMatch(book, /100%/)
})

test('札幌纪念车票使用独立票号，年度相册逐月使用北海道的静态风景', () => {
  const sapporo = { ...theme, country: 'hokkaido' }
  const tickets = albumMarkup(state, sapporo, today, month, 'tickets')
  assert.deepEqual(tickets.match(/№ SP·\d{6}/g), ['№ SP·202403', '№ SP·202402'])
  assert.match(tickets, /SP · 02/)
  assert.match(tickets, /札幌/)
  const pages = albumMarkup(state, sapporo, today, month)
  assert.match(pages, /sapporo\.svg#winter-night-still/)
  assert.match(pages, /sapporo\.svg#spring-night-still/)
  assert.doesNotMatch(tickets + pages, /富士山|railway\.svg|undefined/)
})

test('各地邮票自带地标和日期，无外部资源', () => {
  for (const country of Object.keys(countries)) {
    const stamp = postage({ ...theme, country }, month)
    assert.match(stamp, /2024\.04/)
    assert.ok(stamp.includes(countries[country].place))
    assert.doesNotMatch(stamp, /href=|<script|<image|undefined/)
    assert.notEqual(stamp, postage({ ...theme, country }, '2024-05'))
  }
})

test('相册方向键和翻页按钮与触屏滚动使用同一页码，并同步停用页边按钮', () => {
  const listeners = {}
  const buttons = [{ dataset: { step: '-1' }, disabled: true }, { dataset: { step: '1' }, disabled: false }]
  const status = {}
  const pager = { querySelectorAll: () => buttons, querySelector: () => status }
  const listener = (name, callback) => { listeners[name] = callback }
  const track = {
    clientWidth: 320, ownerDocument: { activeElement: null },
    parentElement: { addEventListener: listener },
    children: ['2024', '2024-02', '2024-04'].map((page, i) => ({ dataset: { page }, offsetLeft: i * 320, inert: i !== 0, contains: () => false })),
    focus() { track.ownerDocument.activeElement = track },
    addEventListener: listener, scrollTo({ left }) { track.scrollLeft = left; listeners.scroll() }
  }
  bindAlbum({ querySelector: target => target === '.album-photos' ? track : pager }, '2024-02')
  assert.equal(status.textContent, '2 / 3')
  assert.equal(track.ownerDocument.activeElement, track)
  assert.deepEqual(track.children.map(p => p.inert), [true, false, true])
  assert.equal(track.children[0].ariaHidden, 'true')
  assert.equal(track.children[1].ariaHidden, null)
  buttons[0].onclick()
  assert.equal(status.textContent, '1 / 3')
  buttons[1].onclick()
  assert.equal(status.textContent, '2 / 3')
  listeners.keydown({ key: 'End', preventDefault() {} })
  assert.equal(buttons[1].disabled, true)
  assert.equal(status.textContent, '3 / 3')
  track.scrollTo({ left: 0 })
  assert.equal(buttons[0].disabled, true)
  assert.equal(buttons[1].disabled, false)
})
