import { currencies, dateTime, monthBounds, offsetDate } from './core.mjs'

export const emptyFeatures = () => ({ merchants: [], budgets: [], bills: [], goals: [], openings: [], templates: [] })
export const orderedTemplates = items => [...items].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
export function reorderTemplates(items, id, offset) {
  const sorted = orderedTemplates(items)
  const i = sorted.findIndex(item => item.id === id)
  if (i < 0 || ![-1, 1].includes(offset) || !sorted[i + offset]) return items
  const [item] = sorted.splice(i, 1)
  sorted.splice(i + offset, 0, item)
  return sorted.map((item, rank) => ({ ...item, rank }))
}
export const billCycles = ['weekly', 'monthly', 'yearly', 'once']
export const merchantKey = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export function findMerchantRule(rules, note, categories, direction) {
  const keys = [merchantKey(note), merchantKey(note?.split(/\s+[-–—]\s+/u)[0])].filter(Boolean)
  for (const key of new Set(keys)) {
    const matches = rules.filter(rule => [rule.name, ...rule.aliases].some(alias => merchantKey(alias) === key))
    const rule = matches.find(item => categories.find(category => category.id === item.categoryId)?.direction === direction)
      ?? matches.find(item => !item.categoryId) ?? matches[0]
    if (rule) {
      const category = categories.find(item => item.id === rule.categoryId)
      return { rule, note: rule.name || note, categoryId: category?.direction === direction ? category.id : null }
    }
  }
  return { note, categoryId: null }
}

const isDay = value => typeof value === 'string' && dateTime(value)?.slice(0, 10) === value
const validAmount = minor => Number.isSafeInteger(minor) && minor > 0 && minor <= 1e12
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value)
const text = (value, length) => typeof value === 'string' && value.length <= length

export function validFeature(list, item, categories) {
  if (!item || !validId(item.id)) return null
  const { id, categoryId, name, minor, currency } = item
  const direction = categories.get(categoryId)
  if (list === 'merchants') {
    if (!text(name, 120) || !Array.isArray(item.aliases) || !item.aliases.length || item.aliases.length > 24 ||
        item.aliases.some(alias => !text(alias, 500) || !merchantKey(alias)) || (categoryId !== null && !direction)) return null
    return { id, categoryId, name: name.trim(), aliases: item.aliases.map(alias => alias.trim()) }
  }
  if (list === 'openings') {
    const { start } = item
    return isDay(start) && ['JPY', 'CNY'].includes(currency) && id === start + '-' + currency &&
      Number.isSafeInteger(minor) && Math.abs(minor) <= 1e12 ? { id, start, currency, minor } : null
  }
  const variable = list === 'bills' && item.statements !== undefined
  if (variable) {
    const { statements } = item
    if (minor !== 0 || !item.independent || item.direction === 'income' || item.cycle !== 'monthly' ||
        item.next !== (categoryId ? item.start : null) || !statements || typeof statements !== 'object' || Array.isArray(statements) ||
        Object.entries(statements).some(([key, value]) => !isDay(key + '-01') || !(value === 0 || validAmount(value)))) return null
  } else if (!validAmount(minor)) return null
  if (list === 'templates') {
    const { note, rank, independent } = item
    if (!text(name, 60) || !name.trim() || !text(note, 500) || !Object.hasOwn(currencies, currency) ||
      !['income', 'expense'].includes(item.direction) || typeof independent !== 'boolean' ||
      (categoryId !== null && direction !== item.direction) || !Number.isSafeInteger(rank) || rank < 0) return null
    return { id, name: name.trim(), direction: item.direction, minor, currency, categoryId, independent, note: note.trim(), rank }
  }
  if (list === 'goals') {
    const { saved } = item
    if (!text(name, 60) || !name.trim() || !['JPY', 'CNY'].includes(currency) ||
        !(saved === 0 || validAmount(saved))) return null
    return { id, name: name.trim(), currency, minor, saved }
  }
  if (list === 'budgets') {
    return (categoryId === null || direction === 'expense') && ['JPY', 'CNY'].includes(currency) ? { id, categoryId, minor, currency } : null
  }
  if (list === 'bills') {
    const { start, next, cycle, anchor, sourceEntryId, direction: billDirection = 'expense', independent } = item
    if (!text(name, 120) || !name.trim() || !Object.hasOwn(currencies, currency) || !isDay(start) ||
        (next !== null && (!isDay(next) || next < start)) || !billCycles.includes(cycle) ||
        (cycle === 'once' && next !== null && next !== start) ||
        !['expense', 'income'].includes(billDirection) || (categoryId !== null && direction !== billDirection) ||
        (independent !== undefined && typeof independent !== 'boolean') ||
        (anchor !== undefined && (!isDay(anchor) || anchor > start)) ||
        (sourceEntryId !== undefined && !validId(sourceEntryId))) return null
    // Keep the original representation for daily expenses to avoid rewriting old schedules on sync.
    return { id, name: name.trim(), categoryId, currency, minor, start, next, cycle,
      ...(billDirection === 'income' ? { direction: billDirection } : {}), ...(independent ? { independent } : {}),
      ...(anchor ? { anchor } : {}), ...(sourceEntryId ? { sourceEntryId } : {}),
      ...(variable ? { statements: { ...item.statements } } : {}) }
  }
  return null
}

