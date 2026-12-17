import test from 'node:test'
import assert from 'node:assert/strict'
import {
  amountExpressionMinor, amountMinor, csvRows, dateTime, defaults, duplicatePreviews, importRows, monthBounds, planBackupRestore,
  presetRenames, summarize, tokyoNow, withQuotes, within
} from '../dist/core.mjs'
import { iconNames } from '../dist/icons.mjs'

test('整月和单日范围均按东京流水日期包含起止两天', () => {
  const month = monthBounds('2024-02')
  assert.deepEqual(month, { start: '2024-02-01', end: '2024-02-29' })
  assert.equal(within({ at: '2024-02-01T00:00:00' }, month), true)
  assert.equal(within({ at: '2024-02-29T23:59:59' }, month), true)
  assert.equal(within({ at: '2024-03-01T00:00:00' }, month), false)
  const day = { start: '2024-02-29', end: '2024-02-29' }
  assert.equal(within({ at: '2024-02-29T23:59:59' }, day), true)
  assert.equal(within({ at: '2024-02-28T23:59:59' }, day), false)
})

test('恢复备份只替换实际出现的日期，保留间隔日和其他月份', () => {
  const current = [
    { id: 'current-july', at: '2026-07-01T23:59:59' },
    { id: 'current-gap', at: '2026-07-02T12:00:00' },
    { id: 'current-august', at: '2026-08-01T00:00:00' }
  ]
  const backup = [
    { id: 'backed-up-first', at: '2026-07-01T00:00:00' },
    { id: 'backed-up-third', at: '2026-07-03T08:30:00' }
  ]
  assert.deepEqual(planBackupRestore(current, backup), {
    dates: ['2026-07-01', '2026-07-03'], skippedDates: 0, entries: backup, replaceIds: ['current-july'],
    changes: [
      { date: '2026-07-01', action: 'replace', previous: 1, incoming: 1 },
      { date: '2026-07-03', action: 'add', previous: 0, incoming: 1 }
    ]
  })
  assert.deepEqual(planBackupRestore(current, []).replaceIds, [])
})

test('恢复备份遇到跨日期标识冲突时保留冲突日期的记录', () => {
  const current = [
    { id: 'kept-elsewhere', at: '2026-08-01T08:00:00' },
    { id: 'held-on-first', sourceKey: 'statement:123', at: '2026-07-01T09:00:00' },
    { id: 'replace-third', at: '2026-07-03T09:00:00' }
  ]
  const backup = [
    { id: 'kept-elsewhere', at: '2026-07-01T08:00:00' },
    { id: 'backed-up-second', sourceKey: 'statement:123', at: '2026-07-02T09:00:00' },
    { id: 'backed-up-third', at: '2026-07-03T08:00:00' }
  ]
  assert.deepEqual(planBackupRestore(current, backup), {
    dates: ['2026-07-03'], skippedDates: 2, entries: [backup[2]], replaceIds: ['replace-third'],
    changes: [
      { date: '2026-07-01', action: 'skip', previous: 1, incoming: 1 },
      { date: '2026-07-02', action: 'skip', previous: 0, incoming: 1 },
      { date: '2026-07-03', action: 'replace', previous: 1, incoming: 1 }
    ]
  })
})

test('预设分类保留旧编号，子分类与上级同为一种收支', () => {
  const byId = new Map(defaults.map(item => [item.id, item]))
  assert.equal(byId.size, defaults.length)
  const original = {
    'food-0': '正餐', 'food-1': '咖啡饮品', 'food-2': '食材零食', 'travel-0': '公共交通', 'travel-1': '打车', 'travel-2': '机票',
    'shopping-0': '服饰', 'shopping-1': '日用品', 'shopping-2': '数码', 'home-0': '房租', 'home-1': '水电网费',
    'fun-1': '旅行', 'health-0': '医疗', 'health-1': '运动',
    'salary-0': '基本工资', 'salary-1': '奖金', 'extra-0': '副业', 'extra-1': '礼金'
  }
  for (const [id, name] of Object.entries(original)) assert.equal(byId.get(id)?.name, name)
  for (const item of defaults.filter(item => item.parentId)) assert.equal(byId.get(item.parentId).direction, item.direction)
  // 休闲 became 娱乐 and its old 娱乐 child became 休闲; the ids stay put.
  assert.equal(byId.get('fun').name, '娱乐')
  assert.equal(byId.get('fun-0').name, '休闲')
  for (const { id, to } of presetRenames) assert.equal(byId.get(id).name, to)
  for (const item of defaults) assert.ok(iconNames.has(item.icon), item.icon)
})

test('东京时间和 Excel 日期不依赖设备时区', () => {
  assert.equal(tokyoNow(new Date('2026-11-18T16:12:34Z')), '2026-11-19T01:12:34')
  assert.equal(dateTime('2026/2/28 23:19:27'), '2026-02-28T23:19:27')
  assert.equal(dateTime('2026/2/29'), null)
  assert.equal(dateTime(1.5, false), '1900-01-01T12:00:00')
  assert.equal(dateTime(60, false), null)
  assert.equal(dateTime(0.5, true), '1904-01-01T12:00:00')
})

