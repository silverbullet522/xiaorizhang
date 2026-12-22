import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { bookEntries } from '../dist/core.mjs'
import { countries } from '../dist/seasons.mjs'
import { journal, reportPeriod } from '../dist/journal.mjs'
import { drawPostcard, magazineText, postcardFile } from '../dist/postcard.mjs'
import { bindMagazine, clearMagazine } from '../dist/album.mjs'
import { storiesMessages } from '../dist/stories-i18n.mjs'
import { saveLanguage, t as translate } from '../dist/i18n.mjs'

const categories = [
  { id: 'tea', parentId: 'food', name: '茶' },
  { id: 'dinner', parentId: 'food', name: '晚餐' },
  { id: 'food', parentId: null, name: '餐饮' },
  { id: 'site', parentId: null, name: '旅行' }
]
const row = (day, yen, fields) => ({
  at: day + 'T08:00:00', categoryId: 'tea', note: '', direction: 'expense', yen, yuan: yen * 5, ...fields
})
const data = [
  row('2026-03-02', 100), row('2026-03-03', 1200, { categoryId: 'dinner' }),
  row('2026-03-04', 700, { categoryId: 'site' }), row('2026-03-05', 24000, { direction: 'income' }),
  row('2026-03-06', 65000, { independent: true }), row('2026-03-07', 8900, { direction: 'transfer' }),
  row('2026-04-09', 99999)
]
function review(entries, annual = false, today = '2026-03-31', independent = false) {
  const result = journal(bookEntries(entries, independent), categories, 'JPY', reportPeriod('2026-03', annual, today), annual)
  return { ...result, independent }
}

test('月刊按父分类排行，金额、占比、均价、关键词仅来自当前账本和已发生的支出', () => {
  const report = review(data)
  const copy = magazineText(report, categories)
  assert.equal(report.expenseCount, 3)
  assert.equal(report.bins[1].count, 1)
  assert.deepEqual(copy.ranks, [
    { name: '餐饮', count: '2 笔', amount: '¥1,300', share: .65 },
    { name: '旅行', count: '1 笔', amount: '¥700', share: .35 }
  ])
  assert.equal(copy.average, '¥667')
  assert.equal(copy.profile[0], '餐饮')
  assert.match(copy.profile[1], /65%/)
  const separate = magazineText(review(data, false, '2026-03-31', true), categories)
  assert.equal(separate.ranks.length, 1)
  assert.equal(separate.average, '¥65,000')
  assert.equal(separate.profile[0], '记下一笔')
})

test('年刊依据真实记录描写消费节奏，按日历统计周末，排除未来月份和转账', () => {
  const records = Array.from({ length: 12 }, (_, i) => row('2026-' + String(i + 1).padStart(2, '0') + '-01', i + 1))
  const year = magazineText(review(records, true, '2026-12-31'), categories)
  assert.equal(year.profile[0], '四季有迹')
  assert.deepEqual(year.facts[0], ['支出最高月', '十二月', '¥12'])
  const partial = review([row('2026-01-03', 80), row('2026-02-01', 200), row('2026-03-07', 120),
    row('2026-03-10', 90), row('2026-03-14', 80, { direction: 'transfer' }), row('2026-04-02', 90000)], true)
  const story = magazineText(partial, categories)
  assert.equal(partial.weekends, 3)
  assert.deepEqual(story.facts[0], ['支出最高月', '三月', '¥210'])
  assert.equal(story.profile[0], '周末足迹')
  assert.match(story.profile[1], /75%/)
})

test('只有收入、无收支或换算不全时不推断消费画像，不展示不完整的排行与均价', () => {
  const empty = magazineText(review([]), categories)
  assert.equal(empty.profile[0], '此期间暂无收支')
  const income = magazineText(review([data[3]]), categories)
  assert.equal(income.profile[0], '收入到账')
  assert.equal(income.ranks.length, 0)
  assert.equal(income.average, '—')
  const waiting = magazineText(review([row('2026-03-01', null), data[1]]), categories)
  assert.match(waiting.profile[1], /1 笔待换算/)
  assert.equal(waiting.average, '—')
  assert.deepEqual(waiting.ranks, [])
  for (const [key, translations] of Object.entries(storiesMessages)) {
    assert.equal(translations.length, 3)
    const slots = value => (value.match(/\{\d+\}/g) ?? []).sort()
    for (const text of translations) assert.deepEqual(slots(text), slots(key))
  }
})

test('四种界面语言均可读取月刊、年刊、洞察与备注分组的文案', t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem() {} } })
  t.after(() => {
    saveLanguage('zh-CN')
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  for (const [index, language] of ['zh-TW', 'ja', 'en', 'zh-CN'].entries()) {
    saveLanguage(language)
    for (const [key, translations] of Object.entries(storiesMessages)) {
      assert.equal(translate(key), translations[index] ?? key)
    }
  }
})

function mockCanvas() {
  const text = []
  const images = []
  const ctx = {
    fillText: value => text.push(value), drawImage: (...args) => images.push(args),
    measureText: value => ({ width: value.length * 12 }), scale() {}, save() {}, restore() {}, translate() {},
    beginPath() {}, clip() {}, rect() {}, fillRect() {}, roundRect() {}, fill() {}, moveTo() {}, lineTo() {}, setLineDash() {}, stroke() {}
  }
  return {
    text, images, setAttribute(name, value) { this[name] = value }, getContext: () => ctx,
    toBlob(callback, type) { callback(new Blob(['png'], { type })) }
  }
}

