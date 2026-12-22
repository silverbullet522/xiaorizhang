import { currencies, offsetDate, summarize, within } from './core.mjs'
import { displayMoney as money, masked } from './privacy.mjs'
import { countries } from './seasons.mjs'
import { categoryName, formatDate, t } from './i18n.mjs'
import { categoryIconPaths, categoryIconTone } from './icons.mjs'

const paths = {
  tickets: '<path d="M2 6a1 1 0 0 1 1-1h18a1 1 0 0 1 1 1v4a2 2 0 1 0 0 4v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-4a2 2 0 1 0 0-4zM15 5v2m0 4v2m0 4v2M6 10h5m-5 4h3"/>',
  album: '<path d="M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14m-7-9 2-2 2 2m6 0h4m-4 3h3"/>',
  eye: '<path d="M2 12q10-16 20 0-10 16-20 0Z"/><circle cx="12" cy="12" r="3"/>',
  blind: '<path d="M3 3l18 18M9 5q7-2 13 7l-3 4M6 7l-4 5q6 9 13 7M10 10q-3 5 4 4"/>',
  prize: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  sparkle: '<path d="M10 3Q9 12 2 12q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6"/>',
  rain: '<path d="M6 15a4 4 0 0 1 0-8A6 6 0 0 1 18 8a4 4 0 0 1 0 7H6Zm2 3-1 3m6-3-1 3m6-3-1 3"/>',
  dusk: '<path d="M2 17h20M5 21h14M7 17a5 5 0 0 1 10 0M12 3v4M4 8l2 2m14-2-2 2"/>',
  system: '<rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8m-4-3v3"/>',
  night: '<path d="M20.8 14.2A9 9 0 0 1 9.8 3.2a9 9 0 1 0 11 11Z"/><path d="M17 3v6m-3-3h6"/>',
  landscape: '<path d="m2 19 7-12 5 8 3-5 5 9H2Zm4-7 3 1 2-2"/><circle cx="16.5" cy="5.5" r="2.5"/>',
  spring: '<path d="M12 7C6-1 2 7 7 10c-9 1-5 10 1 6-2 9 10 8 8 0 7 4 10-6 1-6 5-5-2-10-5-3Z"/><circle cx="12" cy="12" r="2"/>',
  summer: '<circle cx="12" cy="12" r="5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  autumn: '<path d="M12 22v-6l-6 2 1-3-5-5 4 1-1-5 5 5 2-9 2 9 5-5-1 5 4-1-5 5 1 3-6-2"/>',
  winter: '<path d="M12 2v20M9 4l3 3 3-3m-6 16 3-3 3 3M3 7l18 10M3 10l4.5-.5L6 5m12 14-1.5-4.5L21 14M3 17 21 7M3 14l4.5.5L6 19M18 5l-1.5 4.5 4.5.5"/>',
  notebook: '<path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H18a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7.5A2.5 2.5 0 0 1 5 18.5Z"/><path d="M2.5 8h4m-4 8h4"/><path class="cut" d="M9 3.5v17m3-12h5m-5 4h3"/>',
  report: '<path d="M3 20v-7h4v7zm7 0V4h4v16zm7 0V9h4v11z"/>',
  gear: '<path d="m10 2-.6 2.1L7 5.5 4.8 5l-2 3.5L4.4 10v4l-1.6 1.5 2 3.5 2.2-.5 2.4 1.4.6 2.1h4l.6-2.1 2.4-1.4 2.2.5 2-3.5-1.6-1.5v-4l1.6-1.5-2-3.5-2.2.5-2.4-1.4L14 2z"/><circle class="cut" cx="12" cy="12" r="3.5"/>',
  select: '<rect x="3.5" y="3.5" width="17" height="17" rx="5"/><path d="m8 12 3 3 5-6"/>',
  language: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18Z"/>',
  overview: '<rect x="3" y="3.5" width="7" height="7" rx="1.6"/><path d="m17.5 2 4.5 4.5-4.5 4.5L13 6.5z"/><rect x="14" y="14" width="7" height="7" rx="1.6"/><circle cx="6.5" cy="17.5" r="3.5"/>',
  orbit: '<ellipse transform="rotate(-19 12 12)" cx="12" cy="12" rx="11.6" ry="4.1" stroke-width="1.1"/><circle cx="12" cy="12" r="9" fill="currentColor" stroke="none"/><path d="M12 7.7v8.6M7.7 12h8.6" stroke="#fffdf6" stroke-width="1.6"/>',
  ledger: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  tag: '<path d="M3 11.5V5a2 2 0 0 1 2-2h6.5l9 9a1.6 1.6 0 0 1 0 2.3l-6.2 6.2a1.6 1.6 0 0 1-2.3 0z"/><path d="M7.5 7.5h.01" stroke-width="3"/>',
  upload: '<path d="M9 3h7l5 5v11a2 2 0 0 1-2 2H9M15 3v6h6M2 13h10m-4-4 4 4-4 4"/>',
  download: '<path d="M12 4v11m-4-4 4 4 4-4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  scan: '<path d="M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3m-8 0H5q-2 0-2-2v-3M6.5 9h11m-11 4h11m-11 4h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  settings: '<path d="M4 6h5m4 0h7M4 12h9m4 0h3M4 18h3m4 0h9"/><path d="M9 4v4m4 2v4m-6 2v4"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 2.6 8 7 10 4.4-2 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  calendar: '<rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v5m8-5v5M4 11h16"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  up: '<path d="m3 17 6-7 4 4 8-10m-6 0h6v6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  erase: '<path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9L3 12zM12 9l6 6m0-6-6 6"/>',
  trash: '<path d="M4 7h16m-10 4v5m4-5v5m-8-9 1 13h10l1-13m-8 0V4h4v3"/>',
  income: '<path d="M6 18 18 6M9 6h9v9"/>',
  expense: '<path d="M6 6l12 12m-9 0h9V9"/>',
  chart: '<path d="M4 19h16M7 16v-4m5 4V8m5 8V4"/>',
}

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
export const icon = (name, size = 19) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[name] ?? categoryIconPaths(name)}</svg>`
// Use the stored label for the artwork so the same card is recognizable in every language.
const cardFaces = new Map([
  ['PayPay卡', ['P', '#e3364e', 'red']], ['乐天卡', ['R', '#9e1740', 'red']],
  ['煤炉卡', ['M', '#2175bc', 'blue']], ['三井住友卡', ['SM', '#08715c', 'green']],
  ['JCB卡', ['J', '#244b99', 'blue']], ['EPOS卡', ['E', '#595674', 'purple']],
  ['永旺卡', ['A', '#962c93', 'purple']], ['d卡', ['d', '#bd2845', 'red']], ['au PAY卡', ['au', '#c9580a', 'orange']]
])

export function categoryArt(name, size = 22, label) {
  const card = name === 'credit-card' && cardFaces.get(label)
  if (card) {
    const [letters, color, tone] = card
    return `<span class="category-icon card-face" data-tone="${tone}">
      <svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 32 32">
        <rect x="1" y="5.5" width="30" height="21" rx="4" fill="${color}"/>
        <path d="M7 26.5Q19 23 31 10v12.5a4 4 0 0 1-4 4Z" fill="white" opacity=".14"/>
        <rect x="4.5" y="10" width="6.8" height="5" rx="1.3" fill="#ffe7a8"/>
        <path d="M5 20h2m2.5 0h2m2.5 0h2" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>
        <text x="27.5" y="16.5" text-anchor="end" font-size="${letters.length === 1 ? 10 : 8}" font-weight="800" fill="white">${letters}</text>
      </svg></span>`
  }
  return `<span class="category-icon" data-tone="${categoryIconTone(name, label)}">
    <svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${categoryIconPaths(name)}</svg></span>`
}
const landmarks = {
  japan: `
    <path d="M2 29C9 25 15 17 18 11c1-2 2-2 4-2h5c2 0 3 1 4 3 4 8 9 13 15 17Q36 33 24 31T2 29Z" fill="var(--mountain)"/>
    <path d="m14 20 5-8q1-1 3-1h5l7 10-7-4-3 5-2-6-4 4 1-3z" fill="#fff"/>`,
  hokkaido: `<g fill="#df4935">
      <path d="M16 2h2l1 8h-4zm-3 13h8c.5 6 4 11 9 15h-6q-7-10-14 0H4q8-7 9-15Zm2 6h4l-2-5z"/>
      <rect x="10" y="9" width="14" height="7" rx="1.5"/>
      <path fill="#fff4ce" d="M12 11h10v2H12Z"/>
      <path fill="var(--mountain)" d="M28 30l5-8h-3l6-10 6 10h-3l6 8Z"/>
      <path fill="#fff" d="M32 20l4-8 4 8-4-2Z"/>
    </g>`,
  china: `<g fill="var(--mountain)">
      <path d="M19 2l1.5 5Q30 14 33 11q-3 5-14 5T5 11q5 2 12.5-4Z"/>
      <path d="M11 14h3v5h10v-5h3v4q5 3 10 1-4 6-18 5T1 19q5 2 10-1Z"/>
      <path d="M9 23h4v5h12v-5h4v5l7 3H2l7-3zm8-7h4v4h-4zm0 8h4v5h-4z"/>
    </g>`,
  usa: `<g fill="none" stroke="var(--mountain)" stroke-linecap="round">
      <path stroke-width="2.2" d="M2 25q6-3 10-12Q23 30 31 6q7 11 15 11M2 28l44-8"/>
      <path stroke-width="3.1" d="M12 12v18m19-25v25m5-23v23"/>
      <path stroke-width="1.6" d="M31 10h5m-5 5h5m-5 5h5m-18-1v6m6-5v4m17-8v4"/>
    </g>`
}
export const landmark = country => `<svg aria-hidden="true" width="45" height="38" viewBox="0 0 48 40">
    <circle cx="33.5" cy="13.5" r="10.5" fill="var(--sunset)"/>
    ${landmarks[country]}
    <path d="M5 34q6-2 17 0t21 0" stroke="var(--mountain)" stroke-width="2.7" stroke-linecap="round" fill="none"/>
  </svg>`
export const brand = country => `<span class="brand">${landmark(country)}<span>${t('小日账')}</span></span>`
export const option = (value, label, selected) => `<option value="${escape(value)}"${String(value) === String(selected) ? ' selected' : ''}>${escape(label)}</option>`
export const currencyOptions = selected => Object.entries(currencies).map(([value, label]) => option(value, t(label), selected)).join('')
export const meterFill = (key, level, axis = 'x', className = '') => `<span class="meter-fill ${className}" data-meter="${escape(key)}"
  data-axis="${axis}" data-level="${level}" style="--meter-level:${level}" aria-hidden="true"></span>`
export const icoButton = (action, glyph, label, extra = '') => `<button type="button" class="icon-button" data-action="${action}" aria-label="${label}" title="${label}" ${extra}>${icon(glyph)}</button>`
export const button = (action, label, extra = '', glyph = '', className = '') => `<button type="button" class="button ${className}" data-action="${action}" ${extra}>${glyph ? icon(glyph, 17) : ''}${label}</button>`

export function tabs(action, values, active) {
  return `<div class="tabs">${Object.entries(values).map(([id, label]) => `<button type="button" class="tab" data-action="${action}" data-value="${id}" aria-pressed="${id === active}">${label}</button>`).join('')}</div>`
}

export const dayLabel = day => formatDate(day)

// Only separate the sign and currency for typography. Keep the formatted number intact.
export const amountMarkup = value => value.replace(/^([+−]?[¥$])/, '<span class="money-prefix">$1</span>')

export function periodDisplay(range, month) {
  const small = text => formatDate(text, 'short')
  const selected = range
    ? (range.start.slice(0, 4) === range.end.slice(0, 4) ? `${small(range.start)} ～ ${small(range.end)}` : `${formatDate(range.start)} ～ ${formatDate(range.end)}`)
    : formatDate(month, 'month')
  return `<div class="period">
    <button data-action="month-prev" type="button" aria-label="${t('上个月')}">${icon('left', 18)}</button>
    <button data-action="period" type="button" aria-label="${t('选择日期范围')}" aria-describedby="period-value"><span id="period-value"${range ? ' class="date-range"' : ''}>${selected}</span>${icon('down', 15)}</button>
    <button data-action="month-next" type="button" aria-label="${t('下个月')}">${icon('right', 18)}</button>
  </div>`
}

// The stub stays actionable even before the first month is complete.
export function ticketStub(country, number) {
  return `<button class="ticket-stub" type="button" data-action="album" data-value="tickets" aria-haspopup="dialog">
    <span class="stub-place">${landmark(country)}${t(countries[country].place)}</span>
    ${number ? `<span class="stub-id">№ ${number}</span>` : ''}
    <span class="stub-code" aria-hidden="true"></span>
    <span class="stub-link">${t('车票收藏册')}${icon('right', 13)}</span>
  </button>`
}

export function daySeal(country) {
  return `<span class="day-seal" aria-hidden="true">${landmark(country)}</span>`
}

export function budgetRoute(fraction) {
  return `<span class="budget-rail" aria-hidden="true" style="--used:${fraction}">
    <i></i><i></i><i></i>
    <svg viewBox="0 0 54 23" width="49" height="21" fill="none">
      <path d="M3 17h45" stroke="var(--ink-2)" stroke-width="2" stroke-linecap="round"/>
      <g fill="var(--ink-2)"><circle cx="10" cy="18" r="2.5"/><circle cx="23" cy="18" r="2.5"/><circle cx="39" cy="18" r="2.5"/></g>
      <path d="M5 5h29c6 0 10 3 16 10q2 2-2 2H4q-2 0-2-2V8q0-3 3-3" fill="var(--surface)" stroke="currentColor" stroke-width="1.4"/>
      <path fill="currentColor" d="M2.5 13h44l2.5 2.6H3zM5 7.6h5V11H5zm7 0h5V11h-5zm7 0h5V11h-5zm7 0h5V11h-5zM35 7q5 0 10 5h-7Z"/>
      <path d="M17 5l-4-3h10" stroke="currentColor" stroke-width="1.4"/>
      <path d="M46 14h2" stroke="#ffc455" stroke-width="1.7"/>
    </svg>
  </span>`
}

// Keep the week next to today's amount independent of the period being browsed.
export function spendingWeek(entries, today, currency, layer = '', independent = false) {
  const start = offsetDate(today, -6)
  const range = { start, end: today }
  const expenses = entries.filter(entry => entry.direction === 'expense' && within(entry, range))
  const { days, pending } = summarize(expenses, currency)
  const series = Array.from({ length: 7 }, (_, i) => {
    const day = offsetDate(start, i)
    const amount = days.get(day)?.expense ?? 0
    return { day, amount, label: t('{0} 支出 {1}', formatDate(day, 'short'), money(amount, currency)) }
  })
  const peak = Math.max(1, ...series.map(point => point.amount))
  const label = [t('近7天支出'), ...series.map(point => point.label)].join(' · ')
  const amount = money(series.at(-1).amount, currency)
  return `<div class="digest-today">${layer}
    <div class="today-total"><h2>${t(independent ? '今日独立支出' : '今日支出')}<time datetime="${today}">${formatDate(today, 'short')} · ${formatDate(today, 'weekday')}</time></h2>
      <button type="button" class="veil" data-action="privacy" aria-label="${masked ? t('显示金额') : amount + ' · ' + t('隐藏金额')}">
        <strong data-roll="today" style="--digits:${amount.length}">${masked ? amount : amountMarkup(amount)}</strong>${icon(masked ? 'blind' : 'eye', 16)}
      </button></div>
    <button type="button" class="spending-week" data-action="footprints" data-value="${today.slice(0, 7)}" aria-label="${t('记账足迹')} · ${escape(label)}">
      ${series.map(point => `<span class="week-day" title="${escape(point.label)}">
        <span class="week-bar">${meterFill('week:' + point.day, point.amount / peak, 'y')}</span>
        ${formatDate(point.day, 'weekdayNarrow')}</span>`).join('')}
    </button>
  </div>${pending ? `<p class="week-pending">${t('近7天支出')} · ${t('{0} 笔待换算', pending)}</p>` : ''}`
}

export function summaryCards(summary, currency, counts) {
  const flight = `<span class="report-flight" aria-hidden="true">
    <svg viewBox="0 0 142 58" fill="none">
      <path fill="#fff" opacity=".3" d="M14 20q4-4 9-3 4-8 12-5 3-4 10-3 7 1 9 7 9-1 12 4zm94 30q2-3 7-3 3-6 10-4 5-5 10 2 6 0 7 5z"/>
      <path d="M3 47c24 15 55-8 42-16-14-8-23 20 9 19 10 0 20-4 32-15" stroke="#fff" opacity=".84" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="3 5"/>
      <path d="M73 16 135 3 98 26z" fill="#fff"/>
      <path d="M98 26 135 3l-34 38z" fill="#9bccff"/>
      <path d="m101 41 5-13 10 5z" fill="#ffa374"/>
      <path d="M105 28 135 3l-12 34z" fill="#fff"/>
    </svg>
  </span>`
  const items = [
    ['net', t('净收支'), summary.net],
    ['expense', t('总支出'), summary.expense, t('{0} 笔支出', counts.expense)],
    ['income', t('总收入'), summary.income, t('{0} 笔收入', counts.income)]
  ]
  return `<section class="stat-board" aria-label="${t('收支汇总')}">${items.map(([cls, label, amount, caption]) => `<div class="stat-cell ${cls}">
    <span class="stat-label">${cls === 'net' ? '' : icon(cls, 16)}${label}</span>
    <button type="button" data-action="privacy" class="stat-value veil" title="${t(masked ? '显示金额' : '隐藏金额')}"><span data-roll="stat-${cls}">${amountMarkup(money(amount, currency))}</span>${cls === 'net' ? icon(masked ? 'blind' : 'eye', 16) : ''}</button>
    ${cls === 'net' ? flight : ''}
    ${caption ? `<span class="stat-note">${caption}</span>` : ''}
  </div>`).join('')}</section>`
}

const rowAmount = value => amountMarkup(value).replace(/(\.\d\d)$/, '<span class="money-decimals">$1</span>')

const shops = [
  [/セブン.?イレブン|7[ -]?eleven|7[ -]?11(?!\d)/i, '#14745e', '#ec8142'],
  [/ファミ(?:リー)?マ|family\s*mart|全家便利/i, '#2479b6', '#51b86b'],
  [/ローソン|lawson|罗森|羅森/i, '#3673bc', '#9cc8fa']
]

function merchantArt(note) {
  if (!note) return ''
  const key = note.normalize('NFKC')
  const badge = (color, art) => `<span class="category-icon merchant-art" style="color:${color}">
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">${art}</svg></span>`
  if (/スターバックス|スタバ|星巴克|starbucks/i.test(key)) return badge('#188464',
    '<path d="M5 7h14l-1.6 14H6.6zM4 4h16v2H4zm2-2h12v3H6z"/><circle cx="12" cy="13.5" r="4" fill="#fff"/><path d="M10 16q-2-5 5-5-1 6-5 5"/>')
  if (/マクドナルド|麦当劳|麥當勞|mc\s*donald/i.test(key)) return badge('#c94734',
    '<path d="M4 9h16l-2 12H6z"/><path stroke="#efb031" stroke-width="2.8" d="m6 11-2-8m6 8L9 1m5 10 1-9m3 9 2-7"/><path d="M9 15q3 4 6 0" stroke="#fff" stroke-width="2" fill="none"/>')
  const shop = shops.find(([pattern]) => pattern.test(key))
  return shop ? badge(shop[1], `<path d="M3 6h18v15H3z"/><path fill="#fff" d="M5 12h6v4H5zm8 0h5v9h-5zM2 7h20v3H2z"/><path fill="${shop[2]}" d="M2 3h20v4H2z"/>`) : ''
}

