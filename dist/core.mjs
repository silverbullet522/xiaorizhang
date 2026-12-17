export const currencies = { JPY: 'JPY 日元', CNY: 'CNY 人民币', USD: 'USD 美元' }
export const directions = { expense: '支出', income: '收入', transfer: '转账' }
const tokyoClock = new Intl.DateTimeFormat('sv-SE-u-nu-latn', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
})

export function tokyoNow(now = new Date()) {
  const parts = Object.fromEntries(tokyoClock.formatToParts(now).map(part => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`
}

// Keep the id of the former fifth child of misc for entries, budgets and bills.
// Never reuse this slot if adding future children to misc.
export const cardCategoryId = 'misc-4'
const cardNames = ['PayPay卡', '乐天卡', '煤炉卡', '三井住友卡', 'JCB卡', 'EPOS卡', '永旺卡', 'd卡', 'au PAY卡']

// Child ids come from their position, so new children are only ever appended to keep saved entries pointing at the same category.
// Each child is "name:icon"; icons are Lucide names from icons.mjs.
const seeds = [
  ['food', '餐饮', 'expense', 'utensils', '正餐:soup 咖啡饮品:coffee 食材零食:cookie 外卖:bike 蔬菜水果:carrot 烟酒:wine'],
  ['travel', '交通', 'expense', 'bus', '公共交通:tram-front 打车:car-taxi-front 机票:plane 火车:train-front'],
  ['shopping', '购物', 'expense', 'shopping-bag', '服饰:shirt 日用品:spray-can 数码:laptop 鞋包:backpack'],
  ['home', '住房', 'expense', 'house', '房租:key-round 水电网费:zap 物业管理:building 房贷:landmark'],
  ['fun', '娱乐', 'expense', 'ferris-wheel', '休闲:tree-palm 旅行:luggage 游戏:gamepad-2 电影演出:clapperboard 兴趣收藏:puzzle 彩票:ticket'],
  ['health', '医疗健康', 'expense', 'heart-pulse', '医疗:stethoscope 运动:dumbbell 药品:pill 体检:activity'],
  ['living', '居家', 'expense', 'sofa', '家具:armchair 家电:refrigerator 清洁:sparkles 维修:wrench'],
  ['comm', '通讯', 'expense', 'smartphone', '话费:phone 订阅会员:crown 快递:package'],
  ['beauty', '美容', 'expense', 'scissors', '美发:scissors 美甲:brush 护肤彩妆:flower-2 按摩:hand'],
  ['learn', '学习办公', 'expense', 'graduation-cap', '书籍:book-open 课程:presentation 考试:pencil 办公用品:briefcase'],
  ['social', '人情社交', 'expense', 'messages-square', '聚会:beer 礼物:gift 礼金红包:mail 捐赠:heart-handshake'],
  ['family', '家庭', 'expense', 'users', '孩子:baby 长辈:glasses 亲友:heart'],
  ['pet', '宠物', 'expense', 'paw-print', '宠物食品:bone 宠物用品:dog 宠物医疗:syringe'],
  ['car', '汽车', 'expense', 'car', '加油充电:fuel 停车:circle-parking 保养维修:cog 车险:shield-check'],
  ['misc', '其他支出', 'expense', 'shapes', '保险:shield 税费:receipt 手续费:percent 杂项:circle-ellipsis'],
  [cardCategoryId, '信用卡还款', 'expense', 'credit-card', cardNames.map(name => name + ':credit-card')],
  ['salary', '工资', 'income', 'wallet', '基本工资:banknote 奖金:award 加班:clock 补贴:hand-coins'],
  ['extra', '其他收入', 'income', 'coins', '副业:store 礼金:gift 红包:mail 退款:undo-2 报销:receipt-text 二手转卖:recycle'],
  ['invest', '理财', 'income', 'chart-line', '利息:piggy-bank 分红:chart-pie 投资收益:trending-up']
]

export const defaults = seeds.flatMap(([id, name, direction, icon, children]) => [
  { id, name, direction, icon, parentId: null },
  ...(Array.isArray(children) ? children : children.split(' ')).map((child, index) => {
    const [childName, childIcon] = child.split(':')
    const slot = id === 'misc' && index >= 4 ? index + 1 : index
    return { id: `${id}-${slot}`, name: childName, direction, icon: childIcon, parentId: id }
  })
])

// Preset names changed in later versions; existing ledgers are renamed only while they still use the old name.
export const presetRenames = [
  { id: 'fun', from: '休闲', to: '娱乐' },
  { id: 'fun-0', from: '娱乐', to: '休闲' }
]

export function dateTime(value, excel1904 = null) {
  if (typeof value === 'number' && excel1904 !== null && Number.isFinite(value) && value >= 0 && value <= 2957000) {
    if (!excel1904 && Math.floor(value) === 60) return null
    const epoch = excel1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, value < 60 ? 31 : 30)
    const date = new Date(epoch + Math.round(value * 86400) * 1000)
    return dateTime(date.toISOString().slice(0, 19))
  }
  const match = String(value ?? '').trim().replace(/年|月/g, '/').replace(/日/g, '')
    .match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
  if (!match) return null
  const [, y, m, d, h = '00', min = '00', s = '00'] = match
  const [year, month, day, hour] = [y, m, d, h].map(Number)
  if (year < 1900 || month < 1 || month > 12 || day < 1 || hour > 23 || Number(min) > 59 || Number(s) > 59) return null
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${min}:${s}`
}

export function monthBounds(month) {
  const [y, m] = month.split('-').map(Number)
  return { start: `${month}-01`, end: `${month}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}` }
}

export function offsetDate(day, offset) {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function currencyCode(value) {
  const text = String(value ?? '').normalize('NFKC').trim().toUpperCase()
  if (['JPY', '円', '日元', '日圆', '日圓', 'JP¥', '¥'].includes(text)) return 'JPY'
  if (['CNY', 'RMB', '人民币', '人民幣', '元', 'CN¥'].includes(text)) return 'CNY'
  if (['USD', '美元', 'US$', '$'].includes(text)) return 'USD'
  return null
}

const maxMinor = 1e12

export function amountMinor(value, currency) {
  const normalized = String(value ?? '').normalize('NFKC').trim().replace(/^[¥$]\s*/, '')
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(normalized)) return null
  const [whole, fraction = ''] = normalized.replace(/,/g, '').replace(/^[+-]/, '').split('.')
  const precision = currency === 'JPY' ? 0 : 2
  if (/[1-9]/.test(fraction.slice(precision))) return null
  const amount = Number(whole + fraction.slice(0, precision).padEnd(precision, '0'))
  if (!Number.isSafeInteger(amount) || amount > maxMinor) return null
  return normalized.startsWith('-') ? -amount : amount
}

export function amountExpressionMinor(value, currency) {
  const text = String(value ?? '').normalize('NFKC').trim().replaceAll('−', '-').replace(/^[¥$]\s*/, '')
  const parts = text.replace(/^[+-]/, '').split(/([+-])/)
  let total = 0
  for (let i = 0; i < parts.length; i += 2) {
    const amount = amountMinor(parts[i].trim().replace(/\.$/, ''), currency)
    if (amount === null) return null
    const sign = i === 0 ? text[0] : parts[i - 1]
    total += sign === '-' ? -amount : amount
    if (!Number.isSafeInteger(total)) return null
  }
  return Math.abs(total) <= maxMinor ? total : null
}

const formatNumber = {
  JPY: new Intl.NumberFormat('zh-CN'),
  CNY: new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  USD: new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function money(minor, currency) {
  if (minor === null || minor === undefined) return '—'
  return `${minor < 0 ? '−' : ''}${{ JPY: '¥', CNY: '¥', USD: '$' }[currency]}${formatNumber[currency].format(Math.abs(minor) / (currency === 'JPY' ? 1 : 100))}`
}

function roundRatio(numerator, denominator) {
  return Number((numerator + denominator / 2n) / denominator)
}

const scale = 10000000000n
const rateUnits = rate => BigInt(Math.round(rate * Number(scale)))

export function withQuotes(entry, quotes) {
  const result = { ...entry, fx: { ...entry.fx } }
  const quoteFor = code => result.fx[code] ?? quotes?.[code]
  if (entry.currency === 'JPY') result.yen = entry.minor
  if (entry.settlementYen != null) result.yen = entry.settlementYen
  if (entry.currency === 'CNY') result.yuan = entry.minor
  if (result.yen == null) {
    const quote = quoteFor(entry.currency)
    if (quote?.rate > 0 && rateUnits(quote.rate) > 0n) {
      result.yen = roundRatio(BigInt(entry.minor) * scale, rateUnits(quote.rate) * 100n)
      result.fx[entry.currency] = quote
    }
  }
  if (result.yuan == null && result.yen != null) {
    const quote = quoteFor('CNY')
    if (quote?.rate > 0 && rateUnits(quote.rate) > 0n) {
      result.yuan = roundRatio(BigInt(result.yen) * rateUnits(quote.rate) * 100n, scale)
      result.fx.CNY = quote
    }
  }
  return result
}

const statement = {
  date: '取引日', debit: '出金金額(円)', credit: '入金金額(円)', foreign: '海外出金金額',
  currency: '通貨', rate: '変換レート(円)', type: '取引内容', merchant: '取引先', method: '取引方法', id: '取引番号'
}
const emptyCell = value => value == null || ['', '-', '—', '–'].includes(String(value).trim())

export function statementColumns(headers) {
  const normalized = headers.map(h => String(h ?? '').normalize('NFKC').trim())
  const columns = Object.fromEntries(Object.entries(statement).map(([key, label]) => [key, normalized.indexOf(label)]))
  return ['date', 'debit', 'credit', 'id'].every(key => columns[key] >= 0) ? columns : null
}

export function csvRows(source) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  let closed = false
  const endField = () => { row.push(field); field = ''; closed = false }
  const endRow = () => { endField(); rows.push(row); row = [] }
  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { field += '"'; index++ }
      else if (char === '"') { quoted = false; closed = true }
      else field += char
    } else if (char === ',' ) endField()
    else if (char === '\n' || char === '\r') {
      endRow()
      if (char === '\r' && source[index + 1] === '\n') index++
    } else if (char === '"' && !field && !closed) quoted = true
    else if (closed || char === '"') throw new Error('CSV 中有不完整的引号，请检查文件格式。')
    else field += char
  }
  if (quoted) throw new Error('CSV 中有尚未闭合的引号。')
  if (row.length || field || closed) endRow()
  return rows
}

