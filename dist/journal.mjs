import { monthBounds, offsetDate, summarize, within } from './core.mjs'
import { findMerchantRule, merchantKey } from './features.mjs'

export function shiftMonth(month, delta) {
  const [year, number] = month.split('-').map(Number)
  const date = new Date(Date.UTC(year, number - 1 + delta, 1))
  if (date.getUTCFullYear() < 1900 || date.getUTCFullYear() > 9999) return null
  return date.toISOString().slice(0, 7)
}

const dayCount = ({ start, end }) => Math.max(0, 1 + (Date.parse(end) - Date.parse(start)) / 86400000)
const earlier = (a, b) => a < b ? a : b

// Compare the same calendar dates for a partial month/year, clamping leap days.
export function reportPeriod(month, annual, today) {
  const year = month.slice(0, 4)
  const range = annual ? { start: year + '-01-01', end: year + '-12-31' } : monthBounds(month)
  const end = earlier(range.end, today)
  const previousMonth = shiftMonth(month, annual ? -12 : -1)
  let previous = null
  if (previousMonth && end >= range.start) {
    const from = annual ? previousMonth.slice(0, 4) + '-01' : previousMonth
    const to = annual ? previousMonth.slice(0, 4) + end.slice(4, 7) : previousMonth
    const last = monthBounds(to).end
    previous = { start: from + '-01', end: end === range.end ? last : earlier(last, to + end.slice(7)) }
  }
  return { start: range.start, end, last: range.end, previous }
}

function accumulate(map, key, amount, name) {
  const item = map.get(key) ?? { key, name, count: 0, amount: 0 }
  item.amount += amount
  item.count++
  map.set(key, item)
}

const highest = (map, field = 'amount') => [...map.values()].sort((a, b) =>
  b[field] - a[field] || b.amount - a.amount || String(a.key).localeCompare(String(b.key)))[0]

export function journal(entries, categories, currency, range, annual = false, merchants = []) {
  const key = currency === 'JPY' ? 'yen' : 'yuan'
  const parents = new Map(categories.map(c => [c.id, c.parentId ?? c.id]))
  const current = entries.filter(entry => within(entry, range) && entry.direction !== 'transfer')
  const totals = summarize(current, currency)
  const days = new Set()
  const groups = new Map()
  const shops = new Map()
  const dates = new Map()
  // A custom date range can span several years. Only calendar reviews need chart bins.
  const binCount = annual ? 12 : range.last ? Number(range.last.slice(8)) : 0
  const bins = Array.from({ length: binCount }, () => ({ expense: 0, income: 0 }))
  const index = annual ? 5 : 8
  const names = new Map()
  for (const entry of current) {
    const day = entry.at.slice(0, 10)
    if (entry.direction === 'expense') days.add(day)
    const amount = entry[key]
    if (amount == null) continue
    if (binCount) bins[Number(day.slice(index, index + 2)) - 1][entry.direction] += amount
    if (entry.direction !== 'expense') continue
    accumulate(groups, parents.get(entry.categoryId) ?? '', amount)
    accumulate(dates, day, amount)
    const note = entry.note?.trim()
    if (!note) continue
    if (!names.has(note)) {
      const rule = merchants.length && findMerchantRule(merchants, note, categories, 'expense').rule
      names.set(note, rule ? { id: rule.id, name: rule.name || rule.aliases[0] } : { name: note })
    }
    const { id, name } = names.get(note)
    const alias = id ? 'merchant:' + id : merchantKey(name)
    if (alias) accumulate(shops, alias, amount, name)
  }
  const elapsed = dayCount(range)
  const favorite = highest(shops, 'count')
  const prior = range.previous ? entries.filter(e => within(e, range.previous)) : []
  const previous = summarize(prior, currency)
  const comparable = previous?.expense > 0 && !previous.pending && !totals.pending && days.size > 0
  let increase
  if (comparable && !annual) {
    const baseline = new Map()
    for (const entry of prior) {
      if (entry.direction === 'expense') accumulate(baseline, parents.get(entry.categoryId), entry[key])
    }
    for (const group of groups.values()) {
      const before = baseline.get(group.key)?.amount
      const extra = group.amount - before
      if (before > 0 && extra > (increase?.extra ?? 0)) increase = { id: group.key, extra }
    }
  }
  return {
    ...totals, range, currency, annual, bins, elapsed, count: current.length,
    recorded: new Set(current.map(e => e.at.slice(0, 10))).size,
    quiet: elapsed - days.size, peak: highest(dates), category: highest(groups), increase,
    frequent: favorite?.count >= 2 ? favorite : null,
    savings: totals.income && !totals.pending ? totals.net / totals.income : null,
    change: comparable ? (totals.expense - previous.expense) / previous.expense : null,
    forecast: !annual && days.size && elapsed >= 7 && range.last && range.end < range.last && !totals.pending
      ? Math.round(totals.expense * bins.length / elapsed) : null
  }
}

export function spendingInsights({ entries, categories, currency, month, features, range: custom, independent }, today) {
  if (custom) return journal(entries, categories, currency, custom, false, features.merchants)
  const range = reportPeriod(month, false, today)
  const report = journal(entries, categories, currency, range, false, features.merchants)
  // Rent and repayments are often one-off amounts, not a daily spending pace.
  if (independent) return { ...report, forecast: null, over: null }
  const budget = features.budgets.find(b => b.categoryId === null && b.currency === currency)
  const dropping = []
  if (report.count && range.start <= range.end) {
    // Three completed months avoid interpreting a half-finished month as a decline.
    const base = range.end === range.last ? 0 : -1
    const months = [base, base - 1, base - 2].map(delta => shiftMonth(month, delta))
    const parents = new Map(categories.map(c => [c.id, c.parentId ?? c.id]))
    const series = new Map()
    const key = currency === 'JPY' ? 'yen' : 'yuan'
    for (const entry of entries) {
      if (entry.direction !== 'expense' || !entry.categoryId) continue
      const index = months.indexOf(entry.at.slice(0, 7))
      if (index < 0) continue
      const id = parents.get(entry.categoryId)
      if (!series.has(id)) series.set(id, [0, 0, 0])
      series.get(id)[index] += entry[key] ?? NaN
    }
    for (const [id, [a, b, c]] of series) {
      if (a > 0 && a < b && b < c) dropping.push({ id, difference: c - a, end: months[0] })
    }
  }
  report.decline = dropping.sort((a, b) => b.difference - a.difference)[0]
  report.over = report.forecast != null && budget && report.forecast > budget.minor ? report.forecast - budget.minor : null
  return report
}

export function footprints(entries, month, today) {
  const { start, end } = monthBounds(month)
  const counts = new Map()
  for (const entry of entries) {
    const day = entry.at.slice(0, 10)
    if (day >= start && day <= end && day <= today) counts.set(day, (counts.get(day) ?? 0) + 1)
  }
  let run = 0
  let best = 0
  const days = Array.from({ length: Number(end.slice(8)) }, (_, index) => {
    const day = offsetDate(start, index)
    const count = counts.get(day) ?? 0
    run = count ? run + 1 : 0
    best = Math.max(best, run)
    return { day, count }
  })
  return { days, best, recorded: counts.size, offset: new Date(start).getUTCDay() }
}
