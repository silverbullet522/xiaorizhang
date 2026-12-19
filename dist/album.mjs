import { countries, currentSeason, landscape } from './seasons.mjs'
import { formatDate, categoryName, t } from './i18n.mjs'
import { escape, icon } from './ui.mjs'
import { displayMoney, masked } from './privacy.mjs'
import { journal, reportPeriod, shiftMonth } from './journal.mjs'
import { countryCodes, percent, postage } from './postcard.mjs'

export const monthSeason = month => currentSeason(new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1))
export const ticketNumber = (country, month) => countryCodes[country] + '·' + month.replace('-', '')

// Recompute the collection from the current ledger so imports, edits and deletions stay in sync.
export function albumMonths(entries, year, today) {
  const months = new Map()
  for (const entry of entries) {
    const date = entry.at.slice(0, 10)
    if (!date.startsWith(year + '-') || date > today) continue
    const month = date.slice(0, 7)
    if (!months.has(month)) {
      const season = monthSeason(month)
      months.set(month, { month, season, entries: [], days: new Set(), complete: month < today.slice(0, 7) })
    }
    const group = months.get(month)
    group.entries.push(entry)
    group.days.add(date)
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month))
}

const yearTab = mode => t(mode === 'year' ? '年度相册' : '车票收藏册')
const target = (mode, month, hidden) => `data-value="${mode}" data-month="${month}" data-hidden="${hidden ? 1 : 0}"`
const seasonTitle = theme => t(countries[theme.country].seasons[theme.season])
const hasCashFlow = group => group.entries.some(entry => entry.direction !== 'transfer')

function controls(mode, month, hidden, today) {
  const turn = delta => {
    const other = shiftMonth(month, delta)
    const enabled = other && other.slice(0, 4) <= today.slice(0, 4)
    return `<button type="button" class="icon-button" data-action="album" ${enabled ? target(mode, other, hidden) : 'disabled'}
      aria-label="${t(delta < 0 ? '上一年' : '下一年')}">${icon(delta < 0 ? 'left' : 'right')}</button>`
  }
  return `<div class="tabs">${['year', 'tickets'].map(tab =>
    `<button class="tab" type="button" data-action="album" aria-pressed="${tab === mode}" ${target(tab, month, hidden)}>${yearTab(tab)}</button>`).join('')}</div>
    <div class="journal-period">${turn(-12)}<strong>${month.slice(0, 4)}</strong>${turn(12)}</div>`
}

function ticket(group, theme, hidden) {
  const { month, days, entries } = group
  const number = ticketNumber(theme.country, month)
  const review = hasCashFlow(group)
  const tag = review ? 'button' : 'div'
  const action = review ? `type="button" data-action="album-review" ${target('month', month, hidden)}` : ''
  return `<${tag} class="souvenir" data-tint="${group.season}" ${action}>
    <span class="souvenir-trip">
      <span class="souvenir-banner">${formatDate(month, 'month')}${review ? icon('right', 15) : ''}</span>
      <strong>${t(countries[theme.country].place)}${icon('right', 16)}${seasonTitle(theme)}</strong>
      <span class="souvenir-log">${t('记账 {0} 天', days.size)} · ${t('流水 {0} 笔', entries.length)}</span>
      <span class="souvenir-serial">№ ${number}</span>
    </span>
    <span class="souvenir-stub">${postage(theme, month)}<span></span></span>
  </${tag}>`
}

function pageStats(annual, report, categories, months) {
  if (annual) {
    const active = months.reduce((best, item) => item.recorded > best.recorded ? item : best)
    const peak = months.reduce((best, item) => item.expense > best.expense ? item : best)
    return [
      [t('最常记账的月份'), formatDate(active.range.start, 'monthOnly')],
      [t('支出最高月'), peak.expense > 0 ? formatDate(peak.range.start, 'monthOnly') : '—']
    ]
  }
  return [
    [t('支出最多的分类'), report.category ? categoryName(categories.find(item => item.id === report.category.key)) || t('未分类') : '—'],
    [t('支出最高日'), report.peak ? formatDate(report.peak.key, 'short') : '—']
  ]
}

