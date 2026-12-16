import { offsetDate } from './core.mjs'
import { categoryName, directionLabel, formatDate, language, t } from './i18n.mjs'
import { displayMoney as money, masked } from './privacy.mjs'
import { categoryArt, escape, icoButton, icon, tabs } from './ui.mjs'

const pageSize = 31
const round = n => Math.round(n * 1000) / 1000

// Both series share one scale across every page of the selected period.
function trendPage(summary, range, currency, offset) {
  const count = (Date.parse(range.end) - Date.parse(range.start)) / 86400000 + 1
  const page = Math.max(0, Math.min(offset, Math.floor((count - 1) / pageSize)))
  const from = page * pageSize
  let peak = 0
  for (const day of summary.days.values()) peak = Math.max(peak, day.income, day.expense)
  const unit = peak ? 10 ** Math.max(0, Math.floor(Math.log10(peak / 3))) : 1
  const step = peak ? Math.ceil(peak / (3 * unit)) * unit : currency === 'JPY' ? 1000 : 10000
  const series = Array.from({ length: Math.min(count - from, pageSize) }, (_, i) => {
    const day = offsetDate(range.start, from + i)
    const { income, expense } = summary.days.get(day) ?? { income: 0, expense: 0 }
    return { day, income, expense, active: Boolean(income || expense) }
  })
  return { count, page, series, step }
}

// Horizontal tangents keep the outline between each pair of daily values.
// All coordinates and inline styles describe proportions only, including in privacy mode.
function area(series, key, top) {
  if (!series.some(day => day[key])) return ''
  const span = 1000 / series.length
  let y = round(100 * (1 - series[0][key] / top))
  let curve = `M0 ${y}H${round(span / 2)}`
  for (let i = 1; i < series.length; i++) {
    const mid = round(i * span)
    const next = round(100 * (1 - series[i][key] / top))
    curve += `C${mid} ${y} ${mid} ${next} ${round((i + .5) * span)} ${next}`
    y = next
  }
  curve += 'H1000'
  return `<g class="flow-${key}">
    <defs><linearGradient id="wash-${key}" x2="0%" y2="100%">
      <stop stop-color="currentColor" stop-opacity=".34"/>
      <stop offset="1" stop-color="currentColor" stop-opacity=".035"/>
    </linearGradient></defs>
    <path fill="url(#wash-${key})" d="${curve}V100H0Z"/>
    <path fill="none" stroke="currentColor" stroke-width="2.2" vector-effect="non-scaling-stroke" d="${curve}"/>
  </g>`
}

function dayInfo(bin, currency) {
  const date = formatDate(bin.day, 'short')
  const income = money(bin.income, currency)
  const expense = money(bin.expense, currency)
  const label = t('{0} 收入 {1}，支出 {2}', formatDate(bin.day), income, expense)
  return { date, income, expense, label }
}

function daySlot(bin, currency, top, selected) {
  const { date, income, expense, label } = dayInfo(bin, currency)
  const mark = key => bin[key] ? `<i class="flow-${key}" style="bottom:${round(100 * bin[key] / top)}%"></i>` : ''
  return `<button type="button" class="flow-slot" aria-label="${escape(label)}" tabindex="${selected ? 0 : -1}"
    data-date="${date}" data-income="${income}" data-expense="${expense}" data-start="${bin.day}" data-end="${bin.day}"
    ${bin.active ? 'data-action="drill-day"' : 'aria-disabled="true"'}>
    ${mark('income')}${mark('expense')}</button>`
}

function dayReadout(bin, currency) {
  const { date, income, expense } = dayInfo(bin, currency)
  return `<button class="flow-detail" type="button" data-action="drill-day" data-start="${bin.day}" data-end="${bin.day}"
    title="${escape(t('查看 {0} 的流水', formatDate(bin.day)))}">
    <span><small>${t('流水')}</small><strong class="flow-date">${date}</strong></span>
    <span><small class="flow-income">${t('收入')}</small><strong>${income}</strong></span>
    <span><small class="flow-expense">${t('支出')}</small><strong>${expense}</strong></span>
    ${icon('right', 15)}
  </button>`
}

