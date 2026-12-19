import { bookEntries, monthBounds, offsetDate, summarize, within } from './core.mjs'
import { findMerchantRule, merchantKey, payCycle } from './features.mjs'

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

const ranked = (map, field = 'amount') => [...map.values()].sort((a, b) =>
  b[field] - a[field] || b.amount - a.amount || String(a.key).localeCompare(String(b.key)))

// Keep drill-down filters identical to the grouping used in the report, including aliases.
export function merchantLookup(merchants, categories) {
  const names = new Map()
  return note => {
    const text = note?.trim() ?? ''
    if (!names.has(text)) {
      const rule = text && merchants.length && findMerchantRule(merchants, text, categories, 'expense').rule
      names.set(text, rule ? { key: 'merchant:' + rule.id, name: rule.name || rule.aliases[0] }
        : { key: merchantKey(text), name: text })
    }
    return names.get(text)
  }
}

export function journal(entries, categories, currency, range, annual = false, merchants = [], detailed = false) {
  const key = currency === 'JPY' ? 'yen' : 'yuan'
  const parents = new Map(categories.map(c => [c.id, c.parentId ?? c.id]))
  const current = entries.filter(entry => within(entry, range) && entry.direction !== 'transfer')
  const totals = summarize(current, currency)
  const days = new Set()
  const groups = new Map()
  const shops = new Map()
  const dates = new Map()
  let expenseCount = 0
  let weekends = 0
  // A custom date range can span several years. Only calendar reviews need chart bins.
  const binCount = annual ? 12 : range.last ? Number(range.last.slice(8)) : 0
  const bins = Array.from({ length: binCount }, () => ({ expense: 0, income: 0, count: 0 }))
  const index = annual ? 5 : 8
  const lookup = merchantLookup(merchants, categories)
  for (const entry of current) {
    const day = entry.at.slice(0, 10)
    const bin = binCount ? bins[Number(day.slice(index, index + 2)) - 1] : null
    if (entry.direction === 'expense') {
      days.add(day)
      expenseCount++
      if (bin) bin.count++
      const weekday = new Date(day).getUTCDay()
      if (weekday === 0 || weekday === 6) weekends++
    }
    const amount = entry[key]
    if (amount == null) continue
    if (bin) bin[entry.direction] += amount
    if (entry.direction !== 'expense') continue
    accumulate(groups, parents.get(entry.categoryId) ?? '', amount)
    accumulate(dates, day, amount)
    const { key: alias, name } = lookup(entry.note)
    if (alias) accumulate(shops, alias, amount, name)
  }
  const elapsed = dayCount(range)
  const favorite = ranked(shops, 'count')[0]
  const ranking = ranked(groups)
  const prior = range.previous ? entries.filter(e => within(e, range.previous)) : []
  const previous = summarize(prior, currency)
  const comparable = previous?.expense > 0 && !previous.pending && !totals.pending && days.size > 0
  let increase
  if (comparable && !annual) {
    const baseline = new Map()
    for (const entry of prior) {
      if (entry.direction === 'expense') accumulate(baseline, parents.get(entry.categoryId) ?? '', entry[key])
    }
    for (const group of groups.values()) {
      const before = baseline.get(group.key)?.amount
      const extra = group.amount - before
      if (before > 0 && extra > (increase?.extra ?? 0)) increase = { id: group.key, extra }
    }
  }
  const report = {
    ...totals, range, currency, annual, bins, elapsed, count: current.length,
    recorded: new Set(current.map(e => e.at.slice(0, 10))).size,
    quiet: elapsed - days.size, peak: ranked(dates)[0], category: ranking[0], increase,
    ranking, expenseCount, weekends,
    frequent: favorite?.count >= 2 ? favorite : null,
    savings: totals.income && !totals.pending ? totals.net / totals.income : null,
    change: comparable ? (totals.expense - previous.expense) / previous.expense : null,
    forecast: !annual && days.size && elapsed >= 7 && range.last && range.end < range.last && !totals.pending
      ? Math.round(totals.expense * bins.length / elapsed) : null
  }
  if (detailed && days.size && !totals.pending) {
    report.details = insightDetails(report, current, comparable ? prior : [], parents, lookup, key)
  }
  return report
}

