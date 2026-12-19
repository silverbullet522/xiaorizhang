import { cardCategoryId, defaults, offsetDate, withQuotes } from './core.mjs'
import { billKey, firstUnpostedDate, nextBillDate } from './features.mjs'
import { cardCalendar } from './cashflow.mjs'

const presetParents = new Map(defaults.map(item => [item.id, item.parentId]))

function kindOf(record, categories) {
  const category = categories.get(record.categoryId)
  const id = category?.presetId ?? record.categoryId
  const parent = categories.get(category?.parentId)?.presetId ?? category?.parentId ?? presetParents.get(id)
  // A deleted preset can leave just the shortcut's translated note. Never
  // override an explicit category or infer a salary from a partial match.
  const label = id ? '' : (record.note ?? record.name ?? '').normalize('NFKC').trim().toLowerCase()
  if (record.direction === 'income') {
    const salary = id === 'salary' || parent === 'salary' ||
      ['工资', '工資', '工资收入', '工資收入', '薪资', '薪資', '給与', '給料', 'salary'].includes(label)
    return salary ? 'salary' : 'otherIncome'
  }
  if (id === 'home-0' || ['房租', '家賃', 'rent'].includes(label)) return 'rent'
  if (id === cardCategoryId || parent === cardCategoryId ||
      ['信用卡还款', '信用卡還款', 'カード返済', 'card payment', 'credit card payment'].includes(label)) return 'card'
  return 'otherExpense'
}

// Jump to the requested week/month/year without iterating years of overdue
// bills. Let nextBillDate handle month-end and leap-day anchors as at posting.
function nearStart(bill, first, start) {
  if (!first || first >= start) return first
  if (bill.cycle === 'once') return null
  if (bill.cycle === 'weekly') {
    const days = (Date.parse(start) - Date.parse(first)) / 86400000
    return offsetDate(first, days - days % 7)
  }
  const boundary = bill.cycle === 'monthly' ? start.slice(0, 7) + '-01' : start.slice(0, 4) + '-01-01'
  return first < boundary ? nextBillDate(bill, offsetDate(boundary, -1)) : first
}

const sum = (a, b) => a == null || b == null ? null : a + b
const difference = (a, b) => a == null || b == null ? null : a - b

// Compare receipts and payments on the same future date at day end.
export function incomeTimingGap(plan, today) {
  if (plan.balance == null || plan.income === plan.received) return null
  let available = plan.cashBalance + (plan.opening ?? 0)
  let futureIncome = 0
  const schedule = new Map()
  for (const item of plan.items) {
    if (!item.planned || item.pendingStatement) continue
    const day = item.day > today ? item.day : today
    const income = (item.entry ?? item.bill).direction === 'income'
    if (day === today && income) continue // Still awaiting confirmation.
    const due = schedule.get(day) ?? { income: 0, expense: 0 }
    if (income) {
      due.income += item.amount
      futureIncome += item.amount
    } else due.expense += item.amount
    schedule.set(day, due)
  }
  available -= schedule.get(today)?.expense ?? 0
  if (available < 0) return { day: today, short: -available }
  for (const [day, { income, expense }] of schedule) {
    if (day === today) continue
    available += income - expense
    futureIncome -= income
    if (!futureIncome) break // The period's full income is now included.
    if (available < 0) return { day, short: -available }
  }
  return null
}

export function paycheck({ entries, categories, features, currency }, range, today, quotesFor = () => ({}), opening = null) {
  const lookup = new Map(categories.map(category => [category.id, category]))
  const key = currency === 'CNY' ? 'yuan' : 'yen'
  const posted = new Set()
  const items = []
  const totals = { income: 0, expense: 0, received: 0, paid: 0,
    rent: 0, card: 0, otherExpense: 0, pendingRates: 0, estimated: false }
  if (opening != null) totals.opening = opening
  let reference

  function add(item) {
    const record = item.entry ?? item.bill
    const kind = kindOf(record, lookup)
    if (item.bill?.statements && record.minor == null) {
      totals.pendingStatements = (totals.pendingStatements ?? 0) + 1
      items.push({ ...item, kind, amount: null, category: lookup.get(record.categoryId), pendingStatement: true })
      return
    }
    let amount = record[key] ?? (record.currency === currency ? record.minor : null)
    if (amount == null) {
      const quotes = item.planned ? (reference ??= quotesFor(today)) : quotesFor(item.day)
      amount = withQuotes(record, quotes)[key] ?? null
      if (amount == null) totals.pendingRates++
      else if (item.planned) totals.estimated = true
    }
    items.push({ ...item, kind, amount, category: lookup.get(record.categoryId) })
    if (record.direction === 'income') {
      totals.income = sum(totals.income, amount)
      if (!item.planned) totals.received = sum(totals.received, amount)
    } else {
      totals[kind] = sum(totals[kind], amount)
      totals.expense = sum(totals.expense, amount)
      if (!item.planned) totals.paid = sum(totals.paid, amount)
    }
  }

  for (const entry of entries) {
    // A confirmation can change both the date and the destination book.
    // Its original due date still uniquely identifies the settled occurrence.
    if (entry.sourceKey?.startsWith('recurring:')) posted.add(entry.sourceKey)
    if (entry.independent !== true || entry.direction === 'transfer') continue
    const day = entry.at.slice(0, 10)
    if (day >= range.start && day <= range.end) add({ day, planned: day > today, entry })
  }
  for (const bill of features.bills) {
    if (bill.independent !== true || bill.direction === 'transfer') continue
    if (bill.statements) {
      if (!bill.next || !bill.categoryId || !lookup.has(bill.categoryId)) continue
      const calendar = cardCalendar(bill, entries, features.bills)
      for (let day = nearStart(bill, bill.next, range.start); day && day <= range.end; day = nextBillDate(bill, day)) {
        if (day < range.start) continue
        const item = calendar.at(day.slice(0, 7))
        if (item.bill && item.bill.minor !== 0) add({ day, planned: true, bill: item.bill, first: true })
      }
      continue
    }
    const first = firstUnpostedDate(bill, posted)
    for (let day = nearStart(bill, first, range.start); day && day <= range.end; day = nextBillDate(bill, day)) {
      if (day < range.start || posted.has(billKey(bill.id, day))) continue
      add({ day, planned: true, bill, first: day === first })
    }
  }

  items.sort((a, b) => a.day.localeCompare(b.day))
  return { ...totals, balance: difference(totals.income, totals.expense),
    cashBalance: difference(totals.received, totals.paid), items }
}