test('金额使用币种最小单位并保留已保存的换算', () => {
  assert.equal(amountMinor('1,020.50', 'CNY'), 102050)
  assert.equal(amountMinor('1,2', 'CNY'), null)
  assert.equal(amountMinor('10.01', 'JPY'), null)
  const entry = { currency: 'CNY', minor: 1013, yen: null, yuan: null }
  const first = withQuotes(entry, { CNY: { rate: 0.05, date: '2026-11-19' } })
  assert.equal(first.yen, 203)
  assert.equal(first.yuan, 1013)
  assert.deepEqual(withQuotes(first, { CNY: { rate: 0.06, date: '2026-11-19' } }), first)
})

test('记账金额支持连续加减，并按币种最小单位精确计算', () => {
  assert.equal(amountExpressionMinor('1,200 + ３５０ − 100', 'JPY'), 1450)
  assert.equal(amountExpressionMinor('0.10+0.20', 'CNY'), 30)
  assert.equal(amountExpressionMinor('25.-0.45+2.05', 'USD'), 2660)
  assert.equal(amountExpressionMinor('100-100', 'JPY'), 0)
  assert.equal(amountExpressionMinor('100-200', 'JPY'), -100)
  assert.equal(amountExpressionMinor('¥1,020.50', 'CNY'), amountMinor('¥1,020.50', 'CNY'))
  assert.equal(amountExpressionMinor('1.01+2', 'JPY'), null)
  assert.equal(amountExpressionMinor('0.001+2', 'CNY'), null)
  assert.equal(amountExpressionMinor('500+', 'JPY'), null)
  assert.equal(amountExpressionMinor('500+-100', 'JPY'), null)
  assert.equal(amountExpressionMinor('5*2', 'JPY'), null)
  assert.equal(amountExpressionMinor('1000000000000+1', 'JPY'), null)
})