test('各地双页全景使用连续画幅，保存为一张 PNG，隐私模式下像素文案和每页替代文本均无金额和备注', async t => {
  const svg = []
  const patches = {
    document: { documentElement: {} }, getComputedStyle: () => ({ getPropertyValue: () => '#789abc' }),
    fetch: path => ({ ok: true, text: () => readFile(new URL('../dist/' + path, import.meta.url), 'utf8') }),
    Image: class {
      async decode() { svg.push(await resolveObjectURL(this.src).text()) }
    }
  }
  for (const [name, value] of Object.entries(patches)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old)
      else delete globalThis[name]
    })
  }
  const report = review([1, 2, 3].map(i => row('2026-03-0' + i, 13579, { note: '私密备注' })), true)
  for (const [country, { place }] of Object.entries(countries)) {
    svg.length = 0
    const canvas = mockCanvas()
    const hidden = country !== 'china'
    const labels = await drawPostcard(canvas, report, categories, { country, season: 'spring', night: hidden }, hidden)
    assert.equal(labels.length, 3)
    assert.ok(labels.every(label => label.includes(place)))
    assert.match(labels[1], /消费排行/)
    assert.match(labels[2], /年度消费画像/)
    assert.equal(canvas.width, 1000)
    assert.equal(canvas.height, 3990)
    assert.equal(svg.length, 3)
    const spread = svg.find(raw => raw.includes('width="2000"'))
    assert.match(spread, /viewBox="0 \d+ 420 84"/)
    assert.doesNotMatch(spread, /:target/)
    if (country === 'hokkaido') {
      // Both the overhead pickup and the streetcar should survive the crop.
      const top = Number(spread.match(/viewBox="0 (\d+) 420 84"/)[1])
      assert.ok(top <= 150 && top + 84 >= 212)
    }
    assert.deepEqual(canvas.images.filter(args => args.length === 9).map(args => args.slice(1, 5)),
      [[0, 0, 1000, 400], [1000, 0, 1000, 400]])
    if (hidden) {
      for (const value of [canvas['aria-label'], ...canvas.text, ...labels]) assert.doesNotMatch(value, /¥|私密备注|13,579|40,737/)
    } else {
      assert.match(canvas['aria-label'], /私密备注/)
      assert.ok(canvas.text.includes('¥40,737'))
    }
    const file = await postcardFile(canvas, '2026')
    assert.equal(file.type, 'image/png')
    assert.equal(file.name, 'Hiba-2026.png')
  }
})

test('隐私重绘前同步释放每张预览、移除旧文案并保留页码，内存不足时可直接阅读长图', () => {
  const previews = [mockCanvas(), mockCanvas(), mockCanvas()]
  const container = {
    dataset: {}, querySelector: () => ({ dataset: { page: '2' } }), querySelectorAll: () => previews,
    replaceChildren() { this.innerHTML = '' }, setAttribute(name, value) { this[name] = value }
  }
  const canvas = { width: 1000, height: 3990, hidden: true }
  previews[1].getContext = () => null
  bindMagazine(container, canvas, ['A', '<private>', 'C'])
  assert.equal(container.dataset.page, '2')
  assert.equal(container.hidden, true)
  assert.equal(canvas.hidden, false)
  assert.equal(previews[0].images[0][4], 1330)
  clearMagazine(container)
  assert.equal(container.innerHTML, '')
  assert.ok(previews.every(p => p.width === 0))
})

test('重绘后返回同一页，保留复选框焦点，预览从长图逐页裁切而不覆盖原画', () => {
  const previews = [mockCanvas(), mockCanvas(), mockCanvas()]
  const buttons = [{ dataset: { step: '-1' } }, { dataset: { step: '1' } }]
  const status = {}
  const pager = { querySelectorAll: () => buttons, querySelector: () => status }
  const track = {
    clientWidth: 300, ownerDocument: { activeElement: {} },
    children: previews.map((_, i) => ({ dataset: { page: String(i) }, offsetLeft: i * 300, contains: () => false })),
    parentElement: { addEventListener() {} },
    addEventListener(name, cb) { this[name] = cb },
    scrollTo({ left }) { this.scrollLeft = left; this.scroll() },
    focus() { assert.fail('隐私开关的焦点不应被翻页预览抢走') }
  }
  const container = {
    dataset: { page: '1' },
    querySelector: selector => selector === '.album-photos' ? track : pager,
    querySelectorAll: () => previews, removeAttribute() {}
  }
  const canvas = { width: 1000, height: 3990, hidden: true }
  bindMagazine(container, canvas, ['<标题>', 'B', 'C'])
  assert.match(container.innerHTML, /aria-label="&lt;标题&gt;"/)
  assert.equal(status.textContent, '2 / 3')
  assert.deepEqual(previews.map(p => p.images[0][2]), [0, 1330, 2660])
  buttons[1].onclick()
  assert.equal(status.textContent, '3 / 3')
  assert.equal(canvas.height, 3990)
  assert.equal(canvas.hidden, true)
})