function photoPage(state, theme, report, months, hidden, selectedMonth) {
  const { annual, range, expense, income, net, recorded, count, currency, savings, pending } = report
  const month = range.start.slice(0, 7)
  const period = annual ? month.slice(0, 4) : month
  const title = annual ? period : formatDate(month, 'monthOnly')
  const stats = pageStats(annual, report, state.categories, months)
  const totals = [[t('总支出'), expense], [t('总收入'), income], [t('净收支'), net]]
    .map(([label, amount]) => [label, hidden ? '••••' : displayMoney(amount, currency)])
  const stacked = totals.some(([, value]) => value.length > 10)
  return `<article class="album-page" data-page="${period}" aria-label="${title}" ${annual ? '' : 'inert aria-hidden="true"'}>
    <div class="album-sheet">
      <div class="album-photo">
        <img src="${landscape(theme, theme.season)}" width="420" height="250" alt="${t(countries[theme.country].place)} · ${seasonTitle(theme)}">
        <div><h3>${title}</h3>${postage(theme, period)}</div>
      </div>
      <div class="album-headline"><strong>${t('记账 {0} 天', recorded)}</strong><span>${t('{0} 笔收支', count)} · ${currency}</span></div>
      <dl class="album-totals${stacked ? ' album-notes' : ''}">${totals.map(([key, value]) =>
        `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <dl class="album-notes">
        ${[...stats, [t('储蓄率'), savings == null ? '—' : percent(savings)]].map(([key, value]) =>
          `<div><dt>${key}</dt><dd>${escape(value)}</dd></div>`).join('')}
      </dl>
      ${pending ? `<p class="fine">${t('当前金额为已换算小计，{0} 笔待换算。', pending)}</p>` : ''}
      <button type="button" class="button" data-action="album-review" ${target(annual ? 'year' : 'month', selectedMonth || month, hidden)}>
        ${t(annual ? '查看年度账单' : '查看月度账单')}${icon('right', 16)}</button>
    </div>
  </article>`
}

function slidesMarkup(slides, title) {
  return `<div class="album-photos" tabindex="0" role="group" aria-label="${escape(title)}">${slides.join('')}</div>
    <div class="album-pager">
      <button type="button" class="icon-button" data-step="-1" aria-label="${t('上一页')}" disabled>${icon('left')}</button>
      <span>${t('左右滑动翻页')}<b aria-live="polite" aria-atomic="true">1 / ${slides.length}</b></span>
      <button type="button" class="icon-button" data-step="1" aria-label="${t('下一页')}">${icon('right')}</button>
    </div>`
}

function book(state, theme, today, month, groups, hidden) {
  const pages = groups.filter(hasCashFlow)
  if (!pages.length) return ''
  // Partition once to avoid scanning the entire ledger again for each page.
  const makeReport = (entries, key, annual) => journal(entries, state.categories, state.currency, reportPeriod(key, annual, today), annual)
  const reports = pages.map(group => makeReport(group.entries, group.month, false))
  const year = makeReport(pages.flatMap(group => group.entries), month, true)
  const slides = [photoPage(state, theme, year, reports, hidden, month),
    ...reports.map((report, i) => photoPage(state, { ...theme, season: pages[i].season }, report, null, hidden))]
  return slidesMarkup(slides, t('年度相册'))
}

// Clear both pixels and accessible labels before starting an asynchronous privacy change.
export function clearMagazine(container) {
  const current = container.querySelector('.album-page:not([inert])')
  if (current) container.dataset.page = current.dataset.page
  for (const preview of container.querySelectorAll('canvas')) preview.width = 0
  container.replaceChildren()
  container.setAttribute('aria-busy', 'true')
}

// Preview the exact pixels that will be exported, keeping the original PNG canvas
// separate so paging never affects the saved image.
export function bindMagazine(container, canvas, labels) {
  const pageHeight = canvas.height / labels.length
  const slides = labels.map((label, i) => `<article class="album-page" data-page="${i}"
    ${i ? 'inert aria-hidden="true"' : ''}><canvas role="img" aria-label="${escape(label)}"></canvas></article>`)
  container.innerHTML = `<div>${slidesMarkup(slides, t('账单明信片'))}</div>`
  const previews = [...container.querySelectorAll('canvas')]
  for (const [i, preview] of previews.entries()) {
    preview.width = 800
    preview.height = Math.round(pageHeight * preview.width / canvas.width)
    const ctx = preview.getContext('2d')
    if (!ctx) {
      // A memory-constrained browser can still display and save the long image.
      clearMagazine(container)
      container.hidden = true
      canvas.hidden = false
      return
    }
    ctx.drawImage(canvas, 0, pageHeight * i, canvas.width, pageHeight, 0, 0, preview.width, preview.height)
  }
  container.removeAttribute('aria-busy')
  bindAlbum(container, container.dataset.page, false)
}

function emptyAlbum(state, theme, mode, today, hidden) {
  let latest = ''
  for (const entry of state.entries) {
    const date = entry.at.slice(0, 10)
    if (date > today || date <= latest) continue
    if (mode === 'year' ? entry.direction !== 'transfer' : date.slice(0, 7) < today.slice(0, 7)) latest = date
  }
  return `<div class="album-empty">
    <img src="${landscape(theme, theme.season)}" alt="" width="420" height="250">
    <p>${mode === 'year' ? t('收支记录会按月装订成册。') : t('每个月结束后，有流水的月份会自动生成一张纪念车票。')}</p>
    ${latest ? `<button class="button" type="button" data-action="album" ${target(mode, latest.slice(0, 7), hidden)}>
      ${t('前往 {0} 年', latest.slice(0, 4))}${icon('right', 16)}</button>` : ''}
  </div>`
}

export function albumMarkup(state, theme, today, month, mode = 'year', hidden = masked) {
  hidden = hidden || masked
  const groups = albumMonths(state.entries, month.slice(0, 4), today)
  let content = ''
  if (mode === 'tickets') {
    const tickets = groups.filter(group => group.complete).reverse()
    if (tickets.length) content = `<p class="fine">${t('已有 {0} 张车票', tickets.length)} · ${t('每个月结束后，有流水的月份会自动生成一张纪念车票。')}</p>
      <div class="souvenir-book">${tickets.map(group => ticket(group, { ...theme, season: group.season }, hidden)).join('')}</div>`
  } else content = book(state, theme, today, month, groups, hidden)
  return `<div class="travel-album">${controls(mode, month, hidden, today)}${content || emptyAlbum(state, theme, mode, today, hidden)}</div>`
}

// Native scroll snapping keeps touch scrolling smooth and honors the operating system's inertia.
export function bindAlbum(dialog, bookmark, focus = true) {
  const track = dialog.querySelector('.album-photos')
  if (!track) {
    if (bookmark) {
      const ticket = dialog.querySelector(`.souvenir[data-month="${bookmark}"]`)
      if (ticket) {
        ticket.focus({ preventScroll: true })
        ticket.scrollIntoView({ block: 'nearest' })
      }
    }
    return
  }
  const pager = dialog.querySelector('.album-pager')
  const pages = [...track.children]
  const controls = pager.querySelectorAll('button')
  let index = 0
  function turn(next) {
    const page = pages[Math.max(0, Math.min(next, pages.length - 1))]
    track.scrollTo({ left: page.offsetLeft })
  }
  for (const button of controls) button.onclick = () => turn(index + Number(button.dataset.step))
  track.parentElement.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    if (event.key === 'Home') turn(0)
    else if (event.key === 'End') turn(pages.length - 1)
    else turn(index + (event.key === 'ArrowRight' ? 1 : -1))
  })
  track.addEventListener('scroll', () => {
    if (!track.clientWidth) return
    const next = Math.max(0, Math.min(pages.length - 1, Math.round(track.scrollLeft / track.clientWidth)))
    if (next === index) return
    const focused = track.ownerDocument.activeElement
    if (pages[index].contains(focused) || (next === 0 && focused === controls[0]) ||
      (next === pages.length - 1 && focused === controls[1])) track.focus({ preventScroll: true })
    pages[index].inert = true
    pages[index].ariaHidden = 'true'
    pages[next].inert = false
    pages[next].ariaHidden = null
    index = next
    controls[0].disabled = index === 0
    controls[1].disabled = index === pages.length - 1
    pager.querySelector('b').textContent = `${index + 1} / ${pages.length}`
  }, { passive: true })
  if (bookmark) {
    const page = pages.find(item => item.dataset.page === bookmark)
    if (page) track.scrollTo({ left: page.offsetLeft, behavior: 'instant' })
    if (focus) track.focus({ preventScroll: true })
  }
}