test('日文账单保留海外原币并只将实扣额计入日元统计', () => {
  const csv = '取引日,出金金額（円）,入金金額（円）,海外出金金額,通貨,取引内容,取引先,取引番号\r\n' +
    '2026/11/19 21:23:00,"6,000",-,38,USD,支払い,"商店,東京",12345678901234567890\r\n' +
    '2026/11/19 21:24:00,-,500,-,-,チャージ,-,A13'
  const [headers, ...data] = csvRows(csv)
  const table = { headers, rows: data.map((cells, index) => ({ cells, number: index + 2 })) }
  const rows = importRows(table, {})
  const entries = rows.map(row => row.entry)
  assert.equal(entries[0].currency, 'USD')
  assert.equal(entries[0].minor, 3800)
  assert.equal(entries[0].note, '商店,東京')
  assert.equal(entries[1].note, 'チャージ')
  assert.match(entries[0].sourceKey, /^statement-event:\["12345678901234567890"/)
  const { expense, income, net, pending } = summarize(entries, 'JPY')
  assert.deepEqual([expense, income, net, pending], [6000, 500, -5500, 0])
  assert.equal(summarize(entries, 'CNY').pending, 2)
  assert.equal(duplicatePreviews(rows, entries).filter(row => row.duplicate).length, 2)
})

test('PayPay 导入跳过积分发放与撤销，保留同编号付款和积分支付', () => {
  const [headers, ...data] = csvRows([
    '取引日,出金金額（円）,入金金額（円）,取引内容,取引先,取引方法,取引番号',
    '2026/10/21 16:48:08,-,18,ポイント、残高の獲得,商店,PayPayポイント,A1',
    '2026/10/20 16:48:08,18,-,ポイント、残高の取消,商店,PayPayポイント,A1',
    '2026/10/18 02:25:50,1280,-,支払い,商店,PayPayカード,A1',
    '2026/10/17 02:25:50,300,-,支払い,商店,PayPayポイント,A2',
    '2026/10/16 02:25:50,-,200,ポイント、残高の獲得,商店,PayPay残高,A3',
    '2026/10/15 02:25:50,-,100,返金,商店,PayPay残高,A4'
  ].join('\n'))
  const table = { headers, rows: data.map((cells, index) => ({ cells, number: index + 2 })) }
  const rows = importRows(table, {})
  assert.deepEqual(rows.filter(row => row.ignored), [{ number: 2, ignored: true }, { number: 3, ignored: true }])
  const ready = duplicatePreviews(rows, []).filter(row => row.entry && !row.duplicate)
  assert.deepEqual(ready.map(row => [row.number, row.entry.direction, row.entry.minor]), [
    [4, 'expense', 1280], [5, 'expense', 300], [6, 'income', 200], [7, 'income', 100]
  ])
  assert.match(ready[0].entry.sourceKey, /^statement-event:\["A1"/)
  assert.equal(duplicatePreviews(rows, ready.map(row => row.entry)).filter(row => row.duplicate).length, 4)
})

test('通用表格尊重收支列，报告异常行，并排除转账金额', () => {
  const [headers, ...data] = csvRows('日期,金额,收支,备注\n2026-11-19,10,转账,"多行\n""备注"""\n无效,8,支出,错误')
  const table = { headers, fileKey: 'sheet', rows: data.map((cells, index) => ({ cells, number: index + 2 })) }
  const [valid, invalid] = importRows(table, { date: 0, amount: 1, direction: 2, note: 3, fixedCurrency: 'JPY' })
  assert.equal(valid.entry.direction, 'transfer')
  assert.equal(valid.entry.note, '多行\n"备注"')
  assert.equal(valid.entry.sourceKey, 'file:sheet:2')
  assert.equal(invalid.error, '日期格式无效')
  assert.equal(summarize([valid.entry], 'JPY').net, 0)
})

test('四种语言导出的 CSV 均可自动识别日常收支和独立收支', async () => {
  const { guessColumns } = await import('../dist/tables.mjs')
  const { ledgerCsv } = await import('../dist/features.mjs')
  const { messages } = await import('../dist/translations.mjs')
  const columns = ['日期', '收支类型', '币种', '原币金额', '分类', '备注', '折算日元', '折算人民币', '账本']
  const entries = [
    { at: '2026-11-03T08:45:00', direction: 'expense', currency: 'CNY', minor: 3260, note: '早餐' },
    { at: '2026-11-20T12:30:00', direction: 'income', currency: 'JPY', minor: 220000, note: '工资', independent: true }
  ]
  for (const language of [null, 0, 1, 2]) {
    const label = key => language === null ? key : messages[key][language]
    const csv = ledgerCsv(entries, columns.map(label), () => '', direction => label(direction === 'expense' ? '支出' : '收入'),
      entry => label(entry.independent ? '独立收支' : '日常收支'))
    const [headers, ...data] = csvRows(csv.slice(1))
    const rows = data.map((cells, i) => ({ cells, number: i + 2 }))
    const options = guessColumns(headers)
    assert.equal(options.category, 4)
    const imported = importRows({ headers, rows }, options)
    assert.equal(imported.length, entries.length)
    for (const [i, { entry }] of imported.entries()) {
      for (const key of ['at', 'direction', 'currency', 'minor', 'note', 'independent']) assert.equal(entry[key], entries[i][key])
    }
  }
})

test('第三方表格的账本列默认忽略，手动映射时仅接受已知归属，空值按日常处理', async () => {
  const { guessColumns } = await import('../dist/tables.mjs')
  const headers = ['账本', '日期', '金额']
  const rows = ['个人银行卡', '独立收支', ''].map((book, i) => ({ cells: [book, '2026-11-03', '-100'], number: i + 2 }))
  const options = guessColumns(headers)
  assert.equal(options.book, -1)
  const defaults = importRows({ headers, rows }, options)
  assert.ok(defaults.every(({ entry }) => entry && !entry.independent))
  const [unknown, separate, empty] = importRows({ headers, rows }, { ...options, book: 0 })
  assert.equal(unknown.error, '账本应为日常收支或独立收支')
  assert.equal(separate.entry.independent, true)
  assert.equal(empty.entry.independent, undefined)
})

test('信用卡还款为一级支出，九种卡片各自可选，其他支出的编号不变', () => {
  const parent = defaults.find(item => item.name === '信用卡还款')
  assert.equal(parent.id, 'misc-4')
  assert.equal(parent.parentId, null)
  assert.equal(parent.direction, 'expense')
  assert.deepEqual(defaults.filter(item => item.parentId === 'misc').map(item => item.id),
    ['misc-0', 'misc-1', 'misc-2', 'misc-3'])
  assert.deepEqual(defaults.filter(item => item.parentId === parent.id).map(item => item.name),
    ['PayPay卡', '乐天卡', '煤炉卡', '三井住友卡', 'JCB卡', 'EPOS卡', '永旺卡', 'd卡', 'au PAY卡'])
})

test('独立收支 CSV 回导同时兼容旧版还款路径和新版卡种', () => {
  const rows = ['住房 / 房租', '其他支出 / 信用卡还款', '其他支出 / 信用卡還款', 'その他の支出 / カード返済',
    'Other expenses / Card payment', '信用卡还款', '信用卡还款 / PayPay卡', '乐天卡', '信用卡还款 / 煤炉卡'].map((name, i) =>
    ({ cells: ['2026-11-03', '-1000', name, '独立收支'], number: i + 2 }))
  const result = importRows({ headers: [], rows }, {
    categories: defaults, date: 0, amount: 1, category: 2, book: 3, fixedCurrency: 'JPY'
  })
  assert.deepEqual(result.map(row => row.entry.categoryId),
    ['home-0', 'misc-4', 'misc-4', 'misc-4', 'misc-4', 'misc-4', 'misc-4-0', 'misc-4-1', 'misc-4-2'])
  assert.ok(result.every(row => row.entry.independent))
})