export function readFeatures(value, categories) {
  const result = emptyFeatures()
  if (!value) return result
  for (const list of Object.keys(result)) {
    if (!Array.isArray(value[list])) continue
    const items = new Map()
    for (const item of value[list]) {
      const valid = validFeature(list, item, categories)
      if (valid) items.set(valid.id, valid)
    }
    result[list] = [...items.values()]
  }
  return result
}

// A full backup can contain financial plans before the first transaction.
// Each list is optional and may only fill an empty local list.
export function pendingFeatureRestore(current, incoming, restoreCategory = id => id) {
  const features = { ...current }
  const result = { features }
  if (incoming.templates?.length) {
    result.templatesRestored = current.templates?.length ? 0 : incoming.templates.length
    if (result.templatesRestored) features.templates = incoming.templates.map(item =>
      ({ ...item, categoryId: restoreCategory(item.categoryId) }))
  }
  if (incoming.openings?.length) {
    result.openingsRestored = current.openings?.length ? 0 : incoming.openings.length
    if (result.openingsRestored) features.openings = incoming.openings
  }
  if (incoming.goals.length) {
    result.goalsRestored = !current.goals.length
    if (result.goalsRestored) features.goals = incoming.goals
  }
  const bills = incoming.bills.filter(bill => bill.next)
  if (bills.length) {
    result.billsRestored = current.bills.length ? 0 : bills.length
    if (result.billsRestored) {
      features.bills = bills.map(bill => {
        const categoryId = restoreCategory(bill.categoryId)
        return { ...bill, categoryId, ...(!categoryId && bill.statements ? { next: null } : {}) }
      })
    }
  }
  return result
}

// Clamp each boundary independently so paydays on the 29th–31st rebound after February.
export function payCycle(date, payday, offset = 0) {
  if (!isDay(date) || !Number.isInteger(payday) || payday < 1 || payday > 31 || !Number.isInteger(offset)) return null
  const [year, month] = date.split('-').map(Number)
  const boundary = n => {
    const first = new Date(Date.UTC(year, month - 1 + n, 1))
    if (first.getUTCFullYear() < 1900) return '1900-01-01'
    if (first.getUTCFullYear() > 9999) return null
    const ym = first.toISOString().slice(0, 7)
    return ym + '-' + String(Math.min(payday, Number(monthBounds(ym).end.slice(8)))).padStart(2, '0')
  }
  const n = (date < boundary(0) ? -1 : 0) + offset
  const start = boundary(n)
  const next = boundary(n + 1)
  const end = next ? offsetDate(next, -1) : '9999-12-31'
  return start && start <= end ? { start, end, payday } : null
}