function insightDetails(report, current, prior, parents, lookup, key) {
  const expenses = entries => entries.filter(e => e.direction === 'expense').map(e => ({
    amount: e[key], date: e.at.slice(0, 10), category: parents.get(e.categoryId) ?? '', ...lookup(e.note)
  }))
  const now = expenses(current)
  const before = expenses(prior)
  function explain(filter = {}, date) {
    const sources = new Map()
    const compare = !date && before.length > 0
    function tally(rows, { start, end }, sign) {
      let count = 0
      let amount = 0
      for (const row of rows) {
        if ((date && row.date !== date) || (filter.category != null && row.category !== filter.category) ||
          (filter.shop != null && row.key !== filter.shop)) continue
        amount += row.amount
        count++
        // Within a category compare merchants. Within a merchant compare categories.
        const byShop = filter.category != null
        const id = byShop ? row.key : row.category
        const source = sources.get(id) ?? { amount: 0, ...filter, ...(byShop ? { shop: id, label: row.name } : { category: id }) }
        source.amount += sign * row.amount
        sources.set(id, source)
      }
      return { start, end, count, amount, average: count ? Math.round(amount / count) : null }
    }
    const period = tally(now, date ? { start: date, end: date } : report.range, 1)
    const previous = compare ? tally(before, report.range.previous, -1) : null
    const sign = previous && previous.amount > period.amount ? -1 : 1
    const drivers = [...sources.values()].filter(source => source.amount * sign > 0)
      .sort((a, b) => sign * (b.amount - a.amount)).slice(0, 3)
    return { filter, period, previous, drivers }
  }
  const category = explain({ category: report.category.key })
  return {
    overall: explain(), category,
    increase: report.increase && (report.increase.id === report.category.key ? category : explain({ category: report.increase.id })),
    frequent: report.frequent && explain({ shop: report.frequent.key, label: report.frequent.name }),
    peak: explain({}, report.peak.key)
  }
}

export function spendingInsights({ entries, categories, currency, month, features, range: custom, independent }, today) {
  entries = bookEntries(entries, independent)
  const range = custom ? { start: custom.start, end: custom.end } : reportPeriod(month, false, today)
  if (independent && custom?.payday) {
    // Compare an open cycle with the same number of days after the previous
    // payday. A closed cycle uses the full prior cycle, even around February.
    range.end = earlier(today, custom.end)
    const prior = payCycle(custom.start, custom.payday, -1)
    if (prior && range.end >= range.start) {
      const end = range.end === custom.end ? prior.end : earlier(prior.end, offsetDate(prior.start, dayCount(range) - 1))
      range.previous = { start: prior.start, end }
    }
  }
  const report = journal(entries, categories, currency, range, false, features.merchants, true)
  if (custom) return report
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
      if (!series.has(id)) series.set(id, months.map(() => ({ count: 0, amount: 0 })))
      const point = series.get(id)[index]
      point.amount += entry[key] ?? NaN
      point.count++
    }
    for (const [id, points] of series) {
      const [a, b, c] = points.map(point => point.amount)
      if (a > 0 && a < b && b < c) dropping.push({ id, difference: c - a, end: months[0] })
    }
    report.decline = dropping.sort((a, b) => b.difference - a.difference)[0]
    if (report.decline && report.details) {
      const category = report.decline.id
      const monthsData = series.get(category).map(({ count, amount }, index) => ({
        ...monthBounds(months[index]), count, amount, average: Math.round(amount / count)
      }))
      report.details.decline = { filter: { category }, monthsData, drivers: [] }
    }
  }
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