export function trend(summary, range, currency, offset = 0) {
  const { count, page, series, step } = trendPage(summary, range, currency, offset)
  const top = step * 3
  const selected = series.findLast(bin => bin.active)
  const compact = new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: currency === 'JPY' ? 1 : 2 })
  const tick = value => masked ? '••' : compact.format(value / (currency === 'JPY' ? 1 : 100))
  const labels = series.filter((_, i) => i === 0 || i === series.length - 1 || series.length > 2 && i === Math.floor(series.length / 2))
  return `<section class="panel flow-report">
    <div class="panel-head"><div><h2>${t('收支走势')}</h2>
      <p>${t(selected ? '滑动查看每日收支，点日期查看流水' : '按日统计')}</p></div>
    ${count > pageSize ? `<div class="inline-actions">
      ${icoButton('trend-page', 'left', t('上一段日期'), `data-value="${page - 1}" ${page === 0 ? 'disabled' : ''}`)}
      ${icoButton('trend-page', 'right', t('下一段日期'), `data-value="${page + 1}" ${(page + 1) * pageSize >= count ? 'disabled' : ''}`)}
      </div>` : ''}</div>
    ${selected ? dayReadout(selected, currency) : ''}
    <div class="flow-body">
      <div class="flow-scale" aria-hidden="true">${[3, 2, 1, 0].map(n => `<span>${tick(step * n)}</span>`).join('')}</div>
      <div class="flow-plot">
        <svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none">
          ${area(series, 'income', top)}${area(series, 'expense', top)}
        </svg>
        ${selected ? `<div class="flow-days" role="group" aria-label="${t('按日统计')}">
          ${series.map(bin => daySlot(bin, currency, top, bin === selected)).join('')}</div>` :
          `<span class="flow-empty">${t('此期间暂无收支')}</span>`}
      </div>
      <div class="flow-labels">${labels.map(bin => `<span>${formatDate(bin.day, 'short')}</span>`).join('')}</div>
    </div>
  </section>`
}

function selectDay(slot) {
  if (slot.tabIndex === 0) return
  const group = slot.parentElement
  group.querySelector('[tabindex="0"]').tabIndex = -1
  slot.tabIndex = 0
  const detail = group.closest('.flow-report').querySelector('.flow-detail')
  const { start, date, income, expense } = slot.dataset
  detail.dataset.start = detail.dataset.end = start
  detail.disabled = !slot.dataset.action
  detail.title = t('查看 {0} 的流水', formatDate(start))
  const values = [date, income, expense]
  detail.querySelectorAll('strong').forEach((node, i) => { node.textContent = values[i] })
}

// A direct tap opens the entry list. Scrubbing selects a day without navigating,
// even if the browser sends a compatibility click after the swipe.
export function bindCharts(root) {
  let drag
  root.addEventListener('pointerdown', event => {
    const slot = event.target.closest('.flow-slot')
    drag = null
    if (!slot || !event.isPrimary) return
    drag = { id: event.pointerId, x: event.clientX, moved: false }
    selectDay(slot)
  })
  root.addEventListener('pointermove', event => {
    const group = event.target.closest('.flow-days')
    if (!group || !event.isPrimary) return
    if (drag?.id === event.pointerId && Math.abs(event.clientX - drag.x) >= 5) drag.moved = true
    // Touch pointers stay captured by the original slot as the user slides.
    const rect = group.getBoundingClientRect()
    const index = Math.floor((event.clientX - rect.left) / rect.width * group.childElementCount)
    selectDay(group.children[Math.max(0, Math.min(index, group.childElementCount - 1))])
  })
  root.addEventListener('click', event => {
    if (drag?.moved && event.detail && event.target.closest('.flow-days')) {
      event.preventDefault()
      event.stopPropagation()
    }
    drag = null
  })
  root.addEventListener('focusin', event => {
    if (event.target.matches('.flow-slot')) selectDay(event.target)
  })
  root.addEventListener('keydown', event => {
    const slot = event.target.closest('.flow-slot')
    if (!slot) return
    const next = {
      ArrowLeft: slot.previousElementSibling, ArrowRight: slot.nextElementSibling,
      Home: slot.parentElement.firstElementChild, End: slot.parentElement.lastElementChild
    }[event.key]
    if (next) {
      event.preventDefault()
      next.focus({ preventScroll: true })
    }
  })
}