// `picked` is undefined outside selection mode, otherwise whether this row is selected.
export function transaction(entry, categories, reportCurrency, grouped = false, picked) {
  const category = categories.find(item => item.id === entry.categoryId)
  const parent = categories.find(item => item.id === category?.parentId)
  const selected = entry.direction === 'transfer' ? t('转账') : categoryName(category)
  const title = entry.note || selected || t('未分类')
  const tag = entry.direction === 'transfer' ? t('转账') : [categoryName(parent), categoryName(category)].filter(Boolean).join(' · ') || t('未分类')
  const time = entry.at.slice(11, 16)
  const when = grouped ? time : `${formatDate(entry.at.slice(0, 10), 'short')} ${time}`
  const detail = [when, entry.note ? tag : categoryName(parent)].filter(Boolean).join(' · ')
  const converted = entry[reportCurrency === 'JPY' ? 'yen' : 'yuan']
  const showConverted = (reportCurrency !== entry.currency || converted !== entry.minor) && entry.direction !== 'transfer'
  // The report currency is already shown in the page controls, so only foreign amounts need a code.
  const note = entry.currency !== reportCurrency || showConverted
    ? `<small>${entry.currency}${showConverted ? ` · ${converted == null ? t('待换算') : t('约 {0}', money(converted, reportCurrency))}` : ''}</small>`
    : ''
  const picking = picked !== undefined
  const id = escape(entry.id)
  const row = `<button type="button" class="transaction${picking ? ' picking' : ''}" data-action="${picking ? 'toggle-select' : 'edit'}" data-value="${id}"${picking ? ` aria-pressed="${picked}"` : ''}>
    ${picking ? `<span class="pick-mark" aria-hidden="true">${icon('check', 14)}</span>` : ''}
    ${(entry.direction === 'expense' && category?.icon !== 'credit-card' && merchantArt(entry.note)) ||
      categoryArt(category?.icon ?? (entry.direction === 'transfer' ? 'transfer' : 'tag'), 22, category?.name)}
    <span class="txn-body"><strong class="txn-title">${escape(title)}</strong><span class="txn-meta">${escape(detail)}</span></span>
    <span class="txn-value ${entry.direction === 'income' ? 'benefit' : entry.direction === 'transfer' ? 'transfer' : ''}">${rowAmount(({ income: '+', expense: '−', transfer: '' })[entry.direction] + money(entry.minor, entry.currency))}${note}</span></button>`
  return picking ? row : `<div class="transaction-swipe">${row}
    <button type="button" class="swipe-delete" data-action="delete-entry" data-value="${id}" inert>
      ${icon('trash', 17)}<span>${t('删除')}</span>
    </button></div>`
}

