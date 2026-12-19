import { dateTime, monthBounds, offsetDate } from './core.mjs'
import { billKey, firstUnpostedDate, nextBillDate } from './features.mjs'

// A card's key is the month the payment falls due, even after an early
// settlement or a change to the day of the month. Zero is an explicit skip.
export function cardBillAt(bill, due) {
  if (!bill.statements) return bill
  return { ...bill, minor: bill.statements[due.slice(0, 7)] ?? null }
}

export function cardDueDate(month, day) {
  const last = monthBounds(month).end
  return month + '-' + String(Math.min(Number(last.slice(8)), day)).padStart(2, '0')
}

function plannedDate(plan, month) {
  if (plan.cycle === 'weekly') {
    const start = month + '-01'
    const days = (Date.parse(plan.next) - Date.parse(start)) / 86400000
    return offsetDate(start, ((days % 7) + 7) % 7)
  }
  return cardDueDate(month, Number((plan.anchor ?? plan.start).slice(8)))
}

// Reserve dates already accounted for by ordinary plans or recorded payments.
// A linked payment belongs to its original instalment, not two calendar months.
export function cardCalendar(bill, entries, bills) {
  const day = Number((bill.anchor ?? bill.start).slice(8))
  if (!bill.next || !bill.categoryId) {
    return { at: month => ({ due: cardDueDate(month, day), inactive: true }), first: () => null }
  }
  const posted = new Set()
  const reserved = new Map()
  const prefix = billKey(bill.id, '')
  for (const entry of entries) {
    const source = entry.sourceKey
    const linked = source?.startsWith('recurring:')
    if (linked) posted.add(source)
    const own = linked && source.startsWith(prefix)
    if (!own && (!entry.independent || entry.categoryId !== bill.categoryId || entry.direction !== 'expense')) continue
    const month = linked ? source.slice(-10, -3) : entry.at.slice(0, 7)
    if (own || !reserved.has(month)) reserved.set(month, { entry })
  }
  const annual = new Map()
  let recurring
  for (const plan of bills) {
    if (plan.statements || !plan.independent || plan.direction === 'income' || plan.categoryId !== bill.categoryId) continue
    const due = firstUnpostedDate(plan, posted)
    if (!due) continue
    const month = due.slice(0, 7)
    if (plan.cycle === 'once') {
      if (!reserved.has(month)) reserved.set(month, { plan, due })
    } else if (plan.cycle === 'yearly') {
      const key = month.slice(5)
      if (!annual.has(key) || month < annual.get(key).month) annual.set(key, { month, plan })
    } else if (!recurring || month < recurring.month) recurring = { month, plan }
  }
  function at(month) {
    const due = cardDueDate(month, day)
    const existing = reserved.get(month)
    if (existing) return { due, ...existing }
    const yearly = annual.get(month.slice(5))
    const plan = yearly?.month <= month ? yearly.plan : recurring?.month <= month ? recurring.plan : null
    if (plan) return { due: plannedDate(plan, month), plan }
    if (due < bill.next) return { due, inactive: true }
    return { due, bill: cardBillAt(bill, due) }
  }
  function first(today) {
    const annualCoverage = annual.size === 12 ? [...annual.values()].map(value => value.month).sort().at(-1) : null
    // A weekly or monthly schedule covers every month from its first date.
    for (let due = bill.next; due && !(recurring?.month <= due.slice(0, 7)); due = nextBillDate(bill, due)) {
      if (annualCoverage && due.slice(0, 7) >= annualCoverage) break
      const item = at(due.slice(0, 7))
      if (!item.bill || item.bill.minor === 0) continue
      if (item.bill.minor == null && due < today) {
        // Old unfilled months must not hide a more urgent known payment.
        // Inspect only explicit statements, even for a long-dormant card.
        let known
        for (const [month, amount] of Object.entries(bill.statements)) {
          if (!amount || month <= due.slice(0, 7) || month > today.slice(0, 7)) continue
          const upcoming = at(month)
          if (upcoming.bill && upcoming.due <= today && (!known || upcoming.due < known)) known = upcoming.due
        }
        if (known) return known
      }
      return item.due
    }
    return null
  }
  return { at, first }
}

export function firstCardDue(bill, entries, bills, today) {
  return cardCalendar(bill, entries, bills).first(today)
}

export function canPostCard(bill, due, entry, entries, bills, today) {
  if (!bill?.statements || !bill.independent || !due || entry?.direction !== 'expense' ||
    !entry.at || dateTime(entry.at) !== entry.at || entry.at.slice(0, 10) > today) return false
  const item = cardCalendar(bill, entries, bills).at(due.slice(0, 7))
  return item.due === due && item.bill?.minor > 0
}

// Show the balance after each transaction but check for shortfalls at day
// end. Pending income whose date has arrived still needs confirmation.
export function cashflow(plan, today) {
  let balance = plan.opening ?? 0
  let lowest = null
  const rows = plan.items.map(item => {
    const income = (item.entry ?? item.bill).direction === 'income'
    const awaiting = item.planned && income && item.day <= today
    return { item, income, awaiting }
  })
  rows.sort((a, b) => a.item.day.localeCompare(b.item.day) ||
    Number(a.item.planned) - Number(b.item.planned) ||
    (a.item.planned ? Number(b.income) - Number(a.income) : a.item.entry.at.localeCompare(b.item.entry.at)))
  for (const [index, row] of rows.entries()) {
    const { item, income, awaiting } = row
    if (!awaiting && !item.pendingStatement) {
      if (item.amount == null) balance = null
      else if (balance != null) balance += income ? item.amount : -item.amount
    }
    row.after = balance
    if (rows[index + 1]?.item.day !== item.day && balance != null && (!lowest || balance < lowest.balance)) {
      lowest = { day: item.day, balance }
    }
  }
  return { rows, lowest: plan.pendingRates ? null : lowest }
}