function amountPair(debitValue, creditValue, currency) {
  const debit = emptyCell(debitValue) ? 0 : amountMinor(debitValue, currency)
  const credit = emptyCell(creditValue) ? 0 : amountMinor(creditValue, currency)
  if (debit === null || credit === null || Boolean(debit) === Boolean(credit)) return null
  return { direction: debit ? 'expense' : 'income', minor: Math.abs(debit || credit) }
}

function typeCode(value) {
  const token = String(value ?? '').normalize('NFKC').trim().toLowerCase()
  if (['支出', '出金', 'expense', 'debit', 'out', '支付', '支払い'].includes(token)) return 'expense'
  if (['收入', '収入', '入金', 'income', 'credit', 'in', '进账'].includes(token)) return 'income'
  if (['转账', '轉帳', '振替', 'transfer'].includes(token)) return 'transfer'
  return null
}

export function importRows(table, options) {
  const { headers, rows, fileKey, excel1904 = null } = table
  const statement = statementColumns(headers)
  const categories = options.categories ?? []
  const names = new Map(categories.map(item => [item.id, (options.categoryName?.(item) ?? item.name).normalize('NFKC').trim()]))
  const labels = categories.map(item => {
    const name = names.get(item.id)
    const parent = names.get(item.parentId)
    return { item, name, path: parent ? `${parent} / ${name}` : name }
  })
  // Older CSV exports used the full two-level path. Only use the legacy
  // spelling when it does not resolve to an existing user category.
  const card = categories.find(item => (item.presetId ?? item.id) === cardCategoryId && item.direction === 'expense')
  const misc = categories.find(item => (item.presetId ?? item.id) === 'misc')
  const oldCardPaths = new Set(['其他支出 / 信用卡还款', '其他支出 / 信用卡還款', 'その他の支出 / カード返済', 'Other expenses / Card payment'])
  if (misc && card) oldCardPaths.add(`${names.get(misc.id)} / ${names.get(card.id)}`)
  return rows.map(({ number, cells }) => {
    const invalid = message => ({ number, error: message })
    const cell = key => cells[(statement ?? options)[key]]
    if (statement && String(cell('method') ?? '').normalize('NFKC').trim() === 'PayPayポイント') {
      const type = String(cell('type') ?? '').normalize('NFKC').trim()
      if (type === 'ポイント、残高の獲得' || type === 'ポイント、残高の取消') return { number, ignored: true }
    }
    const at = dateTime(cell('date'), excel1904)
    if (!at) return invalid('日期格式无效')
    let currency
    let amount
    let settlementYen = null
    let sourceRate = null
    let note = String(cell('note') ?? '').trim().slice(0, 500)
    let sourceKey = fileKey ? `file:${fileKey}:${number}` : null
    let categoryId = null
    let independent = false
    if (statement) {
      amount = amountPair(cell('debit'), cell('credit'), 'JPY')
      if (!amount) return invalid('出金、入金应有一个有效金额')
      currency = 'JPY'
      if (!emptyCell(cell('foreign'))) {
        currency = currencyCode(cell('currency'))
        if (!currency) return invalid('无法识别海外付款币种')
        const foreign = amountMinor(cell('foreign'), currency)
        if (!foreign || foreign < 0) return invalid('海外付款金额无效')
        settlementYen = amount.minor
        amount.minor = foreign
        const parsedRate = Number(String(cell('rate') ?? '').replace(/,/g, ''))
        sourceRate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : null
      }
      // The merchant alone is the note; 取引内容 (支払い, チャージ…) only fills in when there is no merchant.
      note = String([cell('merchant'), cell('type')].find(value => !emptyCell(value)) ?? '').trim().slice(0, 500)
      const id = String(cell('id') ?? '').trim()
      if (!emptyCell(id)) {
        const type = String(cell('type') ?? '').normalize('NFKC').trim().slice(0, 80)
        // Keep the legacy identity for spreadsheet IDs stored in scientific notation.
        sourceKey = /^[+-]?\d+(?:\.\d+)?e[+-]?\d+$/i.test(id) ? `statement:${id}`
          : `statement-event:${JSON.stringify([id, at, amount.direction, currency, amount.minor, type])}`
      }
    } else {
      currency = emptyCell(cell('currency')) ? options.fixedCurrency : currencyCode(cell('currency'))
      if (!Object.hasOwn(currencies, currency)) return invalid('币种无效，请选择 JPY、CNY 或 USD')
      if (options.mode === 'pair') {
        amount = amountPair(cell('debit'), cell('credit'), currency)
      } else {
        const minor = amountMinor(cell('amount'), currency)
        const direction = emptyCell(cell('direction')) ? (minor < 0 ? 'expense' : 'income') : typeCode(cell('direction'))
        if (minor && direction) amount = { minor: Math.abs(minor), direction }
      }
      if (!amount) return invalid('金额或收支方向无效')
      if (!emptyCell(cell('book'))) {
        const book = String(cell('book')).normalize('NFKC').trim().toLowerCase()
        independent = ['独立收支', '獨立收支', '別枠収支', 'separate'].includes(book)
        if (!independent && !['日常收支', '日常収支', 'daily'].includes(book)) return invalid('账本应为日常收支或独立收支')
      }
      const category = String(cell('category') ?? '').normalize('NFKC').trim()
      const matching = labels.filter(({ item, name, path }) => item.direction === amount.direction &&
        (item.name === category || name === category || path === category))
      if (matching.length === 1) categoryId = matching[0].item.id
      else if (!matching.length && card && amount.direction === 'expense' && oldCardPaths.has(category)) categoryId = card.id
    }
    return { number, entry: withQuotes({
      at, currency, ...amount, ...(independent ? { independent } : {}), note, categoryId, settlementYen, sourceRate, sourceKey,
      yen: null, yuan: null, fx: {}
    }) }
  })
}