// Only parent totals occupy the ring. A child contributes once to its parent,
// and is also listed as a percentage of the same overall total below.
function shares(entries, lookup, direction, currency) {
  const key = currency === 'JPY' ? 'yen' : 'yuan'
  const groups = new Map()
  let total = 0
  for (const entry of entries) {
    const amount = entry[key]
    if (entry.direction !== direction || !amount) continue
    const category = lookup.get(entry.categoryId)
    const id = category?.parentId ?? category?.id ?? ''
    const group = groups.get(id) ?? { id, amount: 0, children: new Map() }
    group.amount += amount
    total += amount
    if (category?.parentId) group.children.set(category.id, (group.children.get(category.id) ?? 0) + amount)
    groups.set(id, group)
  }
  return { total, ordered: [...groups.values()].sort((a, b) => b.amount - a.amount) }
}

// Inset each end by at most 8% of its arc so that even small categories are visible.
function arc(start, fraction) {
  const gap = Math.min(.0025, fraction * .08)
  const point = turns => {
    const a = turns * 2 * Math.PI
    return `${round(100 + Math.sin(a) * 73)} ${round(100 - Math.cos(a) * 73)}`
  }
  return `M${point(start + gap)}A73 73 0 ${fraction - 2 * gap > .5 ? 1 : 0} 1 ${point(start + fraction - gap)}`
}

function ring(groups, total, direction, currency) {
  let start = 0
  const segments = groups.map(({ id, amount, color, caption }) => {
    const attrs = `data-action="drill-category" data-value="${escape(id)}" style="--slice:${color}"`
    const title = `<title>${escape(caption)}</title>`
    if (groups.length === 1) return `<circle ${attrs} cx="100" cy="100" r="73">${title}</circle>`
    const path = arc(start, amount / total)
    start += amount / total
    return `<path ${attrs} d="${path}">${title}</path>`
  }).join('')
  const value = money(total, currency)
  const label = t(direction === 'income' ? '总收入' : '总支出')
  return `<div class="share-dial">
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="96" fill="none" stroke="var(--line-strong)" stroke-width="4" stroke-dasharray="1.5 8.553"/>
      <path d="M100 0v9m0 182v9M0 100h9m182 0h9" stroke="var(--muted)" stroke-width="1.5"/>
      <g class="share-arcs" fill="none">${segments}</g>
    </svg>
    <div><span>${label}</span><strong style="--digits:${value.length}">${value}</strong></div>
  </div>`
}

export function breakdown(entries, categories, direction, currency) {
  const lookup = new Map(categories.map(item => [item.id, item]))
  const { total, ordered } = shares(entries, lookup, direction, currency)
  const palette = ['var(--bar-out)', '#e5ac57', '#69b69c', '#aa8bdb', '#e68795', '#74b5d9']
  if (direction === 'income') palette.splice(0, 3, 'var(--bar-in)', '#e5ac57', 'var(--bar-out)')
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 })
  const groups = ordered.map((group, i) => ({
    ...group, color: palette[i] ?? `hsl(${i * 137 % 360} 55% 63%)`,
    caption: [categoryName(lookup.get(group.id)) || t('未分类'), money(group.amount, currency), percent.format(group.amount / total)].join(' · ')
  }))
  const row = (id, amount, child = false) => {
    const category = lookup.get(id)
    return `<button type="button" class="share-row${child ? ' subshare' : ''}" data-action="drill-category" data-value="${escape(id)}">
      ${child ? '<i aria-hidden="true"></i>' : categoryArt(category?.icon ?? 'tag', 17, category?.name)}
      <span class="share-title">${escape(categoryName(category) || t('未分类'))}</span>
      <strong>${money(amount, currency)}</strong>
      <small>${percent.format(amount / total)}</small>
    </button>`
  }
  const rows = groups.map(({ id, amount, color, children }) =>
    `<div class="share-family" style="--slice:${color}">${row(id, amount)}
      ${[...children].sort((a, b) => b[1] - a[1]).map(([key, value]) => row(key, value, true)).join('')}
    </div>`).join('')
  return `<section class="panel share-report">
    <div class="panel-head"><div><h2>${t('分类统计')}</h2><p>${t('按一级和二级分类')}</p></div>
      ${tabs('stats-direction', { expense: t('支出'), income: t('收入') }, direction)}</div>
    ${rows ? `<div class="share-body">${ring(groups, total, direction, currency)}<div class="share-list">${rows}</div></div>` :
      `<div class="share-empty">${icon('chart-pie', 34)}<span>${t('此期间暂无{0}分类数据', directionLabel(direction))}</span></div>`}
    </section>`
}