const blankBook = `<svg class="blank-book" aria-hidden="true" width="146" height="100" viewBox="0 0 146 100">
  <ellipse cx="73" cy="90" rx="56" ry="4" fill="var(--brand-soft)"/>
  <path d="M6 65q17-27 41-20 16-29 51-20 36 3 40 40l-12 12H17Z" fill="var(--brand-soft)"/>
  <path d="M20 27v10m-5-5h10m96 26v8m-4-4h8M77 12v5m-2.5-2.5h5"
    stroke="var(--sunset)" stroke-width="2.6" stroke-linecap="round"/>
  <g transform="rotate(-10 69 52)">
    <rect x="40" y="22" width="60" height="66" rx="6" fill="var(--mountain)"/>
    <rect x="40" y="18" width="57" height="66" rx="6" fill="var(--surface)" stroke="var(--mountain)" stroke-width="2.5"/>
    <path d="M36 31h8m-8 13h8m-8 13h8m-8 13h8" stroke="var(--mountain)" stroke-width="4" stroke-linecap="round"/>
    <path d="M60 18v17l5-4 5 4V18" fill="var(--sunset)"/>
    <path d="M55 45h27m-27 9h25m-25 9h16" stroke="var(--mountain)" opacity=".38" stroke-width="3" stroke-linecap="round"/>
  </g>
  <g transform="rotate(32 104 36)">
    <rect x="97" y="9" width="13" height="52" rx="4" fill="var(--sunset)"/>
    <path d="M97 21h13v41l-6.5 12L97 62Z" fill="#ffcf70"/>
    <path d="M104 22v39h6V22z" fill="#f69a46"/>
    <path d="M97 61h13l-6.5 13z" fill="#ffe7c4"/>
    <path d="M100 67h7l-3.5 7z" fill="var(--mountain)"/>
    <path d="M97 19h13" stroke="#ffecc6" stroke-width="4"/>
  </g>
</svg>`

export function emptyLedger(isFiltered, independent = false) {
  if (independent && !isFiltered) return `<div class="empty">${blankBook}
    <strong>${t('还没有独立收支')}</strong>
    <p>${t('房租、信用卡还款、工资等可以在这里单独记录。')}</p>
    ${button('add', t('记一笔'), '', 'plus', 'primary')}</div>`
  return `<div class="empty">${isFiltered ? icon('search', 32) : blankBook}
    <strong>${isFiltered ? t('没有符合条件的流水') : t('还没有流水')}</strong>
    <p>${isFiltered ? t('可调整日期、分类或搜索词。') : t('手动记一笔，或导入已有账单。')}</p>
    ${isFiltered ? '' : `<div class="inline-actions">${button('add', t('记一笔'), '', 'plus', 'primary')}${button('pick-import', t('导入账单'), '', 'upload')}</div>`}
  </div>`
}