export function nextBillDate(bill, due) {
  if (bill.cycle === 'once') return null
  if (bill.cycle === 'weekly') {
    const next = offsetDate(due, 7)
    return isDay(next) ? next : null
  }
  const anchor = bill.anchor ?? bill.start
  const month = bill.cycle === 'monthly'
    ? offsetDate(monthBounds(due.slice(0, 7)).end, 1).slice(0, 7)
    : String(Number(due.slice(0, 4)) + 1) + anchor.slice(4, 7)
  if (!/^\d{4}-\d{2}$/.test(month)) return null
  const last = monthBounds(month).end
  return month + '-' + (anchor.slice(8) < last.slice(8) ? anchor.slice(8) : last.slice(8))
}

export function nextFutureBillDate(sourceDay, today, cycle) {
  const schedule = { start: sourceDay, cycle }
  let next = nextBillDate(schedule, sourceDay)
  while (next && next <= today) next = nextBillDate(schedule, next)
  return next
}

export const billKey = (id, due) => 'recurring:' + id + ':' + due

export function firstUnpostedDate(bill, keys) {
  let date = bill.next
  while (date && keys.has(billKey(bill.id, date))) date = nextBillDate(bill, date)
  return date
}

// Independent plans can be settled early. Their due date identifies the
// occurrence even when the actual payment or deposit was in a prior month.
export function canPostBill(bill, due, entry, posted, today) {
  if (!bill || !due || (bill.direction ?? 'expense') !== entry.direction || firstUnpostedDate(bill, posted) !== due) return false
  if (!bill.independent) return due <= today
  return typeof entry.at === 'string' && dateTime(entry.at) === entry.at && entry.at.slice(0, 10) <= today
}

export function budgetUsage(entries, categories, budgets, month) {
  const inMonth = entries.filter(entry => entry.independent !== true && entry.direction === 'expense' && entry.at.startsWith(month + '-'))
  const parents = new Map(categories.map(item => [item.id, item.parentId]))
  return budgets.map(budget => {
    const key = budget.currency === 'CNY' ? 'yuan' : 'yen'
    let spent = 0
    let pending = 0
    for (const entry of inMonth) {
      if (budget.categoryId !== null && entry.categoryId !== budget.categoryId && parents.get(entry.categoryId) !== budget.categoryId) continue
      if (entry[key] == null) pending++
      else spent += entry[key]
    }
    return { ...budget, spent, pending, remaining: budget.minor - spent }
  })
}

// Divide in minor units, including today. Don't suggest spending unpriced money.
export function dailyAllowance(budget, month, today) {
  if (!budget || budget.categoryId !== null || budget.pending || month !== today.slice(0, 7)) return null
  const days = Number(monthBounds(month).end.slice(8)) - Number(today.slice(8)) + 1
  return { days, minor: Math.max(0, Math.floor(budget.remaining / days)) }
}

const csvCell = value => '"' + String(value ?? '').replaceAll('"', '""') + '"'
// Excel interprets formula-looking text even when the CSV cell is quoted.
const csvText = value => /^[\s\p{Cf}]*[=+\-@]/u.test(value.normalize('NFKC')) ? "'" + value : value
const decimal = (minor, currency) => minor == null ? '' : currency === 'JPY' ? String(minor) : (minor / 100).toFixed(2)

export function ledgerCsv(entries, headers, categoryLabel, directionLabel, accountLabel) {
  const rows = entries.map(entry => [
    entry.at.replace('T', ' '), directionLabel(entry.direction), entry.currency, decimal(entry.minor, entry.currency),
    csvText(categoryLabel(entry.categoryId)), csvText(entry.note), decimal(entry.yen, 'JPY'), decimal(entry.yuan, 'CNY'),
    ...(accountLabel ? [csvText(accountLabel(entry))] : [])
  ])
  return '\uFEFF' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}