export function createImportMatcher(entries) {
  const seen = new Map(entries.filter(entry => entry.sourceKey).map(entry => [entry.sourceKey, { entry }]))
  return {
    find(entry) {
      const key = entry.sourceKey
      if (!key || seen.has(key)) return seen.get(key)
      if (!key.startsWith('statement-event:')) return undefined
      // The timestamp and amount in a new key are immutable even after an entry is edited.
      const [id, at, direction, currency, minor] = JSON.parse(key.slice('statement-event:'.length))
      const match = seen.get(`statement:${id}`)
      const previous = match?.entry
      if (previous?.at === at && previous.direction === direction && previous.currency === currency && previous.minor === minor) return match
      return undefined
    },
    add(row) { if (row.entry.sourceKey) seen.set(row.entry.sourceKey, row) }
  }
}

export function duplicatePreviews(rows, entries) {
  const matcher = createImportMatcher(entries)
  return rows.map(row => {
    if (!row.entry?.sourceKey) return row
    const match = matcher.find(row.entry)
    if (!match) matcher.add(row)
    return { ...row, duplicate: Boolean(match), match }
  })
}

export function within(entry, range) {
  const day = entry.at.slice(0, 10)
  return day >= range.start && day <= range.end
}

export function planBackupRestore(current, backup) {
  const day = entry => entry.at.slice(0, 10)
  const counts = new Map()
  for (const entry of backup) {
    const date = day(entry)
    counts.set(date, (counts.get(date) ?? 0) + 1)
  }
  const dates = new Set(counts.keys())
  const datesById = new Map(backup.map(entry => [entry.id, day(entry)]))
  const datesBySource = new Map(backup.filter(entry => entry.sourceKey).map(entry => [entry.sourceKey, day(entry)]))
  const currentByDate = new Map()
  const retained = []
  for (const entry of current) {
    const date = day(entry)
    if (!dates.has(date)) { retained.push(entry); continue }
    if (!currentByDate.has(date)) currentByDate.set(date, [])
    currentByDate.get(date).push(entry)
  }

  // Preserve a whole backup date if restoring it would overwrite a row we keep on another date.
  let skippedDates = 0
  for (let i = 0; i < retained.length; i++) {
    const entry = retained[i]
    for (const date of [datesById.get(entry.id), datesBySource.get(entry.sourceKey)]) {
      if (!dates.delete(date)) continue
      skippedDates++
      for (const row of currentByDate.get(date) ?? []) retained.push(row)
    }
  }

  return {
    dates: [...dates].sort(), skippedDates,
    changes: [...counts.keys()].sort().map(date => {
      const previous = currentByDate.get(date)?.length ?? 0
      return { date, previous, incoming: counts.get(date), action: !dates.has(date) ? 'skip' : previous ? 'replace' : 'add' }
    }),
    entries: backup.filter(entry => dates.has(day(entry))),
    replaceIds: current.filter(entry => dates.has(day(entry))).map(entry => entry.id)
  }
}

export const restorePlanSignature = plan => JSON.stringify([plan.changes, [...plan.replaceIds].sort()])

// Keep one store for backups, sync and duplicate detection. Only an explicit
// opt-in separates a record, so old entries keep their original totals.
export function bookEntries(entries, independent = false) {
  return entries.filter(entry => (entry.independent === true) === independent)
}

export function moveToBook(entry, independent) {
  const copy = { ...entry }
  if (independent) copy.independent = true
  else delete copy.independent
  return copy
}

export function summarize(entries, currency) {
  const key = currency === 'CNY' ? 'yuan' : 'yen'
  const days = new Map()
  const amounts = { income: 0, expense: 0 }
  let pending = 0
  for (const entry of entries) {
    if (entry.direction === 'transfer') continue
    if (entry[key] == null) { pending++; continue }
    amounts[entry.direction] += entry[key]
    const day = entry.at.slice(0, 10)
    const sums = days.get(day) ?? { income: 0, expense: 0 }
    sums[entry.direction] += entry[key]
    days.set(day, sums)
  }
  return { ...amounts, net: amounts.income - amounts.expense, pending, days }
}
