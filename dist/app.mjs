import {
  appearanceKey, appearances, countries, countryKey, landscape, readTheme,
  saveAppearance, saveCountry, saveSeason, seasonKey, seasonMonths, phaseFor, nextPhaseBoundary
} from './seasons.mjs'
import {
  amountExpressionMinor, amountMinor, bookEntries, cardCategoryId, dateTime, defaults, directions, duplicatePreviews, importRows, monthBounds, moveToBook,
  offsetDate, planBackupRestore, restorePlanSignature, statementColumns, summarize, tokyoNow, withQuotes, within
} from './core.mjs'
import {
  addEntries, backupDocument, clearLedger, completeRates, deleteCategory, deleteEntries, deleteEntriesInRange, deleteEntry, readLedger, restoreLedger,
  deleteFeature, moveTemplate, postBill, saveCategory, saveCurrency, saveEntries, saveEntry, saveFeature, validateBackup
} from './storage.mjs'
import { masked, privacyKey, syncPrivacy, setPrivacy, displayMoney as money } from './privacy.mjs'
import { sceneLayer, chooseScenery, scenery, sceneryControls, sceneryKey, watchScenery, petCalico, calicoBadge, sceneMoves, mountLandscape } from './scene.mjs'
import { journal, merchantLookup, reportPeriod } from './journal.mjs'
import { paycheck } from './paycheck.mjs'
import { cardBillAt, firstCardDue } from './cashflow.mjs'
import { createCardManager } from './card-manager.mjs'
import { bindTemplatePress, createTemplates } from './templates.mjs'
import { payCycle } from './features.mjs'
import { payDetails, paycheckHero, paycheckReport, paycheckTicket, payRow } from './paycheck-ui.mjs'
import { journalPanel, goalPanel, goalCard, periodArrows, stampCalendar } from './journal-ui.mjs'
import { albumMarkup, bindAlbum, bindMagazine, clearMagazine, monthSeason, ticketNumber } from './album.mjs'
import { trend, breakdown, bindCharts } from './charts.mjs'
import { drawPostcard, postcardFile } from './postcard.mjs'
import { clearQuoteCache, loadQuotes, quotesFor } from './rates.mjs'
import {
  authorizeDrive, configureDrive, driveEvents, driveStatus, initializeDrive, pauseDrive, prepareGoogle, queueDriveSync, syncDriveNow
} from './drive-sync.mjs'
import { guessColumns, readFile } from './tables.mjs'
import {
  allowsMotion, animateCategory, animateDeletion, deletionPosition, deletionScroll, entryPosition, entryScroll,
  playMotion, readAmounts, rollAmounts, readMeters, remainingDeletionHeight, transitionMeters, stampSaved
} from './motion.mjs'
import { billCycles, billKey, budgetUsage, dailyAllowance, emptyFeatures, findMerchantRule, firstUnpostedDate, ledgerCsv, nextFutureBillDate, pendingFeatureRestore } from './features.mjs'
import { categoryName, directionLabel, formatDate, initializeLanguage, language, languageOptions, saveLanguage, t } from './i18n.mjs'
import { iconAliases, iconChoices, iconNames } from './icons.mjs'
import { createCategorySuggester, likelyDuplicate, parseScreenText, screenTextLimit, suggestCategory } from './screen.mjs'
import {
  amountMarkup, brand, button, categoryArt, currencyOptions, dayLabel, emptyLedger, escape, icoButton, icon,
  landmark, meterFill, option, periodDisplay, spendingWeek, summaryCards, tabs, transaction, ticketStub, budgetRoute, daySeal
} from './ui.mjs'

const byId = id => document.getElementById(id)
const main = byId('main')
const frame = byId('frame')
const dialog = byId('dialog')
const state = {
  entries: [], categories: [], features: emptyFeatures(), currency: 'JPY', view: 'home', month: tokyoNow().slice(0, 7),
  independent: false, range: null, ledgerDay: null, ledgerDirection: 'all', ledgerCategory: null, ledgerLimit: 60,
  statsDirection: 'expense', categoryDirection: 'expense', trendPage: 0,
  selecting: false, selected: new Set(), ledgerQuery: '', searchAll: false, ledgerSearchOpen: false, ledgerCategoriesOpen: false, budgetExpanded: false
}
const viewNames = { home: ['账本', 'notebook'], overview: ['报表', 'report'], categories: ['分类', 'overview'], settings: ['设置', 'gear'] }
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
const phone = standalone || matchMedia('(pointer: coarse)').matches
let importState
let hiddenAt = 0
let pasteTimer
let bulk
let pendingBackup
let noticeTimer
let ratesTask
let offlineReady = Boolean(navigator.serviceWorker?.controller)
let swipedRow = null
let entrySwipe = null
let ticketSwipe = null
let ignoreSwipeClick = false

function toast(message, success = false) {
  clearTimeout(noticeTimer)
  const notice = byId('notice')
  notice.textContent = message
  notice.classList.toggle('has-feedback', success)
  if (success) {
    notice.insertAdjacentHTML('afterbegin', icon('check', 18))
    playMotion(notice.firstElementChild, [{ opacity: .2, transform: 'scale(.68)' }, { opacity: 1, transform: 'scale(1)' }], 190)
  }
  noticeTimer = setTimeout(() => { notice.textContent = '' }, 3200)
}

function bookToast(message, independent, entry) {
  toast(message, true)
  const date = entry?.at.slice(0, 10) ?? ''
  byId('notice').insertAdjacentHTML('beforeend',
    `<button type="button" data-action="view-book" data-date="${date}" data-value="${independent ? 'separate' : 'daily'}">${t('查看')}</button>`)
}

function formError(message) {
  const error = dialog.querySelector('.form-error')
  if (error) error.textContent = message
  else toast(message)
}

const paydayKey = 'hiba-payday'
let payday = 0
try {
  const day = Number(localStorage.getItem(paydayKey))
  if (Number.isInteger(day) && day >= 1 && day <= 31) payday = day
} catch { /* unavailable device preferences */ }
let dailyPeriod
function period() { return state.range ?? monthBounds(state.month) }
function selectPeriodFor(date, day = state.independent ? payday : 0) {
  state.range = day ? payCycle(date, day) : null
  state.month = (state.range?.start ?? date).slice(0, 7)
}
const currentEntries = () => bookEntries(state.entries, state.independent)
const bookLabel = independent => t(independent ? '独立收支' : '日常收支')
const bookTitle = title => state.independent ? t('独立收支 · {0}', title) : title
const byName = (a, b) => categoryName(a).localeCompare(categoryName(b), language)
const parentOrder = ['food', 'travel', 'shopping', 'home', 'living', 'comm', 'fun', 'health', 'beauty', 'learn',
  'social', 'family', 'pet', 'car', cardCategoryId, 'misc', 'salary', 'extra', 'invest']
const cardOrder = defaults.filter(item => item.parentId === cardCategoryId).map(item => item.id)
const orderOf = (order, item) => {
  const index = order.indexOf(item.presetId ?? item.id)
  return index < 0 ? order.length : index
}
const priority = item => state.independent && (item.presetId ?? item.id) === cardCategoryId ? -1 : orderOf(parentOrder, item)
const topCategories = direction => state.categories.filter(item => item.direction === direction && item.parentId === null)
  .sort((a, b) => priority(a) - priority(b) || byName(a, b))
const children = id => id ? state.categories.filter(item => item.parentId === id)
  .sort((a, b) => orderOf(cardOrder, a) - orderOf(cardOrder, b) || byName(a, b)) : []
const categoryTile = (item, active, action, disclosure = '') => `<button type="button" class="entry-cat" aria-pressed="${active}"${disclosure} data-action="${action}" data-value="${escape(item.id)}">
    ${categoryArt(item.icon, 27, item.name)}<span>${escape(categoryName(item))}</span></button>`

const offlineDescription = () => offlineReady ? t('应用已准备就绪，可离线记账。') : t('首次联网打开时会准备离线应用。')

function navLink(view) {
  const [label, glyph] = viewNames[view]
  const active = state.view === view ? 'aria-current="page"' : ''
  return `<button class="nav-link" data-action="navigate" data-value="${view}" ${active} type="button">${icon(glyph, 24)}${t(label)}</button>`
}

const root = document.documentElement
const darkMode = matchMedia('(prefers-color-scheme: dark)')
let calendarTimer
let dateLastSeen
let theme

function seasonName(season) {
  return t(countries[theme.country].seasons[season])
}

function seasonLabel() {
  const name = seasonName(theme.season)
  const selection = theme.mode === 'auto' ? t('自动 · {0}', name) : name
  return `${t(countries[theme.country].name)} · ${selection}`
}

function seasonControl() {
  return `${icon(theme.season, 18)}<span>${seasonName(theme.season)}</span>${icon('down', 14)}
    <span id="current-season" class="sr-only">${seasonLabel()}</span>`
}

function applyTheme() {
  const previousCountry = theme?.country
  theme = readTheme(darkMode.matches)
  root.dataset.country = theme.country
  root.dataset.season = theme.season
  root.dataset.light = theme.night ? 'night' : 'day'
  root.dataset.phase = phaseFor(theme)
  const prefs = scenery()
  const moving = sceneMoves(prefs.motion, allowsMotion.matches)
  root.dataset.scenery = moving ? 'moving' : 'still'
  root.style.setProperty('--still-landscape', `url("${landscape(theme, theme.season)}")`)
  root.style.setProperty('--landscape', `url("${landscape(theme, theme.season, moving)}")`)
  const sky = getComputedStyle(root).getPropertyValue('--sky').trim()
  document.querySelector('meta[name="theme-color"]').content = sky
  const logo = byId('topbar').querySelector('.brand')
  if (logo && previousCountry !== theme.country) logo.outerHTML = brand(theme.country)
  const control = byId('season-control')
  if (control) control.innerHTML = seasonControl()
  const label = byId('season-label')
  if (label) label.textContent = seasonLabel()
  if (previousCountry !== theme.country) {
    const stub = main.querySelector('.ticket-stub')
    if (stub) stub.outerHTML = ticketStub(theme.country, state.range ? '' : ticketNumber(theme.country, state.month))
    const seal = main.querySelector('.day-seal')
    if (seal) seal.outerHTML = daySeal(theme.country)
  }
  const layer = main.querySelector('.scene-layer')
  if (layer) {
    layer.outerHTML = sceneLayer(prefs, theme)
    mountLandscape(main, theme)
  }
  for (const image of main.querySelectorAll('.goal-card img, .story-cover img')) image.src = landscape(theme, theme.season)
  if (dialog.open && byId('theme-options')) updateThemeOptions()
  if (dialog.open && byId('scenery-options')) {
    byId('scenery-options').outerHTML = sceneryControls(theme, prefs)
    mountLandscape(dialog, theme)
  }
}

// The scenery follows the device, but the ledger rolls over at midnight in Tokyo.
function refreshCalendar() {
  clearTimeout(calendarTimer)
  const now = new Date()
  const today = tokyoNow(now).slice(0, 10)
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const tokyoMidnight = Date.parse(`${offsetDate(today, 1)}T00:00:00+09:00`)
  calendarTimer = setTimeout(refreshCalendar, Math.min(midnight, tokyoMidnight, nextPhaseBoundary(now)) - now)
  if (state.range?.payday && today > state.range.end && dateLastSeen && dateLastSeen <= state.range.end && dateLastSeen >= state.range.start) {
    selectPeriodFor(today)
    clearDrill()
  }
  dateLastSeen = today
  applyTheme()
  const date = main.querySelector('.today-total time')
  const insights = main.querySelector('.insights')
  if ((date && date.dateTime !== today) || (insights && insights.dataset.today !== today)) {
    render()
    refreshRates().catch(handleError)
  }
}

function updateThemeOptions() {
  const active = { 'choose-country': theme.country, 'choose-appearance': theme.appearance, 'choose-season': theme.mode }
  for (const button of byId('theme-options').querySelectorAll('button[data-value]')) {
    const { action, value } = button.dataset
    button.setAttribute('aria-pressed', String(active[action] === value))
    const image = button.querySelector('img')
    if (image) {
      image.src = landscape(theme, value)
      button.querySelector('.season-title').textContent = seasonName(value)
    }
  }
  byId('calendar-season').textContent = seasonName(theme.calendar)
}

function openSeasons() {
  const choice = (value, content) => `<button type="button" data-action="choose-season" data-value="${value}">
    ${content}<span class="season-check">${icon('check', 15)}</span></button>`
  openDialog(t('四季主题'), `<div id="theme-options">
    <div class="country-options" role="group" aria-label="${t('风景目的地')}">
      ${Object.entries(countries).map(([key, country]) => `<button type="button" data-action="choose-country" data-value="${key}">
        ${landmark(key)}<span>${t(country.name)}<small>${t(country.place)}</small></span></button>`).join('')}
    </div>
    <div class="appearance-options" role="group" aria-label="${t('外观')}">
      ${Object.entries(appearances).map(([key, label]) => `<button type="button" data-action="choose-appearance" data-value="${key}">
        ${icon(({ system: 'system', clock: 'calendar', dawn: 'dusk', day: 'summer', sunset: 'dusk', blue: 'night', night: 'night' })[key], 17)}${t(label)}</button>`).join('')}
    </div>
    <div id="season-picker">
      ${choice('auto', `${icon('calendar', 20)}<span>${t('按系统日期自动切换')}</span><small id="calendar-season"></small>`)}
      ${Object.entries(seasonMonths).map(([key, months]) => choice(key, `
        <img alt="" width="420" height="250">
        <span class="season-name">${icon(key, 18)}<span class="season-title"></span><small>${t(months)}</small></span>`)).join('')}
    </div>
    ${button('scenery', t('天气与彩蛋'), '', 'sparkle', 'subtle')}
  </div>${errorPlaceholder}`)
  updateThemeOptions()
}

function openScenery() {
  openDialog(t('天气与彩蛋'), sceneryControls(theme, scenery()) + errorPlaceholder)
  mountLandscape(dialog, theme)
}

function openStamps(month) {
  openDialog(bookTitle(t('记账足迹')), stampCalendar(currentEntries(), month, todayTokyo(), theme))
}

function openAlbum(month, mode, hidden, bookmark) {
  openDialog(bookTitle(t('旅行手账')), albumMarkup({ ...state, entries: currentEntries() }, theme, todayTokyo(), month, mode, hidden))
  bindAlbum(dialog, bookmark)
}

// A postcard opened from a specific album page keeps that month's season.
function openReview(month, annual, hidden = masked, source) {
  const cover = source && !annual ? { ...theme, season: monthSeason(month) } : theme
  const report = journal(currentEntries(), state.categories, state.currency, reportPeriod(month, annual, todayTokyo()), annual, state.features.merchants)
  report.independent = state.independent
  const labels = { month: t('月度账单'), year: t('年度账单') }
  openDialog(bookTitle(t('账单明信片')), `<div class="review" data-month="${month}" data-mode="${annual ? 'year' : 'month'}">
    ${tabs('review-mode', labels, annual ? 'year' : 'month')}
    ${periodArrows(month, annual, 'review-shift')}
    ${report.count ? `<canvas role="img" class="postcard" hidden></canvas><div class="magazine" aria-busy="true"></div>` :
      `<div class="unused-card"><img src="${landscape(cover, cover.season)}" alt=""><p>${t('此期间暂无收支')}</p></div>`}
    ${errorPlaceholder}
    <div class="review-footer">
      <label><input type="checkbox" id="review-hide" ${hidden || masked ? 'checked' : ''} ${masked ? 'disabled' : ''}>${t('隐藏金额和备注')}</label>
      ${button('save-card', t('保存长图'), 'disabled', 'download', 'primary')}
    </div>
  </div>`)
  if (source) {
    const title = source.mode === 'tickets' ? '车票收藏册' : '年度相册'
    const header = dialog.querySelector('.dialog-top')
    header.insertAdjacentHTML('afterbegin', icoButton('album-back', 'left', t(title)))
    const review = dialog.querySelector('.review')
    reviewSources.set(review, source)
  }
  if (report.count) {
    byId('review-hide').onchange = () => paintReview(report, cover)
    paintReview(report, cover)
  } else byId('review-hide').disabled = true
}

// Finish encoding before the tap so native sharing still has user activation on iOS.
const reviewSources = new WeakMap()
const postcardFiles = new WeakMap()
dialog.addEventListener('close', () => {
  // Release the full-resolution bitmap and its encoded copy on memory-limited devices.
  if (!dialog.open) dialog.querySelector('.review')?.remove()
})

async function paintReview(report, cover) {
  const panel = dialog.querySelector('.review')
  const hidden = byId('review-hide').checked || masked
  const control = panel.querySelector('[data-action="save-card"]')
  const old = panel.querySelector('canvas')
  if (!old) return
  const magazine = panel.querySelector('.magazine')
  clearMagazine(magazine)
  magazine.hidden = false
  // Replace immediately so changing privacy cannot export the previous drawing.
  const canvas = old.cloneNode(false)
  canvas.hidden = true
  canvas.removeAttribute('aria-label')
  old.replaceWith(canvas)
  old.width = 0
  control.disabled = true
  control.setAttribute('aria-busy', 'true')
  control.textContent = t('生成中…')
  formError('')
  try {
    const labels = await drawPostcard(canvas, report, state.categories, cover, hidden)
    if (!canvas.isConnected) return
    bindMagazine(magazine, canvas, labels)
    const period = report.range.start.slice(0, report.annual ? 4 : 7)
    const file = await postcardFile(canvas, report.independent ? period + '-separate' : period)
    if (!canvas.isConnected) return
    postcardFiles.set(canvas, file)
    control.disabled = false
  } catch {
    if (canvas.isConnected) {
      if (!magazine.childElementCount) magazine.hidden = true
      formError(t('明信片生成失败，请重新打开账单。'))
    }
  } finally {
    if (canvas.isConnected) {
      control.removeAttribute('aria-busy')
      control.innerHTML = icon('download', 17) + t('保存长图')
    }
  }
}

async function saveCard(_, control) {
  const canvas = control.closest('.review').querySelector('canvas')
  const file = postcardFiles.get(canvas)
  if (!file || !dialog.open) return
  control.disabled = true
  try {
    await shareOrDownload(file, t('账单明信片'), t('长图已生成'))
  } finally {
    if (canvas.isConnected) control.disabled = false
  }
}

function togglePrivacy() {
  setPrivacy(!masked)
  render()
  toast(t(masked ? '金额已隐藏' : '金额已显示'))
}

function goalForm(item) {
  const currency = item?.currency ?? state.currency
  const number = (name, label, value) => field(t(label),
    `<input name="${name}" inputmode="decimal" maxlength="24" required value="${value == null ? '' : amountText(value, currency)}">`)
  openDialog(t('储蓄目标'), `<form id="feature-form" class="form-grid" data-list="goals" data-id="${item?.id ?? ''}">
    ${field(t('目标名称'), `<input name="name" maxlength="60" value="${escape(item?.name)}" required>`)}
    ${selectField(t('币种'), 'currency', ['JPY', 'CNY'].map(code => option(code, code, currency)).join(''))}
    <div class="form-pair">${number('amount', '目标金额', item?.minor)}${number('saved', '已存金额', item?.saved ?? 0)}</div>
    <p class="fine">${t('手动更新已存金额，不影响收支和预算。')}</p>
    ${errorPlaceholder}<div class="form-footer">
      ${item ? button('remove-feature', t('删除'), '', 'trash', 'danger leading') : ''}
      ${button('manage-feature', t('返回'), 'data-value="goals"')}${submitButton(t('保存'))}</div></form>`)
}

function ledgerStatusText() {
  if (!navigator.onLine) return t('离线模式')
  return offlineReady ? t('本机账本 · 可离线使用') : t('本机账本')
}

function chrome() {
  byId('workspace').dataset.view = state.view
  const title = t(viewNames[state.view][0])
  byId('topbar').innerHTML = `<div class="topbar-inner">
    <div class="identity">${brand(theme.country)}<h1>${title}</h1></div>
    <nav class="desktop-nav" aria-label="${t('主要导航')}">${Object.keys(viewNames).map(navLink).join('')}</nav>
    <div class="top-actions"><button id="season-control" type="button" data-action="seasons" aria-haspopup="dialog"
      aria-label="${t('四季主题')}" aria-describedby="current-season" title="${t('四季主题')}">${seasonControl()}</button>${icoButton('screen-paste', 'scan', t('粘贴屏幕账单'))}
    ${icoButton('pick-import', 'upload', t('导入账单'))}
    <span class="desktop-add">${button('add', t('记一笔'), `title="${t('记一笔')}"`, 'plus', 'primary')}</span></div></div>`
  byId('page-tools').innerHTML = state.view === 'home' ? '' : pageControls()
  const ledgerStatus = byId('ledger-status')
  if (ledgerStatus) ledgerStatus.textContent = ledgerStatusText()
  const mobileNav = byId('mobile-nav')
  // Keep the buttons mounted so their active color and icon can transition.
  if (mobileNav.dataset.language !== language) {
    mobileNav.innerHTML = `${navLink('home')}${navLink('overview')}
      <button class="mobile-add" type="button" data-action="add" aria-label="${t('记一笔')}" aria-description="${t('长按打开常用记账')}">${icon('orbit', 64)}</button>
      ${navLink('categories')}${navLink('settings')}`
    mobileNav.dataset.language = language
  }
  mobileNav.style.setProperty('--active-slot', ['home', 'overview', 'add', 'categories', 'settings'].indexOf(state.view))
  for (const link of mobileNav.querySelectorAll('.nav-link')) {
    if (link.dataset.value === state.view) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  const offline = byId('settings-offline')
  if (offline) offline.textContent = offlineDescription()
}

function bookSwitcher() {
  return `<div class="book-switch" role="group" aria-label="${t('收支归属')}">
    ${[false, true].map(separate => `<button type="button" data-action="switch-book" data-value="${separate ? 'separate' : 'daily'}"
      aria-pressed="${state.independent === separate}">${icon(separate ? 'wallet' : 'notebook', 17)}${bookLabel(separate)}</button>`).join('')}
  </div>`
}

function bookChoice(independent) {
  return `<fieldset class="book-choice"><legend class="sr-only">${t('收支归属')}</legend>
    ${[false, true].map(separate => `<label><input class="sr-only" type="radio" name="book" value="${separate ? 'separate' : 'daily'}"
      ${independent === separate ? 'checked' : ''}><span>${bookLabel(separate)}</span></label>`).join('')}
  </fieldset>`
}

function pageControls() {
  if (state.view === 'settings') return ''
  if (state.view === 'categories') return `<div class="filter-actions">
    ${tabs('category-direction', { expense: t('支出'), income: t('收入') }, state.categoryDirection)}
    ${button('category-new', t('新增一级分类'), '', 'plus', 'primary')}</div>`
  return `<div class="filter-actions">${periodDisplay(state.range, state.month)}${tabs('currency', { JPY: 'JPY', CNY: 'CNY' }, state.currency)}</div>${bookSwitcher()}`
}

const separateShortcuts = [
  { id: 'salary', kind: 'salary', label: '工资', icon: 'wallet', direction: 'income' },
  { id: 'home-0', kind: 'rent', label: '房租', icon: 'key-round', direction: 'expense' },
  { id: cardCategoryId, kind: 'card', label: '信用卡还款', icon: 'credit-card', direction: 'expense' }
]

const openingFor = () => state.features.openings.find(item => item.currency === state.currency && item.start === period().start)
const currentPaycheck = () => paycheck(state, period(), todayTokyo(), quotesFor, openingFor()?.minor ?? null)
function planDay() {
  const today = todayTokyo()
  const { start, end } = period()
  return today >= start && today <= end ? today : start
}
function payPeriod() {
  if (!state.range) return formatDate(state.month, 'month')
  const { start, end } = state.range
  const format = start.slice(0, 4) === end.slice(0, 4) ? 'short' : 'numeric'
  return [start, end].map(day => formatDate(day, format)).join(' – ')
}

function independentPanel(plan) {
  const pending = plan.items.filter(item => item.planned)
  const next = pending[0]
  return `<section class="panel separate-panel" aria-label="${t('快速记账')}">
    <div class="separate-heading">
      <button class="plain" type="button" data-action="pay-details">${icon('calendar', 16)}
        ${next ? t('待收待付 {0} 笔', pending.length) : t('暂无待收待付')}${icon('right', 14)}</button>
      ${button('add-plan', t('添加计划'), '', 'plus', 'subtle')}</div>
    ${next ? payRow(next, todayTokyo(), state.currency) : ''}
    <div class="pay-tools">
      ${button('period', state.range?.payday ? t('每月 {0} 日发薪', payday) : t('发薪周期'), '', 'calendar', 'subtle')}
      ${button('card-manager', t('信用卡管理'), '', 'credit-card', 'subtle')}
    </div>
    <div class="separate-shortcuts">${separateShortcuts.map(item =>
      `<button type="button" data-action="separate-add" data-value="${item.id}">${icon(item.icon, 17)}${t(item.label)}</button>`).join('')}</div>
  </section>`
}

function showPayDetails() {
  openDialog(t('收支明细'), `<div class="fine">${payPeriod()} · ${state.currency}</div>` +
    payDetails(currentPaycheck(), todayTokyo(), state.currency))
}

function newPlan() {
  const choices = [...separateShortcuts, { id: 'custom', label: '自定义', icon: 'plus' }]
  openDialog(t('添加计划'), `<p class="fine">${t('计划在核对后才会生成流水。')}</p>
    ${choices.map(item => `<button type="button" class="feature-row" data-action="plan-type" data-value="${item.id}">
      ${icon(item.icon)}<span>${t(item.label)}</span>${icon('right', 16)}</button>`).join('')}
    <div class="form-footer">${button('manage-feature', t('固定账单'), 'data-value="bills"', 'calendar')}</div>`)
}

function shortcutDraft(item) {
  // A promoted card category may have been renamed to avoid an existing parent.
  const category = state.categories.find(c => c.direction === item.direction &&
    (c.id === item.id || c.presetId === item.id) && (c.name === item.label || item.id === cardCategoryId))
  return { independent: true, direction: item.direction, categoryId: category?.id, note: category ? '' : t(item.label),
    day: planDay(), currency: state.currency }
}

function separateAdd(value, force = false) {
  const item = separateShortcuts.find(shortcut => shortcut.id === value)
  if (!item) return
  const matches = force ? [] : currentPaycheck().items.filter(row => row.planned && row.kind === item.kind)
  if (matches.length) {
    openDialog(t(item.label), `<p class="fine">${t('已安排同类账单，核对入账可避免重复。')}</p>
      ${matches.map(row => payRow(row, todayTokyo(), state.currency)).join('')}
      <div class="form-footer">${button('separate-new', t('继续记一笔'), `data-value="${item.id}"`, 'plus')}</div>`)
    return
  }
  openEntry(null, null, null, shortcutDraft(item))
}

const pendingBanner = count => count
  ? `<div class="banner"><span>${t('当前金额为已换算小计，{0} 笔待换算。', count)}</span><button type="button" data-action="retry-rates" class="plain">${t('刷新汇率')}</button></div>`
  : ''

function dayCards(entries) {
  const groups = new Map()
  for (const entry of entries) {
    const day = entry.at.slice(0, 10)
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day).push(entry)
  }
  let remaining = state.ledgerLimit
  const cards = []
  const today = tokyoNow().slice(0, 10)
  const yesterday = offsetDate(today, -1)
  for (const [day, group] of groups) {
    if (remaining <= 0) break
    const sums = summarize(group, state.currency)
    const label = day === today ? t('今天') : day === yesterday ? t('昨天') : formatDate(day, 'weekday')
    const totals = [
      sums.expense && t('支 {0}', money(sums.expense, state.currency)),
      sums.income && t('收 {0}', money(sums.income, state.currency)),
      sums.pending && t('待换算')
    ].filter(Boolean)
    cards.push(`<article class="day-card">
      <header class="day-head${day === today ? ' today' : ''}">
        <h3 aria-label="${dayLabel(day)}"><time datetime="${day}">${formatDate(day, 'short')}</time><span>${label}</span>${day === today ? daySeal(theme.country) : ''}</h3>
        <p>${totals.map(text => `<span>${text}</span>`).join('')}</p>
      </header>
      <div class="day-rows">${group.slice(0, remaining).map(entry => transaction(entry, state.categories, state.currency, true,
        state.selecting ? state.selected.has(entry.id) : undefined)).join('')}</div>
    </article>`)
    remaining -= group.length
  }
  return entries.length ? cards.join('') : `<section class="day-card empty-card">${emptyLedger(Boolean(currentEntries().length), state.independent)}</section>`
}

function dailyDigest(layer, today) {
  const month = formatDate(state.month, 'monthOnly')
  const thisMonth = state.month === today.slice(0, 7)
  const periodLabels = state.range ? [t('区间支出'), t('区间收入'), t('区间净收支')]
    : thisMonth ? [t('本月支出'), t('本月收入'), t('本月净收支')]
      : [t('{0}支出', month), t('{0}收入', month), t('{0}净收支', month)]
  const records = currentEntries()
  const active = period()
  const totals = summarize(records.filter(entry => within(entry, active)), state.currency)
  const amounts = [totals.expense, totals.income, totals.net].map(value => money(value, state.currency))
  const longest = Math.max(...amounts.map(value => value.length))
  const ticket = `<dl class="digest-stats${longest > 11 ? ' stacked' : ''}" style="--digits:${longest}">
    ${amounts.map((value, i) => `<div><dt>${periodLabels[i]}</dt><dd><button type="button" data-action="privacy" class="veil" data-roll="summary-${i}" title="${t(masked ? '显示金额' : '隐藏金额')}">${amountMarkup(value)}</button></dd></div>`).join('')}
  </dl>`
  const reminder = billsPanel()
  return { hero: spendingWeek(records, today, state.currency, layer), ticket,
    panels: pendingBanner(totals.pending) + (reminder ? `<div class="due-slot">${reminder}</div>` : '') +
      dailyPlans(today) }
}

function independentDigest(layer, today) {
  const plan = currentPaycheck()
  const rates = plan.pendingRates ? `<div class="banner"><span>${t('{0} 笔待换算', plan.pendingRates)}</span>
    ${button('retry-rates', t('刷新汇率'))}</div>` : ''
  return { hero: paycheckHero(plan, state.currency, today, payPeriod(), layer),
    ticket: paycheckTicket(plan, state.currency, today), panels: rates + independentPanel(plan) }
}

function homeDigest(layer) {
  const { hero, ticket, panels } = state.independent ? independentDigest(layer, todayTokyo()) : dailyDigest(layer, todayTokyo())
  return `<div class="book-digest">
        <section class="digest" aria-label="${t('收支摘要')}">
          ${hero}
          <div class="ticket"><div class="month-summary">
            ${pageControls()}
            ${ticket}
            ${ticketStub(theme.country, state.range ? '' : ticketNumber(theme.country, state.month))}
          </div></div>
        </section>
        ${panels}
        <div class="ledger-local">${icon('shield', 15)}<span id="ledger-status">${ledgerStatusText()}</span></div>
      </div>`
}

function home() {
  return `<div class="book-layout">${homeDigest(sceneLayer(scenery(), theme))}${homeActivity()}</div>`
}

function homeActivity() {
  const filtered = ledgerEntries()
  return `<section class="book-activity" aria-labelledby="ledger-title">
        <div class="activity-head"><h2 id="ledger-title" tabindex="-1">${t(state.independent ? '独立流水' : '流水')}</h2>
          <span id="ledger-count">${t('{0} 笔', filtered.length)}</span>
          <button class="plain" id="ledger-select" type="button" data-action="select-mode"${filtered.length || state.selecting ? '' : ' hidden'}>${icon('select', 17)}<span>${state.selecting ? t('完成') : t('选择')}</span></button>
          ${icoButton('ledger-search-toggle', 'search', state.ledgerSearchOpen ? t('关闭搜索') : t('搜索流水'),
            `id="ledger-search-toggle" aria-controls="ledger-search-field" aria-expanded="${state.ledgerSearchOpen}"`)}</div>
        ${ledgerTools()}
        <div id="ledger-results">${ledgerResults(filtered)}</div>
      </section>`
}

function overview() {
  const range = period()
  const records = currentEntries()
  const entries = records.filter(entry => within(entry, range))
  const totals = summarize(entries, state.currency)
  const counts = { expense: entries.filter(entry => entry.direction === 'expense').length, income: entries.filter(entry => entry.direction === 'income').length }
  return `${state.independent ? paycheckReport(currentPaycheck(), state.currency) : ''}${summaryCards(totals, state.currency, counts)}${pendingBanner(totals.pending)}
    ${journalPanel({ ...state, entries: records }, todayTokyo(), theme)}
    <div class="dashboard-grid">${trend(totals, range, state.currency, state.trendPage)}${breakdown(entries, state.categories, state.statsDirection, state.currency)}</div>
    <section class="panel"><div class="panel-head"><h2>${t('近期流水')}</h2><button class="plain" type="button" data-action="navigate" data-value="home" data-focus="ledger">${t('查看全部')}</button></div>
    <div class="ledger">${entries.length ? entries.slice(0, 5).map(item => transaction(item, state.categories, state.currency)).join('') : emptyLedger(Boolean(records.length), state.independent)}</div></section>`
}

const searchText = value => String(value ?? '').normalize('NFKC').toLowerCase()
const searching = () => Boolean(state.ledgerQuery.trim())

function ledgerEntries() {
  const terms = searchText(state.ledgerQuery).split(/\s+/).filter(Boolean)
  const range = state.ledgerDay ?? (terms.length && state.searchAll ? null : period())
  const shop = state.ledgerDay?.shop
  const lookupShop = shop != null ? merchantLookup(state.features.merchants, state.categories) : null
  const lookup = new Map(state.categories.map(item => [item.id, item]))
  return currentEntries().filter(entry => {
    if (range && !within(entry, range)) return false
    if (state.ledgerDirection !== 'all' && entry.direction !== state.ledgerDirection) return false
    if (lookupShop && lookupShop(entry.note).key !== shop) return false
    const category = lookup.get(entry.categoryId)
    if (state.ledgerCategory === '' ? entry.categoryId : state.ledgerCategory !== null &&
      entry.categoryId !== state.ledgerCategory && category?.parentId !== state.ledgerCategory) return false
    if (!terms.length) return true
    // Every word must appear in the note, the category, or its parent category.
    const parent = lookup.get(category?.parentId)
    const text = searchText([entry.note, categoryName(category), categoryName(parent), category?.name, parent?.name].join(' '))
    return terms.every(term => text.includes(term))
  })
}

function ledgerCategoryButtonContent() {
  const selected = state.categories.find(item => item.id === state.ledgerCategory)
  const label = categoryName(selected) || (state.ledgerCategory === '' ? t('未分类') : t('全部分类'))
  return `<span class="sr-only">${t('筛选分类，当前：')}</span>${selected ? categoryArt(selected.icon, 17, selected.name) : icon('tag', 17)}
    <span class="ledger-category-label">${escape(label)}</span>${icon('down', 14)}`
}

function categoryChoiceGroups(shown, selectedId, action, childrenId) {
  const selected = state.categories.find(item => item.id === selectedId)
  const rootId = selected?.parentId ?? selected?.id
  const parentIds = new Set(state.categories.map(item => item.parentId))
  const pick = (item, active, disclosure) => categoryTile(item, active, action, disclosure)
  return shown.map(direction => {
    const roots = topCategories(direction)
    if (!roots.length) return ''
    const root = roots.find(item => item.id === rootId)
    const kids = root ? children(root.id) : []
    return `<div class="ledger-picker-group">
      ${shown.length > 1 ? `<h3>${directionLabel(direction)}</h3>` : ''}
      <div class="category-strip" role="group" aria-label="${t('{0}一级分类', directionLabel(direction))}">
        ${roots.map(item => pick(item, item.id === rootId, parentIds.has(item.id) ? ` aria-expanded="${item.id === rootId}"` : '')).join('')}
        ${kids.length ? `<div id="${childrenId}" class="category-children" role="group" aria-label="${t('{0}的二级分类', escape(categoryName(root)))}">
          ${kids.map(item => pick(item, item.id === selectedId)).join('')}</div>` : ''}
      </div></div>`
  }).join('')
}

function ledgerCategoryChoices() {
  const shown = state.ledgerDirection === 'all' ? ['expense', 'income'] : [state.ledgerDirection]
  const shortcuts = [
    categoryTile({ id: '*', name: t('全部分类'), icon: 'shapes' }, state.ledgerCategory === null, 'ledger-category-pick'),
    categoryTile({ id: '', name: t('未分类'), icon: 'tag' }, state.ledgerCategory === '', 'ledger-category-pick')
  ].join('')
  return `<div class="category-strip" role="group" aria-label="${t('快捷分类')}">${shortcuts}</div>
    ${categoryChoiceGroups(shown, state.ledgerCategory, 'ledger-category-pick', 'ledger-filter-children')}`
}

function ledgerResults(filtered) {
  // The unfiltered period totals are already visible in the digest.
  const narrowed = searching() || state.ledgerDay || state.ledgerCategory !== null || state.ledgerDirection !== 'all'
  const sums = narrowed ? summarize(filtered, state.currency) : null
  const wide = searching() && !state.ledgerDay
  const scopeName = state.range ? t('所选区间') : formatDate(state.month, 'monthOnly')
  const parts = [wide && state.searchAll && t('全部时间'), sums?.expense && t('支出 {0}', money(sums.expense, state.currency)),
    sums?.income && t('收入 {0}', money(sums.income, state.currency))].filter(Boolean)
  return `${wide || parts.length ? `<div class="result-head"><p>${parts.join(' · ')}</p>
      ${wide ? `<button type="button" class="plain" data-action="search-scope">${state.searchAll ? t('只搜{0}', scopeName) : t('搜索全部时间')}</button>` : ''}</div>` : ''}
    <div class="day-stack">${dayCards(filtered)}</div>
    ${filtered.length > state.ledgerLimit ? button('more-ledger', t('显示更多')) : ''}`
}

function ledgerTools() {
  const day = state.ledgerDay
  const merchant = day?.shop != null && !masked ? `<span class="insight-merchant">· ${escape(day.label)}</span>` : ''
  return `<div class="ledger-tools">
      <div id="ledger-search-field"${state.ledgerSearchOpen ? '' : ' hidden'}><label class="search-field"><span class="sr-only">${t('搜索备注或分类')}</span>
        <input id="ledger-search" type="search" value="${escape(state.ledgerQuery)}" placeholder="${t('搜索备注或分类')}" enterkeyhint="search" autocomplete="off" spellcheck="false"></label></div>
      <div class="ledger-filter">${tabs('ledger-direction', { all: t('全部'), expense: directionLabel('expense'), income: directionLabel('income') }, state.ledgerDirection)}
        <button type="button" id="ledger-category-toggle" class="ledger-category-toggle" data-action="ledger-categories-toggle"
          aria-controls="ledger-category-picker" aria-expanded="${state.ledgerCategoriesOpen}">${ledgerCategoryButtonContent()}</button></div>
      <section id="ledger-category-picker" class="ledger-category-picker" aria-labelledby="ledger-picker-title"${state.ledgerCategoriesOpen ? '' : ' hidden'}>
        <div class="ledger-picker-head"><h3 id="ledger-picker-title">${t('选择分类')}</h3>${button('ledger-categories-close', t('完成'), '', '', 'subtle')}</div>
        <div id="ledger-category-options" class="ledger-category-options">${state.ledgerCategoriesOpen ? ledgerCategoryChoices() : ''}</div>
      </section>
      ${day ? `<button class="filter-tag" type="button" data-action="clear-drill" aria-label="${day.shop != null ? t('清除日期和商户筛选') : t('清除日期筛选')}">${escape(day.start === day.end ? dayLabel(day.start) : `${day.start} ～ ${day.end}`)}${merchant} ×</button>` : ''}
    </div>`
}

// Refresh only the list so the search box keeps focus and any IME composition in progress.
function refreshLedgerResults(preserveHeight = false, anchors) {
  const results = byId('ledger-results')
  if (!results) { render(); return }
  resetEntrySwipe()
  const filtered = ledgerEntries()
  // Inserting one row must not push a visible transaction behind “Show more”.
  if (anchors?.has(filtered[state.ledgerLimit]?.id)) state.ledgerLimit++
  byId('ledger-count').textContent = t('{0} 笔', filtered.length)
  byId('ledger-select').hidden = !filtered.length && !state.selecting
  byId('ledger-select').lastElementChild.textContent = state.selecting ? t('完成') : t('选择')
  results.innerHTML = ledgerResults(filtered)
  syncSelection()
  if (!preserveHeight) trimLedgerSpace()
}

function setLedgerSearchOpen(open) {
  state.ledgerSearchOpen = open
  const trigger = byId('ledger-search-toggle')
  const input = byId('ledger-search')
  const label = open ? t('关闭搜索') : t('搜索流水')
  trigger.setAttribute('aria-expanded', String(open))
  trigger.setAttribute('aria-label', label)
  trigger.title = label
  const field = byId('ledger-search-field')
  const from = field.hidden ? 0 : field.getBoundingClientRect().height
  field.hidden = false
  field.inert = !open
  const to = open ? field.firstElementChild.getBoundingClientRect().height : 0
  const animation = playMotion(field, [
    { height: `${from}px`, overflow: 'hidden', opacity: from ? 1 : .1 },
    { height: `${to}px`, overflow: 'hidden', opacity: open ? 1 : 0 }
  ], 170)
  if (!open) {
    const hide = () => { if (!state.ledgerSearchOpen) field.hidden = true }
    if (animation) animation.finished.then(hide, hide)
    else hide()
  }
  if (open) {
    if (state.ledgerCategoriesOpen) {
      state.ledgerCategoriesOpen = false
      refreshLedgerCategories()
    }
    input.focus()
    return
  }
  input.value = state.ledgerQuery = ''
  state.searchAll = false
  state.ledgerLimit = 60
  trigger.focus({ preventScroll: true })
  refreshLedgerResults()
}

function placeLedgerCategoryChildren() {
  const strip = byId('ledger-filter-children')?.parentElement
  if (strip) placeCategoryChildren(strip)
}

function refreshLedgerCategories() {
  const trigger = byId('ledger-category-toggle')
  const options = byId('ledger-category-options')
  const open = state.ledgerCategoriesOpen
  trigger.innerHTML = ledgerCategoryButtonContent()
  trigger.setAttribute('aria-expanded', String(open))
  byId('ledger-category-picker').hidden = !open
  const scroll = options.scrollTop
  options.innerHTML = open ? ledgerCategoryChoices() : ''
  placeLedgerCategoryChildren()
  options.scrollTop = scroll
}

function setLedgerCategoriesOpen(open) {
  state.ledgerCategoriesOpen = open
  refreshLedgerCategories()
  if (open) {
    byId('ledger-search').blur()
    const options = byId('ledger-category-options')
    const active = options.querySelector('.category-children [aria-pressed="true"], [aria-expanded="true"]')
    if (active) options.scrollTop = active.offsetTop - 8
    byId('ledger-category-picker').scrollIntoView({ block: 'nearest' })
  } else byId('ledger-category-toggle').focus({ preventScroll: true })
}

function categoryPage() {
  const direction = state.categoryDirection
  const editCategoryButton = (item, className, size) => `<button type="button" class="${className}" data-action="category-edit" data-value="${escape(item.id)}" aria-label="${t('编辑{0}', escape(categoryName(item)))}">
    ${categoryArt(item.icon, size, item.name)}<span class="category-edit-name">${escape(categoryName(item))}</span>${item.parentId ? '' : icon('pencil', 15)}</button>`
  const groups = topCategories(direction).map(item => {
    const tags = children(item.id).map(child => editCategoryButton(child, 'child-category', 21)).join('')
    return `<section class="panel category-group"><div class="group-head"><h2>${editCategoryButton(item, 'group-title', 24)}</h2>
      ${icoButton('category-new', 'plus', t('新增二级分类'), `data-value="${escape(item.id)}"`)}</div>
      ${tags ? `<div class="category-rows">${tags}</div>` : ''}</section>`
  })
  return groups.length ? `<div class="groups">${groups.join('')}</div>` : `<p class="panel fine">${t('还没有{0}分类', directionLabel(direction))}</p>`
}

function render(preserveHeight = false) {
  const sameView = main.dataset.view === state.view
  if (!sameView) frame.style.removeProperty('min-height')
  const previousMeters = sameView ? readMeters(main) : null
  const previousAmounts = sameView && !masked ? readAmounts(main) : null
  const previousReminder = allowsMotion.matches && state.view === 'home' && main.dataset.view === 'home'
    ? main.querySelector('.due-slot:not([data-leaving])') : null
  const reminderHeight = previousReminder?.getBoundingClientRect().height
  resetEntrySwipe()
  chrome()
  main.innerHTML = ({ home, overview, categories: categoryPage, settings: settingsPage })[state.view]()
  main.dataset.view = state.view
  if (state.view === 'home') mountLandscape(main, theme)
  placeLedgerCategoryChildren()
  syncSelection()
  transitionMeters(main, previousMeters)
  rollAmounts(main, previousAmounts)
  transitionDueReminder(previousReminder, reminderHeight)
  if (!preserveHeight) trimLedgerSpace()
}

// At the bottom of the page a shorter list would force the browser to scroll
// up. Keep just the missing space until the user scrolls back into the list.
function trimLedgerSpace() {
  const held = frame.style.minHeight
  if (!held) return
  const bottom = byId('workspace').getBoundingClientRect().bottom
  frame.style.minHeight = remainingDeletionHeight(parseFloat(held), window.scrollY, root.clientHeight, bottom)
}

function reserveLedgerSpace(scrollY = window.scrollY) {
  if (scrollY > 0) frame.style.minHeight = Math.ceil(scrollY + root.clientHeight) + 'px'
}

// Keep the live illustration, header and filter controls mounted. At each
// level only the siblings after the permanent scene are data-dependent.
function updateHomeLedger(anchors, resetActivity = false) {
  const next = document.createElement('template')
  next.innerHTML = homeDigest('<div class="scene-layer"></div>')
  for (const selector of ['.scene-layer', '.digest-today', '.digest']) {
    const current = main.querySelector(selector)
    const replacement = next.content.querySelector(selector)
    while (current.nextElementSibling) current.nextElementSibling.remove()
    current.after(...Array.from(replacement.parentElement.children).slice(1))
  }
  if (resetActivity) {
    resetEntrySwipe()
    main.querySelector('.book-activity').outerHTML = homeActivity()
    syncSelection()
  } else refreshLedgerResults(true, anchors)
}

const deletionPositions = new WeakMap()
const transactionList = () => main.querySelector('.day-stack, .ledger')
const entryPositions = new WeakMap()

function captureEntryPosition() {
  const top = Math.max(0, byId('topbar').getBoundingClientRect().bottom)
  return entryPosition(transactionList(), window.scrollY, top, window.innerHeight)
}

function restoreLedgerPosition(y) {
  reserveLedgerSpace(y)
  if (Math.abs(window.scrollY - y) > .5) window.scrollTo({ top: y, behavior: 'instant' })
  trimLedgerSpace()
}

function updateAfterEntry(position) {
  reserveLedgerSpace(position.scrollY)
  if (state.view === 'home') {
    const meters = readMeters(main)
    const amounts = masked ? null : readAmounts(main)
    updateHomeLedger(position.anchors)
    transitionMeters(main, meters)
    rollAmounts(main, amounts)
  } else render(true)
  restoreLedgerPosition(entryScroll(position, transactionList(), window.scrollY))
}

function rememberDeletion(control) {
  const list = transactionList()
  if (list) deletionPositions.set(control, deletionPosition(list, control.dataset.value, window.scrollY))
}

async function removeTransaction(control) {
  const id = control.dataset.value
  const position = deletionPositions.get(control)
  control.disabled = true
  try {
    await deleteEntry(id)
    const ledger = await readLedger()
    const active = dialog.open && dialog.contains(control)
    Object.assign(state, ledger)
    if (active) dialog.close()
    if (active && position && transactionList()) {
      reserveLedgerSpace(position.scrollY)
      if (state.view === 'home') updateHomeLedger()
      else render(true)
      const list = transactionList()
      restoreLedgerPosition(deletionScroll(position, list, window.scrollY))
      animateDeletion(list, position)
    } else render()
    toast(t('流水已删除'))
  } finally { control.disabled = false }
}

// Only rows still on screen can stay selected, so a bulk action never reaches entries the person cannot see.
function syncSelection() {
  const visible = new Set(pickRows().map(row => row.dataset.value))
  for (const id of state.selected) if (!visible.has(id)) state.selected.delete(id)
  selectionBar()
}

const pickRows = () => [...main.querySelectorAll('[data-action="toggle-select"]')]

function selectionBar() {
  const bar = byId('select-bar')
  bar.hidden = !state.selecting
  document.body.classList.toggle('selecting', state.selecting)
  if (!state.selecting) return
  const rows = pickRows()
  const count = state.selected.size
  const all = rows.length > 0 && rows.every(row => state.selected.has(row.dataset.value))
  bar.innerHTML = `<button type="button" class="plain" data-action="select-mode">${t('取消')}</button>
    <span class="select-count" aria-live="polite">${t('已选 {0} 笔', count)}</span>
    <button type="button" class="plain" data-action="select-all" ${rows.length ? '' : 'disabled'}>${all ? t('全不选') : t('全选')}</button>
    <button type="button" class="button" data-action="move-selected" ${count ? '' : 'disabled'}>${icon('wallet', 16)}${t(state.independent ? '移至日常收支' : '移至独立收支')}</button>
    <button type="button" class="button" data-action="bulk-category" ${count ? '' : 'disabled'}>${t('{0}改分类', icon('tag', 16))}</button>
    <button type="button" class="button danger" data-action="delete-selected" ${count ? '' : 'disabled'}>${t('{0}删除', icon('trash', 16))}</button>`
}

function stopSelecting() {
  state.selecting = false
  state.selected.clear()
}

async function moveSelected(control) {
  const targets = currentEntries().filter(entry => state.selected.has(entry.id))
  if (!targets.length) return
  const destination = !state.independent
  const position = captureEntryPosition()
  control.disabled = true
  try {
    await saveEntries(targets.map(entry => moveToBook(entry, destination)))
    const ledger = await readLedger()
    Object.assign(state, ledger)
    stopSelecting()
    if (state.view === 'home' && state.independent !== destination) updateAfterEntry(position)
    else render()
    bookToast(t('已将 {0} 笔移至{1}', targets.length, bookLabel(destination)), destination, targets[0])
  } finally { control.disabled = false }
}

function showSwipedRow(row = null) {
  if (swipedRow === row) return
  if (swipedRow) {
    const button = swipedRow.lastElementChild
    if (document.activeElement === button) swipedRow.firstElementChild.focus({ preventScroll: true })
    button.inert = true
    swipedRow.classList.remove('swipe-open')
  }
  swipedRow = row
  if (row) {
    row.classList.add('swipe-open')
    row.lastElementChild.inert = false
  }
}

function clearEntryDrag() {
  if (!entrySwipe) return
  const { row } = entrySwipe
  row.classList.remove('swipe-dragging')
  row.style.removeProperty('--swipe-offset')
  entrySwipe = null
}

function resetEntrySwipe() {
  showSwipedRow()
  clearEntryDrag()
  clearTicketDrag()
}

function clearTicketDrag() {
  ticketSwipe?.ticket.style.removeProperty('transform')
  ticketSwipe = null
}

function beginSwipe(event) {
  if (!event.isPrimary) { clearEntryDrag(); clearTicketDrag(); return }
  ignoreSwipeClick = false
  if (swipedRow && !swipedRow.contains(event.target)) showSwipedRow()
  if (event.pointerType !== 'touch' || dialog.open) return
  const ticket = event.target.closest('.ticket')
  if (ticket) {
    ticketSwipe = { ticket, pointer: event.pointerId, x: event.clientX, y: event.clientY, dragging: false }
    return
  }
  const control = event.target.closest('.transaction-swipe > button')
  if (!control || control.inert || control.disabled) return
  const row = control.parentElement
  if (control === row.lastElementChild) rememberDeletion(control)
  const width = row.lastElementChild.offsetWidth
  entrySwipe = {
    row, width, x: event.clientX, y: event.clientY, pointer: event.pointerId,
    start: row === swipedRow ? -width : 0, dragging: false,
    deleteButton: control === row.lastElementChild ? control : null
  }
}

function moveTicketSwipe(event) {
  const swipe = ticketSwipe
  if (!swipe || swipe.pointer !== event.pointerId) return
  const dx = event.clientX - swipe.x
  const dy = Math.abs(event.clientY - swipe.y)
  if (!swipe.dragging) {
    if (Math.max(Math.abs(dx), dy) < 9) return
    if (Math.abs(dx) <= dy * 1.5) { clearTicketDrag(); return }
    swipe.dragging = true
  }
  if (allowsMotion.matches) {
    const offset = Math.max(-10, Math.min(10, dx / 5))
    swipe.ticket.style.transform = `translateX(${offset}px)`
  }
}

function finishTicketSwipe(event) {
  const swipe = ticketSwipe
  if (!swipe || swipe.pointer !== event.pointerId) return
  clearTicketDrag()
  if (!swipe.dragging || event.type !== 'pointerup' || !swipe.ticket.isConnected) return
  ignoreSwipeClick = true
  const dx = event.clientX - swipe.x
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(event.clientY - swipe.y) * 1.5) {
    changeMonth(dx < 0 ? 1 : -1)
  }
}

function moveEntrySwipe(event) {
  const swipe = entrySwipe
  if (!swipe || swipe.pointer !== event.pointerId) return
  const dx = event.clientX - swipe.x
  if (!swipe.dragging) {
    const dy = Math.abs(event.clientY - swipe.y)
    if (Math.max(Math.abs(dx), dy) < 9) return
    if (swipe.deleteButton || Math.abs(dx) <= dy * 1.25 || (dx > 0 && swipe.start === 0)) { clearEntryDrag(); return }
    swipe.dragging = true
    swipe.row.classList.add('swipe-dragging')
  }
  const offset = Math.max(-swipe.width, Math.min(0, swipe.start + dx))
  swipe.row.style.setProperty('--swipe-offset', `${offset}px`)
}

function finishEntrySwipe(event) {
  const swipe = entrySwipe
  if (!swipe || swipe.pointer !== event.pointerId) return
  if (event.type === 'pointerup') {
    if (swipe.dragging) {
      ignoreSwipeClick = true
      const offset = swipe.start + event.clientX - swipe.x
      showSwipedRow(offset < -swipe.width / 2 ? swipe.row : null)
    } else if (swipe.deleteButton && swipe.row === swipedRow &&
      Math.hypot(event.clientX - swipe.x, event.clientY - swipe.y) < 9 &&
      swipe.deleteButton.contains(document.elementFromPoint(event.clientX, event.clientY))) {
      // Browsers can skip the compatibility click just after the row moves.
      ignoreSwipeClick = true
      swipe.deleteButton.click()
    }
  }
  clearEntryDrag()
}

// Categories belong to one direction, so a mixed selection changes one direction at a time.
function openBulkCategory() {
  const picked = state.entries.filter(entry => state.selected.has(entry.id))
  const counts = { expense: 0, income: 0 }
  for (const entry of picked) if (entry.direction in counts) counts[entry.direction] += 1
  if (!counts.expense && !counts.income) { toast(t('转账没有分类，选中的流水无需修改。')); return }
  bulk = { counts, others: picked.length - counts.expense - counts.income, direction: counts.expense >= counts.income ? 'expense' : 'income', categoryId: undefined }
  renderBulkCategory()
}

function renderBulkCategory() {
  const { counts, direction, categoryId } = bulk
  const selected = state.categories.find(item => item.id === categoryId)
  const rootId = selected?.parentId ?? selected?.id ?? (categoryId === null ? '' : undefined)
  const pill = (item, active) => `<button type="button" class="entry-cat" aria-pressed="${active}" data-action="bulk-pick" data-value="${item.id}">
    ${categoryArt(item.icon, 22, item.name)}<span>${escape(categoryName(item))}</span></button>`
  const roots = [...topCategories(direction), { id: '', name: t('未分类'), icon: 'tag' }]
  const root = selected && state.categories.find(item => item.id === rootId)
  const unchanged = counts[direction === 'expense' ? 'income' : 'expense'] + bulk.others
  const label = categoryId === undefined ? t('选择分类') : t('改为「{0}」', escape(categoryName(selected) || t('未分类')))
  openDialog(t('修改分类'), `<div class="form-grid bulk-category category-picker" data-direction="${direction}">
    ${counts.expense && counts.income ? tabs('bulk-direction', { expense: t('支出 {0} 笔', counts.expense), income: t('收入 {0} 笔', counts.income) }, direction) : ''}
    <p class="fine">${t('修改 {0} 笔{1}的分类{2}。', counts[direction], directionLabel(direction), unchanged ? t('，其余 {0} 笔不变', unchanged) : '')}</p>
    <div class="category-strip">${roots.map(item => pill(item, item.id === rootId)).join('')}
      <button type="button" class="entry-cat entry-add" data-action="category-add" data-value="" aria-label="${t('新增{0}一级分类', directionLabel(direction))}">
      <span class="category-icon">${icon('plus', 18)}</span><span>${t('添加')}</span></button></div>
    ${root ? `<div class="category-children">${children(root.id).map(item => pill(item, item.id === categoryId)).join('')}
      <button type="button" class="entry-cat entry-add" data-action="category-add" data-value="${escape(root.id)}" aria-label="${t('在{0}下新增二级分类', escape(categoryName(root)))}"><span class="category-icon">${icon('plus', 18)}</span><span>${t('添加')}</span></button></div>` : ''}
    ${categoryAdder()}
    <div class="form-footer">${cancelButton()}<button type="button" class="button primary" data-action="bulk-apply" ${categoryId === undefined ? 'disabled' : ''}>${label}</button></div>
  </div>`)
}

async function applyBulkCategory(control) {
  const { direction, categoryId } = bulk
  if (categoryId === undefined) return
  const targets = state.entries.filter(entry => state.selected.has(entry.id) && entry.direction === direction)
  const name = categoryName(state.categories.find(item => item.id === categoryId)) || t('未分类')
  control.disabled = true
  await saveEntries(targets.filter(entry => entry.categoryId !== categoryId).map(entry => ({ ...entry, categoryId })))
  dialog.close()
  stopSelecting()
  await reload()
  toast(t('已将 {0} 笔改为「{1}」', targets.length, name))
}

async function reload() {
  Object.assign(state, await readLedger())
  render()
}

// Changing the month or range drops a drilled-in day but keeps the search and category filter.
function clearDrill() {
  frame.style.removeProperty('min-height')
  state.ledgerDay = null
  state.ledgerLimit = 60
  state.trendPage = 0
}

function resetLedgerFilters() {
  clearDrill()
  state.ledgerCategory = null
  state.ledgerDirection = 'all'
  state.ledgerQuery = ''
  state.searchAll = false
  state.ledgerSearchOpen = false
  state.ledgerCategoriesOpen = false
}

function switchBook(value, visit = false, date) {
  const independent = value === 'separate'
  if (!visit && independent === state.independent) return
  byId('notice').textContent = ''
  stopSelecting()
  resetLedgerFilters()
  if (independent && !state.independent && payday) {
    dailyPeriod = { month: state.month, range: state.range }
    selectPeriodFor(date || planDay(), payday)
  } else if (!independent && state.independent && dailyPeriod) {
    Object.assign(state, dailyPeriod)
    dailyPeriod = null
  }
  state.independent = independent
  if (date) selectPeriodFor(date)
  else if (!independent && state.range?.payday) selectPeriodFor(todayTokyo())
  if (independent) refreshRates().catch(handleError)
  if (visit && state.view !== 'home') return go('home')
  if (state.view === 'home') updateHomeLedger(null, true)
  else render()
  document.querySelector('[data-action="switch-book"][aria-pressed="true"]')?.focus({ preventScroll: true })
  if (visit) window.scrollTo(0, 0)
}

function go(view, focusLedger = false) {
  const changed = state.view !== view
  state.view = view
  stopSelecting()
  render()
  const target = focusLedger ? byId('ledger-title') : main
  target.focus({ preventScroll: true })
  if (focusLedger) target.scrollIntoView({ block: 'start' })
  else window.scrollTo(0, 0)
  if (changed) playMotion(main, [{ opacity: .55, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }], 170)
}

function openDialog(title, content, layout = '') {
  resetEntrySwipe()
  const isEntry = layout === 'entry' || layout === 'quick-entry'
  const replacingEntry = dialog.open && isEntry && dialog.classList.contains('entry-sheet')
  dialog.classList.toggle('wide', layout === 'wide')
  dialog.classList.toggle('entry-sheet', isEntry)
  dialog.classList.toggle('quick-entry', layout === 'quick-entry')
  const header = layout === 'quick-entry'
    ? `<h2 id="dialog-title" class="sr-only">${title}</h2>`
    : `<div class="dialog-top"><h2 id="dialog-title">${title}</h2>${icoButton('close', 'close', t('关闭'))}</div>`
  dialog.innerHTML = `${header}<div class="dialog-content">${content}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  if (replacingEntry) playMotion(dialog.querySelector('.dialog-content'),
    [{ opacity: .55, transform: 'translateY(9px)' }, { opacity: 1, transform: 'translateY(0)' }], 195)
}

const errorPlaceholder = '<p class="form-error" role="alert"></p>'
const cancelButton = () => button('close', t('取消'))
const submitButton = label => `<button type="submit" class="button primary">${label}</button>`
const field = (name, content) => `<label class="form-field">${name}${content}</label>`
const selectField = (label, key, options) => field(label, `<select name="${key}">${options}</select>`)
const invalidDateRange = '请输入有效日期，结束日期须为开始日期或之后。'

function dateRangeFields({ start, end }) {
  return `<div class="form-pair">${field(t('开始日期'), `<input name="start" type="date" min="1900-01-01" max="9999-12-31" value="${start}" required>`)}
    ${field(t('结束日期'), `<input name="end" type="date" min="1900-01-01" max="9999-12-31" value="${end}" required>`)}</div>`
}

function dateRangeFromForm(form) {
  const start = form.elements.start.value
  const end = form.elements.end.value
  return dateTime(start) && dateTime(end) && start <= end ? { start, end } : null
}

function openPeriod() {
  const days = Array.from({length: 31}, (_, index) => index + 1)
  const cycle = state.independent ? `<form id="cycle-form" class="form-grid">
    ${selectField(t('独立收支周期'), 'day', option('0', t('自然月'), String(payday)) +
      days.map(day => option(String(day), t('每月 {0} 日发薪', day), String(payday))).join(''))}
    <p class="fine">${t('从发薪日到下次发薪前一天，短月按月底计算。仅在此设备记住。')}</p>
    ${submitButton(t('应用周期'))}</form>` : ''
  openDialog(t('选择日期范围'), `${cycle}<form id="period-form" class="form-grid">
    ${dateRangeFields(period())}
    ${errorPlaceholder}<div class="form-footer">${button('this-month', t('回到本月'), '', '', 'leading')}${cancelButton()}${submitButton(t('应用日期范围'))}</div>
    </form>`)
}

function changeMonth(delta) {
  const [year, number] = state.month.split('-').map(Number)
  const date = new Date(Date.UTC(year, number - 1 + delta, 1))
  if (date.getUTCFullYear() < 1900 || date.getUTCFullYear() > 9999) return
  if (state.range?.payday) {
    const next = payCycle(state.range.start, payday, delta)
    if (!next) return
    state.month = next.start.slice(0, 7)
    state.range = next
  } else {
    state.month = date.toISOString().slice(0, 7)
    state.range = null
  }
  clearDrill()
  render()
  playMotion(main.querySelector('.digest-stats, .stat-board'), [
    { transform: `translateX(${delta * 18}px)`, opacity: .35 },
    { transform: 'translateX(0)', opacity: 1 }
  ], 210)
}

function openCategoryForm({ parentId, categoryId } = {}) {
  const category = state.categories.find(item => item.id === categoryId)
  if (categoryId && !category) return
  const parent = state.categories.find(item => item.id === (category?.parentId ?? parentId))
  const direction = category?.direction ?? parent?.direction
  const selectedIcon = startingIcon(category ?? parent)
  const title = category ? t(parent ? '编辑二级分类' : '编辑一级分类') : t(parent ? '新增二级分类' : '新增一级分类')
  openDialog(title, `<form id="category-form" class="form-grid" data-id="${escape(category?.id)}" data-parent="${escape(parent?.id)}" data-direction="${direction ?? ''}" data-icon-holder data-icon="${selectedIcon}">
    ${direction ? `<p class="fine">${directionLabel(direction)}${parent ? ` · ${escape(categoryName(parent))}` : ''}</p>` : selectField(t('收支类型'), 'direction', ['expense', 'income'].map(id => option(id, directionLabel(id), state.categoryDirection)).join(''))}
    ${field(t('分类名称'), `<input name="name" value="${escape(categoryName(category))}" maxlength="24" required autocomplete="off" placeholder="${t('输入分类名称')}">`)}
    <div class="field"><span>${t('图标')}</span>${iconPicker(selectedIcon)}</div>
    ${errorPlaceholder}<div class="form-footer">
    ${category ? button('category-delete', t('删除分类'), '', 'trash', 'danger leading') : ''}${cancelButton()}${submitButton(t('保存分类'))}</div></form>`)
  if (category) {
    const picker = dialog.querySelector('.icon-picker')
    const active = picker.querySelector('[aria-checked="true"]')
    if (active) picker.scrollTop = active.getBoundingClientRect().top - picker.getBoundingClientRect().top - (picker.clientHeight - active.offsetHeight) / 2
  }
}

function placeCategoryChildren(strip) {
  const childGrid = strip.querySelector('.category-children')
  if (!childGrid || childGrid.hidden || !strip.clientWidth) return

  const buttons = Array.from(strip.children).filter(item => item !== childGrid)
  const activeIndex = buttons.findIndex(item => item.getAttribute('aria-expanded') === 'true')
  // Use the rendered track count so the panel follows the selected row at any width.
  const columns = getComputedStyle(strip).gridTemplateColumns.split(' ').length
  const rowEnd = buttons[Math.min(buttons.length, (Math.floor(activeIndex / columns) + 1) * columns) - 1]
  if (rowEnd.nextElementSibling === childGrid) return

  const focused = childGrid.contains(document.activeElement) ? document.activeElement : null
  rowEnd.after(childGrid)
  focused?.focus({ preventScroll: true })
}

window.addEventListener('resize', () => {
  const strip = dialog.querySelector('.category-strip > .category-children')?.parentElement
  if (dialog.open && strip) placeCategoryChildren(strip)
  placeLedgerCategoryChildren()
})

function selectCategories(form, selectedId = '') {
  const direction = form.elements.direction.value
  const selected = state.categories.find(item => item.id === selectedId && item.direction === direction)
  const rootId = selected?.parentId ?? selected?.id ?? ''
  const section = form.querySelector('.entry-categories')
  const strip = section.querySelector('.category-strip')
  const childGrid = section.querySelector('.category-children')
  const adder = section.querySelector('.category-adder')
  form.elements.category.value = selected?.id ?? ''
  adder.hidden = true
  if (adder.parentElement === childGrid) section.append(adder)
  section.hidden = direction === 'transfer'
  if (section.hidden) return
  const pill = (item, active, disclosure) => categoryTile(item, active, 'entry-category', disclosure)
  const roots = [...topCategories(direction), { id: '', name: t('未分类'), icon: 'tag' }]
  strip.innerHTML = roots.map(item => pill(item, item.id === rootId, item.id ?
    ` aria-expanded="${item.id === rootId}" aria-controls="entry-subcategories"` : '')).join('') +
    `<button type="button" class="entry-cat entry-add" data-action="category-add" data-value="" aria-label="${t('新增{0}一级分类', directionLabel(direction))}">
    <span class="category-icon">${icon('plus', 18)}</span><span>${t('添加')}</span></button>`
  // A chosen top-level category always offers its own add slot, even before it has subcategories.
  const root = roots.find(item => item.id && item.id === rootId)
  childGrid.hidden = !root
  childGrid.innerHTML = root ? children(rootId).map(item => pill(item, item.id === selectedId)).join('') +
    `<button type="button" class="entry-cat entry-add" data-action="category-add" data-value="${escape(rootId)}" aria-label="${t('在{0}下新增二级分类', escape(categoryName(root)))}"><span class="category-icon">${icon('plus', 18)}</span><span>${t('添加')}</span></button>` : ''
  strip.append(childGrid)
  placeCategoryChildren(strip)
  section.querySelector('.entry-category-name').textContent = categoryName(selected) || t('未分类')
}

// The entry sheet and the bulk category dialog share one inline "add category" field.
const categoryAdder = () => `<div class="category-adder" data-icon-holder hidden>
  <input class="control" type="text" maxlength="24" autocomplete="off" enterkeyhint="done" aria-label="${t('新分类名称')}">
  <button type="button" class="button" data-action="category-add-cancel">${t('取消')}</button>
  <button type="button" class="button primary" data-action="category-add-save">${t('添加')}</button>
  <span class="category-adder-error" role="alert"></span>
  <div class="icon-picker-slot"></div>
</div>`

// Use the stored icon (or the parent's icon for a new child) and resolve old names in the picker.
const startingIcon = category => category ? iconAliases[category.icon] ?? category.icon : 'tag'
const iconPicker = selected => `<div class="icon-picker" role="radiogroup" aria-label="${t('选择图标')}">${iconChoices.map(name =>
  `<button type="button" class="icon-choice" role="radio" aria-checked="${name === selected}" aria-label="${name}" data-action="pick-icon" data-value="${name}">${categoryArt(name)}</button>`).join('')}</div>`
const pickerDirection = picker => picker.dataset.direction ?? picker.closest('form').elements.direction.value

function openCategoryAdder(picker, parentId) {
  const parent = state.categories.find(item => item.id === parentId)
  const adder = picker.querySelector('.category-adder')
  const input = adder.querySelector('input')
  adder.dataset.parent = parent?.id ?? ''
  adder.querySelector('.category-adder-error').textContent = ''
  input.value = ''
  input.placeholder = parent ? t('「{0}」下的新分类', categoryName(parent)) : t('新的{0}一级分类', directionLabel(pickerDirection(picker)))
  adder.dataset.icon = startingIcon(parent)
  adder.querySelector('.icon-picker-slot').innerHTML = iconPicker(adder.dataset.icon)
  if (picker.classList.contains('entry-categories')) {
    const container = parent ? picker.querySelector('.category-children') : picker
    if (adder.parentElement !== container) container.append(adder)
  }
  adder.hidden = false
  input.focus()
}

// Adds the category without leaving the sheet, then selects it so the draft or bulk change keeps going.
async function saveInlineCategory(picker) {
  const adder = picker.querySelector('.category-adder')
  if (adder.dataset.saving) return
  const parent = state.categories.find(item => item.id === adder.dataset.parent)
  const form = picker.closest('#entry-form')
  adder.dataset.saving = 'true'
  try {
    const result = await saveCategoryDraft(parent?.id ?? null, parent?.direction ?? pickerDirection(picker), adder.querySelector('input').value, adder.dataset.icon)
    if (result.error) { adder.querySelector('.category-adder-error').textContent = result.error; return }
    await reload()
    if (form && byId('entry-form') === form) selectCategories(form, result.id)
    else if (!form && bulk && dialog.contains(picker)) { bulk.categoryId = result.id; renderBulkCategory() }
    toast(t('分类已添加'))
  } finally { delete adder.dataset.saving }
}

const amountText = (minor, currency) => (minor / (currency === 'JPY' ? 1 : 100)).toFixed(currency === 'JPY' ? 0 : 2)
const screenReview = {
  ready: '请核对屏幕上的金额、币种和收支方向，再保存。',
  unknownCurrency: '已找到金额，请确认并选择币种。',
  multiple: '画面中有多个可能的金额，请填写实际扣款或到账金额。',
  unfinished: '画面显示交易未完成。请核对实际是否发生收支。',
  missing: '没有找到明确的金额，请对照付款或收款页面填写。'
}

function screenNotice(screen) {
  const duplicate = likelyDuplicate(screen, state.entries)
  if (!duplicate) return `<p class="screen-review">${icon('scan', 18)}<span>${t(screenReview[screen.status])}</span></p>`
  const category = state.categories.find(item => item.id === duplicate.categoryId)
  const when = `${formatDate(duplicate.at.slice(0, 10), 'short')} ${duplicate.at.slice(11, 16)}`
  return `<p class="screen-review warn">${icon('scan', 18)}<span>${t('可能已经记过：{0} · {1} {2}。确认不是同一笔再保存。', when, escape(duplicate.note || categoryName(category) || t('未分类')), money(duplicate.minor, duplicate.currency))}</span></p>`
}

// Transfers are no longer offered, except to keep an existing transfer editable as it is.
const directionsFor = current => Object.keys(directions).filter(key => key !== 'transfer' || current === 'transfer')
  .map(key => [key, directionLabel(key)])
const dayText = day => !dateTime(day) ? t('选择日期') : day === tokyoNow().slice(0, 10) ? t('今天') : formatDate(day, 'numeric')

function openEntry(id, screen, scheduled, preset = {}) {
  const bill = scheduled?.bill
  const entry = state.entries.find(item => item.id === id)
  if (id && !entry) return
  const position = captureEntryPosition()
  // Editing the date can move this row far away from its neighbours.
  if (entry) position.anchors.delete(entry.id)
  hidePaste()
  const now = tokyoNow()
  const day = scheduled && scheduled.due <= now.slice(0, 10) ? scheduled.due : preset.day ?? now.slice(0, 10)
  const at = entry?.at ?? screen?.at ?? day + now.slice(10)
  const currency = entry?.currency ?? bill?.currency ?? preset.currency ?? (screen ? screen.currency ?? '' : 'JPY')
  const original = entry ?? bill
  const amount = original ? amountText(original.minor, currency) : preset.minor ? amountText(preset.minor, currency) : screen?.amount ?? ''
  const direction = original?.direction ?? screen?.direction ?? preset.direction ?? 'expense'
  const independent = original ? original.independent === true : preset.independent ?? state.independent
  const choices = (screen ? option('', t('请选择币种'), currency) : '') + currencyOptions(currency)
  const directionChoices = directionsFor(direction).filter(([key]) => !bill || key === direction).map(([key, label]) => `<label class="entry-direction">
    <input class="sr-only" type="radio" name="direction" value="${key}"${direction === key ? ' checked' : ''}>
    <span>${label}</span></label>`).join('')
  const title = bill ? t(bill.cycle === 'once' ? '核对入账' : '确认固定账单') : entry ? t('编辑流水') : screen ? t('核对屏幕账单') : t('记一笔')
  const quick = !entry && !bill && !screen
  openDialog(title, `<form id="entry-form" data-id="${entry?.id ?? ''}" data-bill="${escape(bill?.id)}"
    data-due="${scheduled?.due ?? ''}" data-merchant="${escape(screen?.merchant)}">
    <div class="entry-toolbar">
      <fieldset class="entry-modes"><legend class="sr-only">${t('收支类型')}</legend>${directionChoices}</fieldset>
      <div class="entry-clock">
        <label class="entry-day"><span class="entry-day-text" aria-hidden="true">${dayText(at.slice(0, 10))}</span>${icon('down', 14)}
          <span class="sr-only">${t('日期 · 东京时间')}</span>
          <input name="day" type="date" min="1900-01-01" max="9999-12-31" value="${at.slice(0, 10)}" required></label>
        <label><span class="sr-only">${t('时间')}</span><input name="time" type="time" step="1" value="${at.slice(11)}" required></label>
      </div>
      ${quick ? icoButton('close', 'close', t('关闭')) : ''}
    </div>
    <div class="entry-content">
    ${screen ? screenNotice(screen) : ''}
    <div class="entry-amount">
      <span class="entry-symbol" aria-hidden="true">${currency === 'USD' ? '$' : currency ? '¥' : ''}</span>
      <label class="entry-amount-input"><span class="sr-only">${t('金额')}</span>
        <input name="amount" inputmode="none" value="${escape(amount)}" autocomplete="off" maxlength="64" placeholder="0" required></label>
      <label class="entry-currency"><span class="sr-only">${t('币种')}</span>
        <span class="currency-code" aria-hidden="true"></span>${icon('down', 16)}
        <select name="currency" required>${choices}</select></label>
    </div>
    <div class="entry-amount-feedback">
      <div class="fx" id="fx-preview" aria-live="polite"></div>
      <button class="plain entry-clear" type="button" data-action="entry-key" data-value="clear">${t('清空')}</button>
    </div>
    <section class="entry-categories category-picker" aria-label="${t('选择分类')}">
      <input type="hidden" name="category">
      <div class="entry-category-heading"><h3>${t('分类')}</h3><span class="entry-category-name"></span></div>
      <div class="category-strip">
        <div id="entry-subcategories" class="category-children" role="group" aria-label="${t('二级分类')}" hidden></div>
      </div>
      ${categoryAdder()}
    </section></div>
    <div class="entry-footer">
    <div class="entry-note">
      <label><span class="sr-only">${t('备注')}</span><textarea name="note" maxlength="500" rows="1" placeholder="${t('填写备注')}">${escape(entry?.note ?? screen?.note ?? bill?.name ?? preset.note ?? '')}</textarea></label>
      ${entry ? icoButton('delete-entry', 'trash', t('删除流水'), `data-value="${entry.id}"`) : ''}
    </div>
    <div class="entry-footer-actions">
      ${bookChoice(independent)}
      ${entry && direction !== 'transfer' ? button('edit-template', t('存为模板'), `data-entry="${escape(entry.id)}"`, 'tickets', 'subtle') : ''}
      ${bill ? '' : `<label class="switch-line"><input type="checkbox" name="rememberMerchant">${t('记住此商户的分类')}</label>`}
      ${entry && direction !== 'transfer' ? button('bill-from-entry', t('设为固定账单'), `data-value="${escape(entry.id)}"`, 'calendar', 'subtle') : ''}
    </div>
    ${errorPlaceholder}</div>
    ${keypad(entry || screen || bill)}</form>`, quick ? 'quick-entry' : 'entry')
  const form = byId('entry-form')
  entryPositions.set(form, position)
  selectCategories(form, entry?.categoryId ?? screen?.categoryId ?? bill?.categoryId ?? preset.categoryId)
  updateEntryCurrency(form)
  refreshEntryQuote(form, true)
  if (preset.categoryId) {
    // Only scroll the category grid, leaving the amount and ledger in place.
    const grid = form.querySelector('.entry-categories')
    const tile = grid.querySelector('.category-children [aria-pressed="true"]') ?? grid.querySelector('.category-children .entry-cat')
    if (tile) grid.scrollTop = Math.max(0, tile.getBoundingClientRect().bottom - grid.getBoundingClientRect().bottom + 6)
  }
}

function keypad(single) {
  const key = (value, glyph = '', label = '') => `<button class="key" type="button" data-action="entry-key" data-value="${value}"${label ? ` aria-label="${label}"` : ''}>${glyph ? icon(glyph, 20) : value === '-' ? '−' : value}</button>`
  return `<div class="entry-keypad" aria-label="${t('数字键盘')}">
    ${['7', '8', '9'].map(value => key(value)).join('')}${key('erase', 'erase', t('删除一位'))}
    ${['4', '5', '6'].map(value => key(value)).join('')}${key('-', '', t('减号'))}
    ${['1', '2', '3'].map(value => key(value)).join('')}${key('+', '', t('加号'))}
    <button type="submit" class="key key-save" aria-label="${t('保存流水')}">${t('保存')}</button>
    ${single ? '<span></span>' : `<button class="key key-repeat" type="submit" value="repeat">${t('再记一笔')}</button>`}
    ${key('0')}${key('.', '', t('小数点'))}
  </div>`
}

function updateEntryCurrency(form) {
  const code = form.elements.currency.value
  form.querySelector('.currency-code').textContent = code || t('请选择币种')
  form.querySelector('.entry-symbol').textContent = code === 'USD' ? '$' : code ? '¥' : ''
  form.querySelector('[data-value="."]').disabled = code === 'JPY'
}

function pressEntryKey(form, value) {
  const input = form.elements.amount
  const current = input.value.normalize('NFKC').trim()
  const operand = current.split(/[+−-]/).at(-1)
  let next = current
  if (value === 'erase') next = current.slice(0, -1)
  else if (value === 'clear') next = ''
  else if (value === '+' || value === '-') {
    const before = current.replace(/[+−-]$/, '').trimEnd()
    if (/\d\.?$/.test(before)) next = before + (value === '-' ? '−' : '+')
  } else if (value === '.') {
    if (form.elements.currency.value !== 'JPY' && !operand.includes('.')) next = current + (operand ? '.' : '0.')
  } else if ((operand.split('.')[1]?.length ?? 0) < 2) {
    next = (operand === '0' ? current.slice(0, -1) : current) + value
  }
  if (next.length <= input.maxLength) {
    input.value = next
    input.setSelectionRange(next.length, next.length)
    input.scrollLeft = input.scrollWidth
  }
  formError('')
  refreshEntryQuote(form, false)
  // The category list can scroll the amount out of view while the keypad stays fixed.
  const content = form.querySelector('.entry-content')
  if (content.scrollTop > 0) content.scrollTop = 0
}

function entryDraft(form, minor = amountExpressionMinor(form.elements.amount.value, form.elements.currency.value)) {
  const data = form.elements
  const at = dateTime(`${data.day.value}T${data.time.value}`)
  const currency = data.currency.value
  if (!at || !currency || minor === null || minor <= 0) return null
  const previous = state.entries.find(item => item.id === form.dataset.id)
  const sameAmount = previous?.currency === currency && previous?.minor === minor
  const sameDay = previous?.at.slice(0, 10) === at.slice(0, 10)
  const preserve = sameAmount && sameDay
  return withQuotes({
    at, currency, minor, direction: data.direction.value,
    ...(data.book.value === 'separate' ? { independent: true } : {}),
    categoryId: data.direction.value === 'transfer' ? null : data.category.value || null,
    note: data.note.value.trim(),
    settlementYen: sameAmount ? previous.settlementYen : null,
    sourceRate: sameAmount ? previous.sourceRate : null,
    sourceKey: previous?.sourceKey ?? null,
    yen: preserve ? previous.yen : null,
    yuan: preserve ? previous.yuan : null,
    fx: sameDay ? previous.fx : {}
  }, quotesFor(at.slice(0, 10)))
}

function openScreenGuide() {
  openDialog(t('配置 iPhone 快捷指令'), `<div class="form-grid">
    <ol class="setup-steps">
      <li>${t('打开{0}，按提示添加。', `<a href="https://www.icloud.com/shortcuts/5c81ff9b141b47b0bb4c26487117fa79" target="_blank" rel="noopener">${t('屏幕记账快捷指令')}</a>`)}</li>
      <li>${t('在 iPhone「设置」进入「辅助功能」→「触控」→「轻点背面」→「轻点两下」，选择这个快捷指令。')}</li>
      <li>${t('在付款或收款详情上轻点背面两下，手机会回到主屏幕。打开小日账，点底部弹出的「粘贴屏幕账单」，再点系统的「粘贴」。')}</li>
      <li>${t('金额、币种、时间、商户会自动填好；同一商户会沿用上次的分类，常见店铺也会自动选分类。核对后点「保存」。')}</li>
    </ol>
    <div class="form-footer">
      ${button('screen-input', t('返回屏幕记账'))}
    </div></div>`)
}

function showScreenInput(unread = false) {
  hidePaste()
  openDialog(t('屏幕记账'), `<form id="screen-form" class="form-grid">
    <p class="fine">${t('{0}在付款或收款页面运行快捷指令后，可从剪贴板读取屏幕文字，也可以长按下方输入框粘贴。', unread ? t('没有读到剪贴板里的账单文字。') + ' ' : '')}</p>
    ${field(t('识别出的文字'), `<textarea name="screenText" maxlength="${screenTextLimit}" placeholder="${t('粘贴快捷指令识别出的账单文字')}" spellcheck="false"></textarea>`)}
    ${errorPlaceholder}
    <div class="form-footer">
      ${button('screen-guide', t('配置轻点背面'), '', '', 'leading')}
      ${button('screen-read', t('读取剪贴板'))}
      ${submitButton(t('识别并预填'))}
    </div></form>`)
}

function applyScreenText(text) {
  if (!text.trim()) {
    formError(t('这里还没有账单文字。运行快捷指令后再粘贴。'))
    return
  }
  const draft = parseScreenText(text)
  const match = findMerchantRule(state.features.merchants, draft.note, state.categories, draft.direction)
  const categoryId = match.categoryId ?? suggestCategory(draft, text, state.entries, state.categories)
  openEntry(null, { ...draft, note: match.note, merchant: draft.note, categoryId })
}

// Read the clipboard inside the tap itself; only show the manual paste form when that fails.
async function pasteFromScreen() {
  hidePaste()
  let text = ''
  try { text = await navigator.clipboard.readText() } catch { /* Denied, unsupported, or the paste prompt was dismissed. */ }
  if (dialog.open) return
  if (text.trim()) applyScreenText(text)
  else showScreenInput(true)
}

function hidePaste() {
  clearTimeout(pasteTimer)
  byId('quick-paste').hidden = true
}

function offerPaste() {
  if (!phone || dialog.open || state.selecting) return
  byId('quick-paste').hidden = false
  clearTimeout(pasteTimer)
  pasteTimer = setTimeout(hidePaste, 12000)
}

async function readScreenClipboard() {
  const form = byId('screen-form')
  if (!navigator.clipboard?.readText) return
  let text
  try {
    text = await navigator.clipboard.readText()
  } catch {
    // Safari also supports the system paste menu on the text area.
    return
  }
  if (dialog.open && byId('screen-form') === form) applyScreenText(text)
}

function quotePreview(form) {
  const text = byId('fx-preview')
  const expression = form.elements.amount.value.trim()
  const hasOperators = /[\d.]\s*[+−-]/.test(expression.normalize('NFKC'))
  form.classList.toggle('has-amount-expression', hasOperators)
  form.querySelector('.entry-clear').hidden = !expression
  if (!expression) { text.textContent = t('输入金额后查看换算'); return }
  const selected = form.elements.currency.value
  if (!selected) {
    text.textContent = t('选择币种后查看换算')
    return
  }
  const minor = amountExpressionMinor(expression, selected)
  const calculation = minor !== null && hasOperators
    ? `<strong class="entry-calculation">= ${money(minor, selected)}</strong>` : ''
  const draft = entryDraft(form, minor)
  const available = quotesFor(form.elements.day.value)
  const rateLabel = draft?.fx.CNY ?? available.CNY
  if (!draft) {
    text.innerHTML = calculation || (rateLabel ? `1 JPY ≈ ${rateLabel.rate} CNY<small>${t('参考汇率 · {0}', rateLabel.date)}</small>`
      : t('输入金额后查看换算'))
    return
  }
  const estimates = []
  if (selected !== 'JPY') estimates.push(draft.yen == null ? t('日元待换算') : `${draft.settlementYen != null ? t('日元实扣 ') : t('约 ')}${money(draft.yen, 'JPY')} JPY`)
  if (selected !== 'CNY') estimates.push(draft.yuan == null ? t('人民币待换算') : t('约 {0} CNY', money(draft.yuan, 'CNY')))
  const dates = [...new Set(Object.values(draft.fx).map(item => item.date))]
  text.innerHTML = `${calculation}${estimates.join(' · ')}${dates.length ? `<small>${t('参考汇率日期 · {0}', dates.join(' / '))}</small>` : `<small>${t('如需参考汇率，联网后会自动补齐')}</small>`}`
}

function refreshEntryQuote(form, network) {
  quotePreview(form)
  const day = form.elements.day.value
  if (!network || !dateTime(day)) return
  loadQuotes([day]).then(() => {
    if (dialog.open && byId('entry-form') === form && form.elements.day.value === day) quotePreview(form)
  }).catch(() => {})
}

async function refreshRates(showStatus = false) {
  if (!ratesTask) {
    const pending = state.entries.filter(entry => entry.yen == null || entry.yuan == null)
    ratesTask = (async () => {
      const days = pending.map(item => item.at.slice(0, 10))
      const today = todayTokyo()
      const forecast = state.independent && (state.features.bills.some(bill => bill.next && bill.independent && bill.currency !== state.currency) ||
        pending.some(entry => entry.independent && entry.currency !== state.currency && entry.at.slice(0, 10) > today))
      if (forecast) days.push(today)
      if (!days.length) return {}
      const before = forecast && JSON.stringify(quotesFor(today))
      await loadQuotes(days)
      const updated = pending.length ? await completeRates(pending.map(item => item.id), quotesFor) : 0
      const repriced = forecast && before !== JSON.stringify(quotesFor(today))
      if (updated || repriced) {
        const ledger = updated ? await readLedger() : null
        // A rate request may finish after the user has moved elsewhere.
        const position = captureEntryPosition()
        if (ledger) Object.assign(state, ledger)
        updateAfterEntry(position)
      }
      return { updated, repriced }
    })().finally(() => { ratesTask = null })
  }
  const { updated, repriced } = await ratesTask
  if (showStatus) toast(updated ? t('已补齐 {0} 笔汇率', updated) :
    t(repriced ? '参考汇率已更新' : '暂未获取到可补齐的参考汇率'))
}

const featureTitles = { goals: '储蓄目标', merchants: '商户规则', total: '总预算', budgets: '分类预算', bills: '固定账单' }
const cycleLabels = { weekly: '每周', monthly: '每月', yearly: '每年', once: '仅一次' }
const todayTokyo = () => tokyoNow().slice(0, 10)
const featureStore = list => list === 'total' ? 'budgets' : list
const featureItems = list => featureStore(list) === 'budgets'
  ? state.features.budgets.filter(item => (item.categoryId === null) === (list === 'total'))
  : list === 'bills' ? state.features.bills.filter(item => item.cycle !== 'once' || item.next)
  : state.features[list]

function dailyPlans(today) {
  const { goals } = state.features
  if (!goals.length && !state.features.budgets.length) return ''
  const budgets = budgetUsage(state.entries, state.categories, state.features.budgets, state.month)
  const total = budgets.find(b => !b.categoryId && b.currency === state.currency) ?? budgets.find(b => !b.categoryId)
  const allowance = dailyAllowance(total, state.month, today)
  const goal = goals.find(item => item.saved < item.minor) ?? goals[0]
  const warning = !masked && budgets.some(b => b.remaining < 0)
  const display = value => money(value, total.currency) + (state.currency === total.currency ? '' : ' ' + total.currency)
  const budgetLabel = !total ? t('分类预算') : masked ? t('总预算') : total.remaining < 0 ? t('超出 {0}', display(-total.remaining))
    : total.pending ? t('待换算') : allowance ? t('每天可用 {0}', display(allowance.minor)) : t('剩余 {0}', display(total.remaining))
  const percent = goal && Math.min(100, Math.floor(goal.saved / goal.minor * 100))
  return `<details id="daily-plans"${state.plansExpanded ? ' open' : ''}>
    <summary>${budgets.length ? `<span class="${warning ? 'over-budget' : ''}">${icon('wallet', 17)}${warning && !(total?.remaining < 0) ? t('预算已超出') : budgetLabel}</span>` : ''}
    ${goal ? `<span>${icon('prize', 17)}${t('储蓄目标')}${masked ? '' : ' ' + percent + '%'}</span>` : ''}${icon('down', 16)}</summary>
    ${budgetPanel(budgets, today)}${goalPanel(goals, theme)}</details>`
}

function budgetPanel(budgets, today) {
  if (!budgets.length) return ''
  const totals = budgets.filter(item => item.categoryId === null)
  const categories = budgets.filter(item => item.categoryId !== null)
  const control = totals.length ? button('manage-feature', t('管理'), 'data-value="total"', '', 'budget-action subtle')
    : button('edit-feature', t('设置'), 'data-list="total"', '', 'budget-action subtle')
  return `<section class="home-budget" aria-labelledby="home-budget-title">
    <div class="home-budget-head"><div class="home-budget-title"><h2 id="home-budget-title">${t('总预算')}</h2>
      ${state.range ? `<small>${formatDate(state.month, 'month')}</small>` : ''}</div>${control}</div>
    ${totals.length ? budgetRows(totals, today) : ''}
    ${categories.length ? `<details id="category-budget-details" class="budget-details"${state.budgetExpanded ? ' open' : ''}>
      <summary class="budget-disclosure"><span>${t('分类预算')}</span>${icon('down', 16)}</summary>
      <div class="category-budget-body">
        ${budgetRows(categories, today, true)}
        ${button('manage-feature', t('管理'), 'data-value="budgets"', '', 'budget-action subtle')}
      </div>
    </details>` : ''}
  </section>`
}

function budgetRows(budgets, today, categorized = false) {
  return `<ul class="feature-list">${budgets.map(budget => {
    const amount = value => money(value, budget.currency)
    const label = categorized ? importCategoryLabel(budget.categoryId) : budget.currency
    const over = budget.remaining < 0
    const allowance = dailyAllowance(budget, state.month, today)
    const used = Math.min(budget.spent / budget.minor, 1)
    const status = over ? t('超出 {0}', amount(-budget.remaining)) : t('剩余 {0}', amount(budget.remaining))
    return `<li class="budget-line${over ? ' over-budget' : ''}">
      ${categorized ? `<div class="budget-category">${escape(label)} <small>${budget.currency}</small></div>` : ''}
      <div class="budget-line-values">
        <span>${categorized ? '' : `<b>${budget.currency}</b> `}${t('已用 {0}', amount(budget.spent))}<span class="budget-limit"> / ${amount(budget.minor)}</span></span>
        <strong>${status}</strong>
      </div>
      <span class="budget-track" role="progressbar" aria-label="${escape((categorized ? label : t('总预算')) + ' · ' + budget.currency)}"
        aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(used * 100)}" aria-valuetext="${escape(status)}">
        ${meterFill(`budget:${budget.id}`, used)}
        ${categorized ? '' : budgetRoute(used)}</span>
      ${budget.pending ? `<small>${t('{0} 笔待换算', budget.pending)}</small>` : ''}
      ${allowance && !masked && !over ? `<small>${t('含今天还剩 {0} 天，每天可用 {1}', allowance.days, amount(allowance.minor))}</small>` : ''}
    </li>`
  }).join('')}</ul>`
}

function dueBills(includeUpcoming = false) {
  const keys = new Set(state.entries.map(entry => entry.sourceKey).filter(key => key?.startsWith('recurring:')))
  const today = todayTokyo()
  return state.features.bills.map(bill => {
    const due = bill.statements ? firstCardDue(bill, state.entries, state.features.bills, today) : firstUnpostedDate(bill, keys)
    return { bill: due ? cardBillAt(bill, due) : bill, due }
  })
    .filter(item => item.due && (item.due <= today || (includeUpcoming && item.bill.independent))).sort((a, b) => a.due.localeCompare(b.due))
}

const billControl = ({ bill, due }) => `data-value="${escape(bill.id)}" data-due="${due}"`
const billAmount = bill => bill.minor == null ? t('待出账') : bill.statements && !bill.minor ? t('按月填金额')
  : (bill.direction === 'income' ? '+' : '−') + money(bill.minor, bill.currency)

function billsPanel() {
  const due = dueBills()
  if (!due.length) return ''
  const single = due.length === 1 ? due[0] : null
  const summary = t('{0} 笔待确认', due.length)
  const amount = single ? billAmount(single.bill) +
    (single.bill.currency === state.currency ? '' : ` ${single.bill.currency}`) : ''
  const title = single && (single.bill.independent === true) !== state.independent
    ? bookLabel(single.bill.independent) + ' · ' + t('固定账单') : t('固定账单')
  return `<button class="due-reminder" type="button" data-action="${single ? 'review-bill' : 'review-due-bills'}" ${single ? billControl(single) : ''}>
    ${icon('calendar', 17)}<span>${title}</span><small>${summary}${amount ? ' · ' + amount : ''}</small>${icon('right', 15)}
  </button>`
}

function transitionDueReminder(previous, height) {
  const digest = main.querySelector('.book-digest')
  if (!previous || !digest || !allowsMotion.matches) return
  const current = digest.querySelector('.due-slot')
  if (current) {
    const summary = current.querySelector('.due-reminder small')
    if (summary.textContent !== previous.querySelector('.due-reminder small').textContent) {
      playMotion(summary, [{ opacity: .4, transform: 'translateY(3px)' }, { opacity: 1, transform: 'translateY(0)' }], 160)
    }
    return
  }
  previous.dataset.leaving = ''
  previous.inert = true
  previous.setAttribute('aria-hidden', 'true')
  previous.querySelector('.due-reminder').disabled = true
  digest.insertBefore(previous, digest.querySelector(':scope > #daily-plans, :scope > .ledger-local'))
  const animation = playMotion(previous, [
    { height: height + 'px', overflow: 'hidden', opacity: 1 },
    { height: '0px', overflow: 'hidden', opacity: 0 }
  ], 190)
  if (animation) animation.finished.then(() => previous.remove(), () => previous.remove())
  else previous.remove()
}

function openDueBills(due = dueBills()) {
  if (!due.length) return
  openDialog(t('待确认的固定账单'), `<div class="form-grid"><div>${due.map(occurrence => {
    const { bill, due } = occurrence
    return `<button type="button" class="feature-row" data-action="review-bill" ${billControl(occurrence)}>
      <span><strong>${escape(bill.name)}</strong><small>${bookLabel(bill.independent)} · ${dayLabel(due)} · ${billAmount(bill)} ${bill.currency}</small></span>
      ${icon('right', 15)}</button>`
  }).join('')}</div>
  <div class="form-footer">${button('manage-feature', t('管理'), 'data-value="bills"')}</div></div>`)
}

function manageFeature(list) {
  if (!Object.hasOwn(featureTitles, list)) return
  const rows = featureItems(list).map(item => {
    if (list === 'goals') return goalCard(item, theme)
    const category = item.categoryId ? importCategoryLabel(item.categoryId) : ''
    const title = list === 'total' ? item.currency : list === 'budgets' ? category : item.name || item.aliases[0]
    const sub = list === 'merchants' ? [...item.aliases, category].filter(Boolean).join(' · ')
      : [list === 'bills' ? bookLabel(item.independent) : '', (list === 'bills' ? billAmount(item) : money(item.minor, item.currency)) + ' ' + item.currency,
        list === 'bills' ? [t(cycleLabels[item.cycle]), item.next && !item.statements ? t('下次日期 {0}', dayLabel(item.next)) : '', category].filter(Boolean).join(' · ') : ''].filter(Boolean).join(' · ')
    return `<button type="button" class="feature-row" data-action="edit-feature" data-list="${list}" data-value="${escape(item.id)}">
      <span><strong>${escape(title)}</strong><small>${escape(sub)}</small></span>${icon('right', 15)}</button>`
  }).join('')
  openDialog(t(featureTitles[list]), `<div class="form-grid">${rows ? `<div>${rows}</div>` : `<p class="fine">${t('还没有设置任何项目。')}</p>`}
    <div class="form-footer">${button('edit-feature', t('添加'), `data-list="${list}"`, 'plus', 'primary')}</div></div>`)
}

function merchantCategoryOptions(selected) {
  const groups = ['expense', 'income'].map(direction => {
    const items = topCategories(direction).flatMap(root => [root, ...children(root.id)])
    return `<optgroup label="${directionLabel(direction)}">${items.map(item =>
      option(item.id, importCategoryLabel(item.id), selected)).join('')}</optgroup>`
  }).join('')
  return option('', t('未分类'), selected) + groups
}

function featureCategoryLabel(value, optional, direction) {
  const selected = state.categories.find(item => item.id === value && item.direction === direction)
  const label = selected ? importCategoryLabel(selected.id) : t(optional ? '未分类' : '选择分类')
  return `${selected ? categoryArt(selected.icon, 17, selected.name) : icon('tag', 17)}
    <span id="feature-category-value" class="ledger-category-label">${escape(label)}</span>${icon('down', 14)}`
}

function featureCategoryPicker(value, optional, direction = 'expense') {
  return `<div class="feature-category form-field" data-optional="${optional}" data-direction="${direction}">
    <span id="feature-category-label">${t('分类')}</span>
    <input type="hidden" name="category" value="${escape(value)}">
    <button type="button" class="ledger-category-toggle feature-category-toggle" data-action="feature-categories-toggle"
      aria-labelledby="feature-category-label feature-category-value" aria-controls="feature-category-picker" aria-expanded="false">${featureCategoryLabel(value, optional, direction)}</button>
    <section id="feature-category-picker" class="ledger-category-picker" aria-labelledby="feature-picker-title" hidden>
      <div class="ledger-picker-head"><h3 id="feature-picker-title">${t('选择分类')}</h3>
        ${button('feature-categories-close', t('完成'), '', '', 'subtle')}</div>
      <div class="ledger-category-options"></div>
    </section></div>`
}

function setFeatureCategoriesOpen(picker, open) {
  const trigger = picker.querySelector('.feature-category-toggle')
  const panel = picker.querySelector('.ledger-category-picker')
  const options = picker.querySelector('.ledger-category-options')
  const value = picker.querySelector('[name="category"]').value
  const optional = picker.dataset.optional === 'true'
  trigger.innerHTML = featureCategoryLabel(value, optional, picker.dataset.direction)
  trigger.setAttribute('aria-expanded', String(open))
  panel.hidden = !open
  if (!open) {
    options.innerHTML = ''
    trigger.focus({ preventScroll: true })
    return
  }
  const scroll = options.scrollTop
  options.innerHTML = (optional ? `<div class="category-strip">${categoryTile({ id: '', name: t('未分类'), icon: 'tag' }, !value, 'feature-category-pick')}</div>` : '') +
    categoryChoiceGroups([picker.dataset.direction], value, 'feature-category-pick', 'feature-filter-children')
  const children = options.querySelector('.category-children')
  if (children) placeCategoryChildren(children.parentElement)
  options.scrollTop = scroll
}

function cardPlanPicker(rootId) {
  const cards = children(rootId)
  if (!cards.length) return featureCategoryPicker(rootId, true)
  return `<fieldset class="feature-category card-plan"><legend>${t('选择信用卡')}</legend>
    <div class="category-strip">${[...cards, { id: rootId, name: t('不指定'), icon: 'credit-card' }].map(card =>
      `<label class="entry-cat"><input class="sr-only" type="radio" name="category" value="${escape(card.id)}"${card.id === rootId ? ' checked' : ''}>
        ${categoryArt(card.icon, 27, card.name)}<span>${escape(categoryName(card))}</span></label>`).join('')}
    </div></fieldset>`
}

function featureForm(list, id, source, plan) {
  if (!Object.hasOwn(featureTitles, list)) return
  const item = featureItems(list).find(rule => rule.id === id)
  if (id && !item) return
  if (item?.statements) return cardManager.editBill(item.id)
  if (list === 'goals') return goalForm(item)
  const merchant = list === 'merchants'
  const bill = list === 'bills'
  const direction = item?.direction ?? source?.direction ?? plan?.direction ?? 'expense'
  const independent = item || source ? (item ?? source).independent === true : Boolean(plan || state.independent)
  const currency = item?.currency ?? source?.currency ?? state.currency
  const categoryId = item?.categoryId ?? source?.categoryId ?? plan?.categoryId ?? ''
  const category = list === 'total' ? '' : merchant ? selectField(t('分类'), 'category', merchantCategoryOptions(categoryId))
    : plan?.kind === 'card' && categoryId ? cardPlanPicker(categoryId)
    : featureCategoryPicker(categoryId, bill, direction)
  const sourceDay = source?.at.slice(0, 10) ?? ''
  const suggestedStart = sourceDay ? nextFutureBillDate(sourceDay, todayTokyo(), 'monthly') ?? '' : ''
  const name = item?.name ?? plan?.name ?? (source ? (source.note.trim() || importCategoryLabel(source.categoryId)).slice(0, 120) : '')
  const minStart = sourceDay ? offsetDate(sourceDay, 1) : '1900-01-01'
  const start = item?.start ?? (source ? suggestedStart : plan ? planDay() : todayTokyo())
  // A posted series has already used its start date as an occurrence key.
  const repeating = source || item?.sourceEntryId || (item && item.next !== item.start)
  const cycles = billCycles.filter(cycle => cycle !== 'once' || !repeating)
  const selectedCycle = item?.cycle ?? (plan ? 'once' : 'monthly')
  const currencies = bill ? currencyOptions(currency) : ['JPY', 'CNY'].map(code => option(code, code, currency)).join('')
  const nameField = field(t(merchant ? '商户显示名称（选填）' : '账单名称'),
    `<input name="name" maxlength="120" value="${escape(name)}" ${bill ? 'required' : ''}>`)
  const amountFields = `<div class="form-pair">${selectField(t('币种'), 'currency', currencies)}
    ${field(t(bill ? '金额' : '每月预算金额'), `<input name="amount" inputmode="decimal" maxlength="24" value="${item || source ? amountText((item ?? source).minor, currency) : ''}" required>`)}</div>`
  openDialog(t(plan ? '添加计划' : item?.cycle === 'once' ? '计划收支' : featureTitles[list]),
    `<form id="feature-form" class="form-grid" data-list="${list}" data-id="${escape(id ?? '')}"${plan ? ' data-plan' : ''}
    data-source="${escape(source?.id)}" data-source-day="${sourceDay}" data-suggested-start="${suggestedStart}">
    ${bill ? `<div class="form-pair">${nameField}${selectField(t('收支类型'), 'direction',
      directionsFor(direction).map(([key, label]) => option(key, label, direction)).join(''))}</div>` : merchant ? nameField : ''}
    ${merchant ? field(t('商户别名（每行一个）'), `<textarea name="aliases" maxlength="12000" required>${escape(item?.aliases.join('\n') ?? '')}</textarea>`) : amountFields}
    ${bill ? `<div class="form-pair">${selectField(t('周期'), 'cycle', cycles.map(cycle => option(cycle, t(cycleLabels[cycle]), selectedCycle)).join(''))}
      ${field(t(plan || selectedCycle === 'once' ? '计划日期' : '首次入账日'), `<input name="start" type="date" min="${minStart}" max="9999-12-31" value="${start}" required>`)}</div>` : ''}
    ${category}
    ${bill ? `<div class="bill-book">${bookChoice(independent)}<p class="fine">${t(plan ? '计划在核对后才会生成流水。' : '按账本分开统计，独立收支不占用日常预算。')}</p></div>` : ''}
    ${errorPlaceholder}<div class="form-footer">
      ${item ? button('remove-feature', t('删除'), '', 'trash', 'danger leading') : ''}
      ${plan ? button('add-plan', t('返回')) : button('manage-feature', t('返回'), `data-value="${list}"`)}${submitButton(t('保存'))}</div></form>`)
}

function billFromEntry(id) {
  const entry = state.entries.find(item => item.id === id && item.direction !== 'transfer')
  if (!entry) return
  const existing = featureItems('bills').find(bill => bill.sourceEntryId === entry.id || entry.sourceKey?.startsWith(billKey(bill.id, '')))
  featureForm('bills', existing?.id, existing ? null : entry)
}

async function submitFeature(form) {
  const { list, id } = form.dataset
  const data = form.elements
  const previous = featureItems(list).find(item => item.id === id)
  if (id && !previous) { formError(t('设置已变化，请返回后重试。')); return }
  const item = { id: id || crypto.randomUUID(), categoryId: data.category?.value || null }
  if (list === 'budgets' && !item.categoryId) {
    formError(t('请选择预算分类。'))
    form.querySelector('.feature-category-toggle').focus()
    return
  }
  if (list === 'merchants') {
    item.name = data.name.value.trim()
    item.aliases = data.aliases.value.split(/\r?\n/).map(value => value.trim()).filter(Boolean)
  } else {
    item.currency = data.currency.value
    item.minor = amountMinor(data.amount.value, item.currency)
    if (list === 'goals') {
      item.name = data.name.value.trim()
      item.saved = amountMinor(data.saved.value, item.currency)
      if (!(item.minor > 0) || item.saved == null || item.saved < 0) {
        formError(t('请输入有效金额，目标金额须大于零，已存金额不能为负。'))
        return
      }
    }
    if (list === 'bills') {
      item.name = data.name.value.trim()
      if (data.direction.value === 'income') item.direction = 'income'
      if (data.book.value === 'separate') item.independent = true
      item.start = data.start.value
      item.cycle = data.cycle.value
      const { source, sourceDay, suggestedStart } = form.dataset
      if (sourceDay && item.start <= sourceDay) { formError(t('首次入账日须晚于原流水日期。')); return }
      item.sourceEntryId = previous?.sourceEntryId ?? (source || undefined)
      if (item.start === previous?.start) item.anchor = previous.anchor
      else if (sourceDay && item.start === suggestedStart) item.anchor = sourceDay
      item.next = item.start === previous?.start && item.cycle === previous?.cycle ? previous.next : item.start
    }
  }
  const result = await saveFeature(featureStore(list), item, previous)
  if (result !== 'saved') {
    formError(t(result === 'duplicate' ? (list === 'bills' ? '这笔流水已有固定账单。' : list === 'total' ? '该币种已有总预算。' : '已有相同的商户或分类预算。')
      : result === 'changed' ? '设置已变化，请返回后重试。' : '请检查填写的名称、分类、金额和日期。'))
    return
  }
  await refreshFeature(form)
  if (list === 'bills') refreshRates().catch(handleError)
}

async function refreshFeature(form) {
  const { list } = form.dataset
  const ledger = await readLedger()
  const active = dialog.open && byId('feature-form') === form
  const planned = active && form.hasAttribute('data-plan')
  if (planned) dialog.close()
  const position = captureEntryPosition()
  Object.assign(state, ledger)
  updateAfterEntry(position)
  if (planned) toast(t('计划已保存'))
  else if (active) manageFeature(list)
}

async function removeFeature(form) {
  const { list, id } = form.dataset
  if (!id || !confirm(t('删除这项设置？'))) return
  await deleteFeature(featureStore(list), id)
  await refreshFeature(form)
}

const driveMessages = {
  authorize: 'Google 授权已过期，请重新授权。',
  authorizing: '等待 Google 授权…',
  denied: 'Google 授权未完成，请重试。',
  syncing: '正在同步账本…',
  synced: '已同步',
  paused: '已暂停同步，本机仍可记账。',
  offline: '离线中，联网后会继续同步。',
  error: '同步暂未完成，本机数据已保留。',
  'google-unavailable': '暂时无法连接 Google，请重试。',
  'wrong-account': '请选择原来同步的 Google 账号。',
  'invalid-cloud': '云端账本无法读取，请保留本机备份。'
}

function driveSummary() {
  const message = t(driveMessages[driveStatus.phase] ?? (driveStatus.clientId ? '等待连接 Google Drive' : '尚未连接 Google Drive'))
  return driveStatus.phase === 'synced' && driveStatus.time
    ? `${message} · ${driveStatus.time.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}`
    : message
}

function paintDriveSettings() {
  const caption = byId('settings-drive-caption')
  if (caption) caption.textContent = driveSummary()
  const status = byId('drive-status')
  if (!status) return
  status.textContent = driveSummary()
  byId('drive-account').textContent = driveStatus.email
  const { authorized, clientId, phase, ready } = driveStatus
  const busy = phase === 'authorizing' || phase === 'syncing'
  const form = byId('drive-config-form')
  form.hidden = driveStatus.linked
  byId('drive-buttons').innerHTML = clientId
    ? `${authorized || busy ? button('drive-pause', t('暂停同步')) : ''}
      ${authorized ? button('drive-now', t('立即同步'), busy ? 'disabled' : '', '', 'primary')
        : button('drive-authorize', t(ready ? '连接 Google Drive' : '加载 Google 授权'), busy ? 'disabled' : '', '', 'primary')}`
    : ''
}

function openDriveSettings() {
  openDialog(t('Google Drive 同步'), `<div class="form-grid">
    <p class="fine">${t('流水、分类和账本设置先保存在本机，授权后也会同步到 Google Drive 的应用专用空间。')}</p>
    <p class="fine"><span id="drive-account"></span><br><span id="drive-status" role="status"></span></p>
    <form id="drive-config-form" class="form-grid">
      ${field(t('Google OAuth 客户端 ID'), `<input name="client" required type="text" spellcheck="false" autocapitalize="none" autocomplete="off" value="${escape(driveStatus.clientId)}">`)}
      <p class="fine"><a href="https://github.com/silverbullet522/xiaorizhang#google-drive-同步" target="_blank" rel="noopener">${t('客户端 ID 配置说明')}</a></p>
      ${errorPlaceholder}<div class="form-footer">${submitButton(t('保存客户端 ID'))}</div>
    </form>
    <div id="drive-buttons" class="form-footer"></div>
  </div>`)
  paintDriveSettings()
  prepareGoogle()
}

function submitDriveConfig(form) {
  if (!configureDrive(form.elements.client.value)) {
    formError(t('请输入以 .apps.googleusercontent.com 结尾的客户端 ID。'))
    return
  }
  formError('')
}

function settingsPage() {
  const row = (action, glyph, label, extra = '') => `<button class="settings-row" type="button" data-action="${action}" ${extra}>
    ${icon(glyph, 18)}<span>${label}</span>${icon('right', 14)}</button>`
  const group = (title, rows, caption = '') => `<section class="settings-group"><h2>${title}</h2>
    <div class="settings-rows">${rows}</div>${caption}</section>`
  const featureIcons = { goals: 'prize', total: 'wallet', budgets: 'chart-pie', bills: 'calendar', merchants: 'store' }
  return `<div class="settings-grid">
      ${group(t('常用设置'), `<button class="settings-row" type="button" data-action="seasons" aria-haspopup="dialog">
        ${icon('landscape')}<span>${t('四季主题')}<span id="season-label">${seasonLabel()}</span></span>${icon('right', 14)}</button>
        ${row('scenery', 'sparkle', t('天气与彩蛋'))}
        ${row('templates', 'tickets', t('常用记账'))}
        ${row('privacy', masked ? 'blind' : 'eye', t(masked ? '显示金额' : '隐藏金额'), `aria-pressed="${masked}"`)}
        <label class="settings-row settings-language">${icon('language', 19)}<span>${t('语言')}</span>
        <select id="app-language" aria-label="${t('语言')}">${Object.entries(languageOptions).map(([code, name]) => option(code, name, language)
          .replace('<option ', `<option lang="${code}" `)).join('')}</select></label>` +
        Object.entries(featureIcons).map(([list, glyph]) => row('manage-feature', glyph, t(featureTitles[list]), `data-value="${list}"`)).join(''))}
      ${group(t('应用与离线'), row('screen-guide', 'scan', t('配置屏幕记账')),
        `<p class="settings-note" id="settings-offline">${offlineDescription()}</p>
        ${standalone ? '' : `<p class="settings-note">${t('在 iPhone 的 Safari 里轻点「分享」→「添加到主屏幕」，开启「作为 Web App 打开」。')}</p>`}`)}
      ${group(t('数据与备份'),
        row('drive-settings', 'cloud', t('Google Drive 同步')) +
        row('export-backup', 'download', t('导出完整备份')) + row('export-backup-range', 'calendar', t('按日期导出')) +
        row('export-csv', 'ledger', t('按日期导出 CSV')) + row('pick-backup', 'upload', t('恢复备份')),
        `<p class="settings-note" id="settings-drive-caption">${driveSummary()}</p>`)}
      ${group(t('数据管理'), row('delete-entry-range', 'calendar', t('按日期删除流水')))}
      <div class="settings-rows settings-destructive">${row('clear-ledger', 'trash', t('清除所有数据'))}</div>
    </div>`
}

async function exportBackup(range) {
  const entries = range ? state.entries.filter(entry => within(entry, range)) : state.entries
  const date = range ? t('{0}至{1}', range.start, range.end) : tokyoNow().slice(0, 10)
  const file = new File([JSON.stringify(backupDocument({ ...state, entries, features: range ? null : state.features }))],
    t('小日账-{0}.json', date), { type: 'application/json' })
  return shareOrDownload(file, t('小日账备份'), t('备份文件已生成'))
}

async function shareOrDownload(file, title, message) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return true }
    catch (error) { if (error.name === 'AbortError') return false }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  const container = dialog.open ? dialog : main
  container.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  toast(message)
  return true
}

async function exportCsv(range) {
  const entries = state.entries.filter(entry => within(entry, range))
  const headers = ['日期', '收支类型', '币种', '原币金额', '分类', '备注', '折算日元', '折算人民币', '账本'].map(label => t(label))
  const csv = ledgerCsv(entries, headers, importCategoryLabel, directionLabel, entry => bookLabel(entry.independent))
  const file = new File([csv], `ledger-${range.start}_${range.end}.csv`, { type: 'text/csv;charset=utf-8' })
  return shareOrDownload(file, t('流水 CSV'), t('CSV 文件已生成'))
}

function openDataRange(operation) {
  const range = period()
  const current = tokyoNow().slice(0, 7)
  const previous = offsetDate(`${current}-01`, -1).slice(0, 7)
  const months = new Set([current, previous, range.start.slice(0, 7)])
  for (const entry of state.entries) months.add(entry.at.slice(0, 7))
  const choices = [...months].sort().reverse().map(month => {
    const prefix = month === current ? t('本月 · ') : month === previous ? t('上月 · ') : ''
    return option(month, prefix + formatDate(month, 'month'))
  }).join('')
  const deleting = operation === 'delete'
  const csv = operation === 'csv'
  openDialog(t(deleting ? '按日期删除流水' : csv ? '按日期导出 CSV' : '按日期导出'), `<form id="data-range-form" class="form-grid" data-operation="${operation}">
    ${selectField(t('快捷选择月份'), 'month', option('', t('选择整月')) + choices)}
    ${dateRangeFields(range)}
    <p class="fine">${t('按东京日期计算，包含起止两天。{0}', deleting || csv ? '' : t('备份包含所选流水与分类。恢复时按备份中有流水的日期替换。'))}</p>
    <p class="fine">${t('包含日常收支和独立收支。')}</p>
    <p id="data-range-count" class="fine" aria-live="polite"></p>
    ${errorPlaceholder}<div class="form-footer">${cancelButton()}${submitButton(t(deleting ? '下一步' : csv ? '导出 CSV' : '导出备份'))}</div>
  </form>`)
  updateDataRange(byId('data-range-form'))
}

function updateDataRange(form) {
  const range = dateRangeFromForm(form)
  const month = range && monthBounds(range.start.slice(0, 7))
  form.elements.month.value = month && month.start === range.start && month.end === range.end ? range.start.slice(0, 7) : ''
  const count = range && state.entries.filter(entry => within(entry, range)).length
  form.querySelector('#data-range-count').textContent = range ? t('所选范围有 {0} 笔流水', count) : ''
}

async function submitDataRange(form) {
  const range = dateRangeFromForm(form)
  if (!range) { formError(t(invalidDateRange)); return }
  if (form.dataset.operation !== 'delete') {
    const exported = await (form.dataset.operation === 'csv' ? exportCsv(range) : exportBackup(range))
    if (exported && byId('data-range-form') === form && dialog.open) dialog.close()
    return
  }
  const ids = state.entries.filter(entry => within(entry, range)).map(entry => entry.id)
  if (!ids.length) { formError(t('所选日期范围没有流水。')); return }
  if (!confirm(t('删除 {0} 至 {1} 的 {2} 笔流水？\n此操作无法撤销。', range.start, range.end, ids.length))) return
  const removed = await deleteEntriesInRange(range, ids)
  if (byId('data-range-form') === form && dialog.open) dialog.close()
  stopSelecting()
  await reload()
  toast(removed ? t('已删除 {0} 笔流水', removed) : t('所选流水已变化，请重新选择日期范围。'))
}

function openClearLedger() {
  openDialog(t('清除所有数据'), `<form id="clear-ledger-form" class="form-grid">
    <p>${t('将清除本机账本的 {0} 笔流水、自定义分类、分类修改和设置。', `<strong>${state.entries.length}</strong>`)}</p>
    ${driveStatus.linked ? `<p class="fine">${t('下次同步时，也会清除 Google Drive 中的同步账本。')}</p>` : ''}
    <p class="fine">${t('清除后会恢复预设分类和默认汇总币种。此操作无法撤销。')}</p>
    ${errorPlaceholder}<div class="form-footer">${cancelButton()}<button class="button danger" type="submit">${t('确认清除')}</button></div>
  </form>`)
}

async function submitClearLedger(form) {
  clearQuoteCache()
  await clearLedger()
  if (!importState?.saving) importState = null
  pendingBackup = null
  bulk = null
  state.month = tokyoNow().slice(0, 7)
  state.range = null
  state.independent = false
  dailyPeriod = null
  payday = 0
  try { localStorage.removeItem(paydayKey) } catch { /* in-memory only */ }
  state.categoryDirection = 'expense'
  state.statsDirection = 'expense'
  resetLedgerFilters()
  stopSelecting()
  hidePaste()
  if (byId('clear-ledger-form') === form && dialog.open) dialog.close()
  await reload()
  toast(t('所有账本数据已清除'))
}

function columnControl(label, name, headers, selected) {
  return selectField(label, name, option(-1, t('选择列'), selected) + headers.map((h, i) => option(i, h || t('第 {0} 列', i + 1), selected)).join(''))
}

function importMapping() {
  const { headers } = importState.table
  const opts = importState.options
  const column = (label, name) => columnControl(label, name, headers, opts[name])
  return `<form id="map-form" class="form-grid">
    <div class="form-pair">${column(t('日期与时间'), 'date')}
    ${selectField(t('金额列格式'), 'mode', option('signed', t('单一金额列'), opts.mode) + option('pair', t('分别有出金、入金列'), opts.mode))}</div>
    <div id="map-signed" class="form-pair" ${opts.mode === 'signed' ? '' : 'hidden'}>${column(t('金额'), 'amount')}${column(t('收支方向（选填）'), 'direction')}</div>
    <div id="map-pair" class="form-pair" ${opts.mode === 'pair' ? '' : 'hidden'}>${column(t('出金金额'), 'debit')}${column(t('入金金额'), 'credit')}</div>
    <div class="form-pair">${column(t('币种（选填）'), 'currency')}${selectField(t('未指定币种时使用'), 'fixedCurrency', currencyOptions(opts.fixedCurrency))}</div>
    <div class="form-pair">${column(t('分类（选填）'), 'category')}${column(t('备注（选填）'), 'note')}</div>
    ${column(t('账本（选填）'), 'book')}
    <p class="fine">${t('日期支持年/月/日或 Excel 日期。单一金额列未指定收支方向时，负数视为支出，正数视为收入。')}</p>
    <div class="form-footer">${submitButton(t('预览导入'))}</div>
    </form>`
}

function prepareImportPreview(options) {
  importState.preview = importRows(importState.table, options)
  importState.suggestCategory = createCategorySuggester(state.entries, state.categories)
}

function importEntryDraft(number, entry) {
  const direction = importState.overrides.get(number) ?? entry.direction
  const match = findMerchantRule(state.features.merchants, entry.note, state.categories, direction)
  const draft = { ...entry, note: match.note, direction,
    categoryId: (direction === entry.direction ? entry.categoryId : null) ?? match.categoryId }
  if (direction !== 'transfer' && !draft.categoryId) draft.categoryId = importState.suggestCategory(draft, draft.note) ?? importState.suggestCategory(draft, entry.note)
  return draft
}

function importCategoryLabel(id) {
  const category = state.categories.find(item => item.id === id)
  if (!category) return t('未分类')
  const parent = state.categories.find(item => item.id === category.parentId)
  return parent ? `${categoryName(parent)} / ${categoryName(category)}` : categoryName(category)
}

function importMatchDetails(match) {
  const { entry, number } = match
  return `<details class="import-match"><summary class="chip">${t('重复')}</summary>
    <small>${t(number == null ? '匹配账本中的流水' : '匹配文件中的第 {0} 行', number)}</small>
    <small>${escape(entry.note || directionLabel(entry.direction))}</small>
    <small>${escape(entry.at.replace('T', ' '))} · ${directionLabel(entry.direction)} · ${money(entry.minor, entry.currency)} ${entry.currency}</small>
  </details>`
}

function importPreview() {
  if (!importState.preview) return ''
  const rows = duplicatePreviews(importState.preview.filter(row => !row.ignored), state.entries)
  const ignored = importState.preview.length - rows.length
  const counts = { ready: rows.filter(row => row.entry && !row.duplicate).length, invalid: rows.filter(row => row.error).length, duplicate: rows.filter(row => row.duplicate).length }
  // Offered above and below the rows so a long preview never needs scrolling just to import.
  const confirm = button('confirm-import', t('导入 {0} 笔有效流水', counts.ready), counts.ready ? '' : 'disabled', '', 'primary')
  return `<section class="import-preview"><div class="import-top"><div class="import-counts">
    <span class="chip">${t('待导入 {0}', counts.ready)}</span><span class="chip">${t('重复 {0}', counts.duplicate)}</span><span class="chip">${t('有问题 {0}', counts.invalid)}</span>
    ${ignored ? `<span class="chip">${t('已忽略 {0} 条积分记录', ignored)}</span>` : ''}</div>
    ${rows.length ? confirm : ''}</div>
    <div>${rows.slice(0, importState.limit).map(({ number, entry, duplicate, match, error }) => {
      if (!entry) return `<div class="import-row"><span>${t('第 {0} 行', number)}</span><span class="form-error">${escape(t(error))}</span></div>`
      const { direction, categoryId, note } = duplicate ? entry : importEntryDraft(number, entry)
      const meta = t('第 {0} 行 · {1} · {2} {3}', number, entry.at.replace('T', ' '), money(entry.minor, entry.currency), entry.currency) + ' · ' + bookLabel(entry.independent)
      return `<div class="import-row"><div><strong>${escape(note || directionLabel(direction))}</strong><small>${meta}</small>
        ${duplicate ? '' : `<small class="import-category"${direction === 'transfer' ? ' hidden' : ''}>${escape(importCategoryLabel(categoryId))}</small>`}</div>
        ${duplicate ? importMatchDetails(match) : `<select class="control" aria-label="${t('第 {0} 行收支类型', number)}" data-import-row="${number}">
        ${directionsFor(direction).map(([id, label]) => option(id, label, direction)).join('')}</select>`}</div>`
    }).join('')}</div>
    ${!rows.length ? `<p class="fine">${ignored ? t('这张表只有已忽略的积分记录。') : t('这张表只有表头。')}</p>` : ''}
    <div class="form-footer">${rows.length > importState.limit ? button('more-import', t('显示更多'), '', '', 'leading') : ''}
    ${confirm}</div></section>`
}

function openImport() {
  const items = importState.file.sheetNames
  const statement = importState.table && statementColumns(importState.table.headers)
  openDialog(t('导入账单'), `<div class="form-grid">
    <div class="import-headline"><strong>${escape(importState.file.name)}</strong>${statement ? `<span class="chip">${t('已识别日文账单')}</span>` : ''}</div>
    ${items.length ? selectField(t('工作表'), 'sheet', items.map(name => option(name, name, importState.sheet)).join('')).replace('name="sheet"', 'id="sheet" name="sheet"') : ''}
    ${errorPlaceholder}
    ${importState.table && !statement ? importMapping() : ''}
    ${importPreview()}</div>`, 'wide')
  if (importState.error) formError(t(importState.error))
}

function chooseSheet(name) {
  importState.sheet = name
  importState.table = null
  importState.preview = null
  importState.overrides.clear()
  importState.limit = 40
  importState.error = ''
  try {
    importState.table = importState.file.table(name)
    if (statementColumns(importState.table.headers)) prepareImportPreview({})
    else importState.options = guessColumns(importState.table.headers)
  } catch (error) { importState.error = error.message }
  openImport()
}

function mappingSubmit(form) {
  const value = new FormData(form)
  const keys = ['date', 'amount', 'direction', 'debit', 'credit', 'currency', 'category', 'note', 'book']
  const options = { mode: value.get('mode'), fixedCurrency: value.get('fixedCurrency'), categories: state.categories, categoryName }
  for (const key of keys) options[key] = Number(value.get(key))
  const required = options.mode === 'pair' ? ['date', 'debit', 'credit'] : ['date', 'amount']
  if (required.some(key => options[key] < 0) || new Set(required.map(key => options[key])).size !== required.length) {
    formError(t('请选择不同的日期和金额列。'))
    return
  }
  importState.options = options
  importState.limit = 40
  importState.overrides.clear()
  prepareImportPreview(options)
  openImport()
}

async function confirmImport() {
  // Recompute from the current mapping so a changed select never imports an old preview.
  if (byId('map-form')?.dataset.dirty) { formError(t('列映射已更改，请重新预览。')); return }
  if (importState.saving) return
  importState.saving = true
  const controls = [...dialog.querySelectorAll('[data-action="confirm-import"]')]
  controls.forEach(item => { item.disabled = true })
  try {
    const rows = duplicatePreviews(importState.preview, state.entries).filter(row => row.entry && !row.duplicate)
    const createdAt = new Date().toISOString()
    const entries = rows.map(({ number, entry }) => withQuotes({
      ...importEntryDraft(number, entry), id: crypto.randomUUID(), createdAt
    }, quotesFor(entry.at.slice(0, 10))))
    const added = await addEntries(entries)
    dialog.close()
    await reload()
    if (added) {
      const mostRecent = entries.reduce((last, entry) => entry.at > last ? entry.at : last, '')
      // Keep every imported day visible, including a batch spanning two pay cycles.
      const oldest = entries.reduce((first, entry) => entry.at < first ? entry.at : first, mostRecent)
      dailyPeriod = null
      state.independent = entries.every(entry => entry.independent)
      selectPeriodFor(mostRecent.slice(0, 10))
      if (oldest.slice(0, 10) < period().start) state.range = { start: oldest.slice(0, 10), end: mostRecent.slice(0, 10) }
      resetLedgerFilters()
      go('home', true)
    }
    toast(t('已导入 {0} 笔流水', added))
    await refreshRates()
  } finally {
    importState.saving = false
    controls.forEach(item => { item.disabled = false })
  }
}

async function submitEntry(form, control) {
  const entry = entryDraft(form)
  if (!entry) { formError(t('请输入有效日期和正数金额（日元为整数，人民币和美元最多两位小数）。')); return }
  const previous = state.entries.find(item => item.id === form.dataset.id)
  const id = previous?.id ?? crypto.randomUUID()
  const createdAt = previous?.createdAt ?? new Date().toISOString()
  const repeat = !previous && control?.value === 'repeat'
  const record = { ...entry, id, createdAt }
  if (form.dataset.bill) {
    if (entry.at.slice(0, 10) > todayTokyo() && state.features.bills.find(item => item.id === form.dataset.bill)?.independent) {
      formError(t('入账日期不能晚于今天。'))
      return
    }
    if (!await postBill(form.dataset.bill, form.dataset.due, record)) {
      await reload()
      formError(t('这期账单已入账或设置已更改。'))
      return
    }
  } else {
    const remember = form.elements.rememberMerchant?.checked
    const merchant = remember ? { alias: form.dataset.merchant || entry.note, name: entry.note } : null
    if (remember && (!entry.categoryId || !merchant.name || merchant.name.length > 120)) {
      formError(t('记住商户前，请填写商户名称并选择分类。'))
      return
    }
    if (await saveEntry(record, merchant) === 'invalid') {
      formError(t('无法保存商户规则，请检查同名规则和分类。'))
      return
    }
  }
  const active = () => dialog.open && byId('entry-form') === form
  const firstToday = !previous && entry.at.startsWith(todayTokyo()) &&
    !state.entries.some(item => item.at.startsWith(entry.at.slice(0, 10)))
  const visitor = firstToday && scenery().cat !== 'off' ? calicoBadge(scenery().outfit, theme.country) : ''
  const ledger = await readLedger()
  if (!repeat && active()) await stampSaved(form, landmark(theme.country), visitor)
  const position = active() ? entryPositions.get(form) : null
  if (!repeat && active()) dialog.close()
  Object.assign(state, ledger)
  const otherBook = (entry.independent === true) !== state.independent
  if (!previous && !otherBook && !within(entry, period())) {
    selectPeriodFor(entry.at.slice(0, 10))
    clearDrill()
    if (state.view === 'home') {
      main.querySelector('[data-action="clear-drill"]')?.remove()
      updateHomeLedger()
    } else render()
  } else if (position) updateAfterEntry(position)
  else render()
  if (!previous) {
    const row = main.querySelector(`.transaction[data-value="${CSS.escape(id)}"]`)
    playMotion(row, [{ opacity: .25, transform: 'translateY(5px)' }, { opacity: 1, transform: 'translateY(0)' }], 200)
  }
  if (repeat && active()) {
    openEntry(null, null, null, { independent: entry.independent === true })
    stampSaved(byId('entry-form'), landmark(theme.country), visitor, true)
    const key = byId('entry-form').querySelector('.key-save')
    key.classList.add('saved-entry-key')
    key.insertAdjacentHTML('afterbegin', icon('check', 16))
    const mark = key.firstElementChild
    playMotion(mark, [{ opacity: .2, transform: 'scale(.68)' }, { opacity: 1, transform: 'scale(1)' }], 180)
    setTimeout(() => { mark.remove(); key.classList.remove('saved-entry-key') }, 700)
  }
  if (otherBook) {
    bookToast(t(entry.independent ? '已记入独立收支' : '已记入日常收支'), entry.independent === true, entry)
  } else toast(previous ? t('流水已更新') : t('流水已保存'), true)
  await refreshRates()
}

async function saveCategoryDraft(parentId, direction, value, chosenIcon, previous) {
  const name = previous && value === categoryName(previous) ? previous.name : value.normalize('NFKC').trim()
  if (!name || name.length > 24) return { error: t('请输入 1 到 24 个字符的名称。') }
  if (state.categories.some(item => item.id !== previous?.id && item.parentId === parentId && item.direction === direction && categoryName(item) === name)) {
    return { error: t('同级分类中已有这个名称。') }
  }
  const parent = state.categories.find(item => item.id === parentId)
  const icon = iconNames.has(chosenIcon) ? chosenIcon : startingIcon(previous ?? parent)
  const category = { id: previous?.id ?? crypto.randomUUID(), parentId, direction, name, icon }
  const result = await saveCategory(category, { editing: Boolean(previous) })
  if (result === 'duplicate') return { error: t('同级分类中已有这个名称。') }
  if (result === 'missing') return { error: t('分类已不存在，请关闭后重试。') }
  return { id: category.id }
}

async function submitCategory(form) {
  const previous = state.categories.find(item => item.id === form.dataset.id)
  if (form.dataset.id && !previous) { formError(t('分类已不存在，请关闭后重试。')); return }
  const direction = form.dataset.direction || form.elements.direction.value
  const result = await saveCategoryDraft(form.dataset.parent || null, direction, form.elements.name.value, form.dataset.icon, previous)
  if (result.error) { formError(result.error); return }
  state.categoryDirection = direction
  dialog.close()
  await reload()
  main.querySelector(`[data-action="category-edit"][data-value="${CSS.escape(result.id)}"]`)?.focus({ preventScroll: true })
  toast(t('分类已保存'))
}

async function deleteCategoryFromForm(control) {
  const form = control.form
  if (form.dataset.saving) return
  const category = state.categories.find(item => item.id === form.dataset.id)
  if (!category) return
  const childrenNotice = category.parentId === null ? t('其下的所有二级分类也会一并删除。\n') : ''
  if (!confirm(t('删除「{0}」？\n{1}相关流水会保留，并归为「未分类」。', categoryName(category), childrenNotice))) return

  form.dataset.saving = 'true'
  control.disabled = true
  try {
    const result = await deleteCategory(category.id)
    if (result?.removedIds.includes(state.ledgerCategory)) state.ledgerCategory = null
    await reload()
    if (byId('category-form') === form && dialog.open) dialog.close()
    const message = result ? t('分类已删除') : t('分类已不存在')
    toast(result?.uncategorized ? t('{0}，{1} 笔流水已归为未分类', message, result.uncategorized) : message)
  } finally {
    delete form.dataset.saving
    control.disabled = false
  }
}

function submitPeriod(form) {
  const range = dateRangeFromForm(form)
  if (!range) { formError(t(invalidDateRange)); return }
  state.range = range
  state.month = range.start.slice(0, 7)
  clearDrill()
  dialog.close()
  render()
}

function pickFile(id) {
  const input = byId(id)
  if (dialog.open) dialog.close()
  input.value = ''
  input.click()
}

const cardManager = createCardManager({ state, period, today: todayTokyo, openDialog, formError, saveFeature, deleteFeature,
  onSaved: async () => { await reload(); refreshRates().catch(handleError) } })

const openingDrafts = new WeakMap()
function setOpening() {
  const previous = openingFor()
  const value = previous?.minor
  const { currency } = state
  openDialog(t('期初余额'), `<form class="form-grid" id="opening-form" data-start="${period().start}" data-currency="${currency}">
    <div class="opening-amount">${field(formatDate(period().start) + ' · ' + currency, `<input name="amount" inputmode="decimal" maxlength="24" placeholder="0" value="${value == null ? '' : amountText(value, currency)}">`)}
      ${button('opening-sign', '±', `aria-label="${t('切换正负')}"`, '', 'subtle')}</div>
    <p class="fine">${t('填入当天第一笔收支前的余额，仅用于资金时间线，不计入收入。留空即可清除。')}</p>
    ${errorPlaceholder}<div class="form-footer">${cancelButton()}${submitButton(t('保存'))}</div></form>`)
  openingDrafts.set(byId('opening-form'), previous ?? null)
}

async function submitOpening(form) {
  const { start, currency } = form.dataset
  const id = start + '-' + currency
  const previous = openingDrafts.get(form)
  const text = form.elements.amount.value.trim()
  if (text) {
    const minor = amountMinor(text, currency)
    if (minor == null) return formError(t('请输入有效金额。'))
    const result = await saveFeature('openings', { id, start, currency, minor }, previous)
    if (result !== 'saved') return formError(t('设置已变化，请返回后重试。'))
  } else if (previous && await deleteFeature('openings', id, previous) === 'changed') {
    return formError(t('设置已变化，请返回后重试。'))
  }
  await reload()
  if (form.isConnected) showPayDetails()
}

function submitCycle(form) {
  payday = Number(form.elements.day.value)
  try { localStorage.setItem(paydayKey, String(payday)) } catch { /* in-memory only */ }
  if (!payday) dailyPeriod = null
  else dailyPeriod ??= { month: state.month, range: state.range?.payday ? null : state.range }
  selectPeriodFor(todayTokyo())
  clearDrill()
  dialog.close()
  render()
}

const templates = createTemplates({ state, openDialog, openEntry, formError, saveFeature, deleteFeature, moveTemplate, reload,
  field, selectField, featureCategoryPicker, bookChoice, bookLabel, importCategoryLabel, amountText, submitButton, errorPlaceholder })
bindTemplatePress(document, () => { hidePaste(); templates.show() })

const actions = {
  ...templates.actions,
  ...cardManager.actions,
  'set-opening': setOpening,
  'opening-sign': (_, control) => {
    const input = control.form.elements.amount
    const text = input.value.trim().normalize('NFKC')
    input.value = text.startsWith('-') ? text.slice(1) : '-' + text.replace(/^\+/, '')
    input.focus()
  },
  seasons: openSeasons,
  privacy: togglePrivacy,
  scenery: openScenery,
  'pet-calico': (_, control) => petCalico(control),
  album: ({ month, value, hidden }) => openAlbum(month || state.month, value, hidden === '1' || masked),
  'album-review': ({ month, value, hidden }, control) => openReview(month, value === 'year', hidden === '1' || masked, {
    month, mode: control.classList.contains('souvenir') ? 'tickets' : 'year', page: value === 'year' ? month.slice(0, 4) : month
  }),
  'album-back': () => {
    const source = reviewSources.get(dialog.querySelector('.review'))
    if (source) openAlbum(source.month, source.mode, byId('review-hide').checked, source.page)
  },
  'scene-option': ({ group, value }) => {
    chooseScenery(group, value)
    applyTheme()
    byId('scenery-options').querySelector(`[data-group="${group}"][aria-pressed="true"]`).focus({ preventScroll: true })
  },
  footprints: ({ value }) => openStamps(value || state.month),
  'stamp-month': ({ value }) => openStamps(value),
  'stamp-day': ({ value }) => {
    dialog.close()
    selectPeriodFor(value)
    actions['drill-day']({ start: value, end: value })
  },
  review: ({ value }) => openReview(state.month, value === 'year'),
  'review-mode': ({ value }, control) => {
    const review = control.closest('.review')
    openReview(review.dataset.month, value === 'year', byId('review-hide').checked, reviewSources.get(review))
  },
  'review-shift': ({ value }, control) => {
    const review = control.closest('.review')
    openReview(value, review.dataset.mode === 'year', byId('review-hide').checked, reviewSources.get(review))
  },
  'save-card': saveCard,
  'choose-country': ({ value }) => {
    saveCountry(value)
    applyTheme()
  },
  'choose-appearance': ({ value }) => {
    saveAppearance(value)
    applyTheme()
  },
  'choose-season': ({ value }) => {
    saveSeason(value)
    applyTheme()
    dialog.close()
    const scene = main.querySelector('.digest-today')
    if (scene) playMotion(scene, [{ opacity: .65 }, { opacity: 1 }], 360)
  },
  navigate: ({ value, focus }) => {
    resetLedgerFilters()
    go(value, focus === 'ledger')
  },
  add: () => openEntry(),
  'switch-book': ({ value }) => switchBook(value),
  'view-book': ({ value, date }) => switchBook(value, true, date),
  'move-selected': (_, control) => moveSelected(control),
  'pay-details': showPayDetails,
  'add-plan': newPlan,
  'plan-type': ({ value }) => {
    const item = separateShortcuts.find(shortcut => shortcut.id === value)
    featureForm('bills', null, null, item ? { ...shortcutDraft(item), name: t(item.label), kind: item.kind } : {})
  },
  'separate-add': ({ value }) => separateAdd(value),
  'separate-new': ({ value }) => separateAdd(value, true),
  edit: ({ value }) => openEntry(value),
  'entry-key': ({ value }) => pressEntryKey(byId('entry-form'), value),
  'entry-category': ({ value }, control) => {
    const form = byId('entry-form')
    const group = control.parentElement
    const opensChildren = control.getAttribute('aria-expanded') === 'false'
    const changed = control.getAttribute('aria-pressed') === 'false'
    selectCategories(form, value)
    const selected = Array.from(group.children).find(item => item.dataset.value === value)
    selected?.focus({ preventScroll: true })
    if (selected?.getAttribute('aria-expanded') === 'true') {
      selected.scrollIntoView({ block: 'nearest' })
      const panel = byId('entry-subcategories')
      panel.firstElementChild.scrollIntoView({ block: 'nearest' })
    }
    animateCategory(changed ? selected : null, opensChildren ? byId('entry-subcategories') : null)
  },
  'screen-paste': pasteFromScreen,
  'dismiss-paste': hidePaste,
  'screen-input': () => showScreenInput(),
  'screen-read': readScreenClipboard,
  'screen-guide': openScreenGuide,
  'delete-entry': ({ value }, control) => {
    if (!control.closest('.transaction-swipe')) {
      rememberDeletion(control)
      if (confirm(t('删除这笔流水？'))) return removeTransaction(control)
      return
    }
    // A native confirm() during touch pointerup interrupts the swipe on iOS.
    // Finish the gesture before committing via a separate, explicit action.
    if (!deletionPositions.has(control)) rememberDeletion(control)
    const position = deletionPositions.get(control)
    deletionPositions.delete(control)
    control.blur()
    openDialog(t('删除这笔流水？'), `<div class="form-footer">${cancelButton()}
      ${button('confirm-remove', t('删除'), `data-value="${escape(value)}"`, 'trash', 'danger')}</div>${errorPlaceholder}`)
    deletionPositions.set(dialog.querySelector('[data-action="confirm-remove"]'), position)
  },
  'confirm-remove': (_, control) => removeTransaction(control),
  'select-mode': () => {
    const starting = !state.selecting
    stopSelecting()
    state.selecting = starting
    hidePaste()
    refreshLedgerResults()
  },
  'toggle-select': ({ value }, control) => {
    if (!state.selected.delete(value)) state.selected.add(value)
    control.setAttribute('aria-pressed', String(state.selected.has(value)))
    selectionBar()
  },
  'select-all': () => {
    const rows = pickRows()
    const all = rows.every(row => state.selected.has(row.dataset.value))
    for (const row of rows) {
      if (all) state.selected.delete(row.dataset.value)
      else state.selected.add(row.dataset.value)
      row.setAttribute('aria-pressed', String(!all))
    }
    selectionBar()
  },
  'delete-selected': async (_, control) => {
    const ids = [...state.selected]
    if (!ids.length || !confirm(t('删除选中的 {0} 笔流水？删除后无法恢复。', ids.length))) return
    control.disabled = true
    await deleteEntries(ids)
    reserveLedgerSpace()
    stopSelecting()
    await reload()
    toast(t('已删除 {0} 笔流水', ids.length))
  },
  'category-new': ({ value }) => openCategoryForm({ parentId: value }),
  'category-edit': ({ value }) => openCategoryForm({ categoryId: value }),
  'category-delete': (_, control) => deleteCategoryFromForm(control),
  'category-add': ({ value }, control) => openCategoryAdder(control.closest('.category-picker'), value),
  'pick-icon': ({ value }, control) => {
    const holder = control.closest('[data-icon-holder]')
    holder.dataset.icon = value
    for (const choice of control.parentElement.children) choice.setAttribute('aria-checked', String(choice === control))
  },
  'category-add-cancel': (_, control) => { control.closest('.category-adder').hidden = true },
  'category-add-save': (_, control) => saveInlineCategory(control.closest('.category-picker')),
  'category-direction': ({ value }) => { state.categoryDirection = value; render() },
  'stats-direction': ({ value }) => { state.statsDirection = value; render() },
  'trend-page': ({ value }) => { state.trendPage = Number(value); render() },
  'ledger-search-toggle': () => setLedgerSearchOpen(!state.ledgerSearchOpen),
  'ledger-categories-toggle': () => setLedgerCategoriesOpen(!state.ledgerCategoriesOpen),
  'ledger-categories-close': () => setLedgerCategoriesOpen(false),
  'ledger-category-pick': ({ value }, control) => {
    const opensChildren = control.getAttribute('aria-expanded') === 'false'
    const changed = control.getAttribute('aria-pressed') === 'false'
    state.ledgerCategory = value === '*' ? null : value
    state.ledgerLimit = 60
    if (control.hasAttribute('aria-expanded')) {
      refreshLedgerCategories()
      const active = byId('ledger-category-options').querySelector('[aria-expanded="true"]')
      const children = byId('ledger-filter-children')
      active?.focus({ preventScroll: true })
      children?.firstElementChild?.scrollIntoView({ block: 'nearest' })
      animateCategory(changed ? active : null, opensChildren ? children : null)
    } else {
      setLedgerCategoriesOpen(false)
      if (changed) animateCategory(byId('ledger-category-toggle'))
    }
    refreshLedgerResults()
  },
  'ledger-direction': ({ value }, control) => {
    if (state.ledgerDirection === value) return
    state.ledgerDirection = value
    const category = state.categories.find(item => item.id === state.ledgerCategory)
    if (category && value !== 'all' && category.direction !== value) state.ledgerCategory = null
    state.ledgerLimit = 60
    for (const tab of control.parentElement.children) tab.setAttribute('aria-pressed', String(tab === control))
    refreshLedgerCategories()
    refreshLedgerResults()
  },
  'more-ledger': () => { state.ledgerLimit += 60; refreshLedgerResults() },
  'clear-drill': (_, control) => {
    state.ledgerDay = null
    state.ledgerLimit = 60
    if (document.activeElement === control) byId('ledger-title').focus({ preventScroll: true })
    control.remove()
    refreshLedgerResults()
  },
  'search-scope': () => { state.searchAll = !state.searchAll; state.ledgerLimit = 60; refreshLedgerResults() },
  'bulk-category': openBulkCategory,
  'bulk-direction': ({ value }) => { bulk.direction = value; bulk.categoryId = undefined; renderBulkCategory() },
  'bulk-pick': ({ value }, control) => {
    const changed = control.getAttribute('aria-pressed') === 'false'
    const rootSelected = state.categories.find(item => item.id === value)?.parentId === null
    bulk.categoryId = value || null
    renderBulkCategory()
    const picker = dialog.querySelector('.bulk-category')
    const selected = picker.querySelector(`[data-action="bulk-pick"][data-value="${CSS.escape(value)}"]`)
    selected?.focus({ preventScroll: true })
    if (changed) animateCategory(selected, rootSelected ? picker.querySelector('.category-children') : null)
  },
  'bulk-apply': (_, control) => applyBulkCategory(control),
  'insight-ledger': ({ start, end, category, shop, label }) => {
    resetLedgerFilters()
    if (start < period().start || end > period().end) {
      selectPeriodFor(start)
    }
    state.ledgerDay = { start, end, shop, label }
    state.ledgerCategory = category ?? null
    state.ledgerDirection = 'expense'
    go('home', true)
  },
  'drill-day': ({ start, end }) => {
    resetLedgerFilters()
    state.ledgerDay = { start, end }
    go('home', true)
  },
  'drill-category': ({ value }) => {
    resetLedgerFilters()
    state.ledgerCategory = value
    state.ledgerDirection = state.statsDirection
    go('home', true)
  },
  currency: async ({ value }) => {
    await saveCurrency(value)
    await reload()
    if (value === 'CNY' || state.independent) await refreshRates()
  },
  period: openPeriod,
  'month-prev': () => changeMonth(-1),
  'month-next': () => changeMonth(1),
  'this-month': () => {
    selectPeriodFor(todayTokyo())
    clearDrill()
    dialog.close()
    render()
  },
  'retry-rates': () => refreshRates(true),
  'pick-import': () => pickFile('file-import'),
  'more-import': () => {
    if (byId('map-form')?.dataset.dirty) { formError(t('列映射已更改，请重新预览。')); return }
    const position = dialog.scrollTop
    importState.limit += 40
    openImport()
    dialog.scrollTop = position
  },
  'confirm-import': () => confirmImport(),
  'export-backup': () => exportBackup(),
  'drive-settings': openDriveSettings,
  'drive-authorize': authorizeDrive,
  'drive-pause': pauseDrive,
  'drive-now': syncDriveNow,
  'export-backup-range': () => openDataRange('export'),
  'export-csv': () => openDataRange('csv'),
  'manage-feature': ({ value }) => manageFeature(value),
  'edit-feature': ({ list, value }) => featureForm(list, value),
  'remove-feature': (_, control) => removeFeature(control.form),
  'feature-categories-toggle': (_, control) => {
    const picker = control.closest('.feature-category')
    const open = control.getAttribute('aria-expanded') === 'false'
    setFeatureCategoriesOpen(picker, open)
    if (open) picker.querySelector('.category-children [aria-pressed="true"], [data-action="feature-category-pick"][aria-expanded="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  },
  'feature-categories-close': (_, control) => setFeatureCategoriesOpen(control.closest('.feature-category'), false),
  'feature-category-pick': ({ value }, control) => {
    const picker = control.closest('.feature-category')
    const hasChildren = control.hasAttribute('aria-expanded')
    const opensChildren = control.getAttribute('aria-expanded') === 'false'
    const changed = control.getAttribute('aria-pressed') === 'false'
    picker.querySelector('[name="category"]').value = value
    setFeatureCategoriesOpen(picker, hasChildren)
    if (hasChildren) {
      const active = picker.querySelector('[aria-expanded="true"][data-action="feature-category-pick"]')
      const children = picker.querySelector('.category-children')
      active?.focus({ preventScroll: true })
      active?.scrollIntoView({ block: 'nearest' })
      children?.firstElementChild?.scrollIntoView({ block: 'nearest' })
      animateCategory(changed ? active : null, opensChildren ? children : null)
    } else if (changed) animateCategory(picker.querySelector('.feature-category-toggle'))
  },
  'bill-from-entry': ({ value }) => billFromEntry(value),
  'review-due-bills': () => openDueBills(),
  'prior-bill': ({ value }) => openDueBills(dueBills(true).filter(item => item.bill.id === value)),
  'review-bill': ({ value, due }) => {
    const card = state.features.bills.find(item => item.id === value && item.statements)
    if (card && due) {
      const bill = cardBillAt(card, due)
      if (!bill.minor) return cardManager.actions['card-statement']({ value, due })
      return openEntry(null, null, { bill, due })
    }
    const occurrence = dueBills(true).find(item => item.bill.id === value && item.due === due)
    if (occurrence) openEntry(null, null, occurrence)
  },
  'delete-entry-range': () => openDataRange('delete'),
  'clear-ledger': openClearLedger,
  'pick-backup': () => pickFile('file-backup'),
  'confirm-restore': async (_, control) => {
    const request = pendingBackup
    if (!request) return
    control.disabled = true
    try {
      const { restored, latestDate, skippedDates, changed, goalsRestored, billsRestored, openingsRestored, templatesRestored } = await restoreLedger(request.backup, request.signature)
      const active = dialog.open && dialog.contains(control)
      if (changed) {
        await reload()
        if (active && pendingBackup === request) previewBackup(request.backup, true)
        return
      }
      if ([goalsRestored, billsRestored, openingsRestored, templatesRestored].some(value => value !== undefined)) {
        if (pendingBackup === request) pendingBackup = null
        if (active) dialog.close()
        await reload()
        const messages = []
        if (templatesRestored !== undefined) messages.push(t(templatesRestored ? '已恢复常用模板' : '本机已有模板，保留本机设置。'))
        if (openingsRestored !== undefined) messages.push(t(openingsRestored ? '已恢复期初余额' : '本机已有期初余额，保留本机设置。'))
        if (billsRestored !== undefined) messages.push(billsRestored ? t('已恢复 {0} 项计划', billsRestored) : t('本机已有账单计划，已保留本机设置。'))
        if (goalsRestored !== undefined) messages.push(t(goalsRestored ? '已恢复储蓄目标' : '本机已有储蓄目标，已保留本机设置。'))
        toast(messages.join(' · '))
        return
      }
      if (!restored) {
        const message = t('备份流水与其他日期的现有流水冲突，本次没有替换任何流水。')
        if (active) formError(message)
        else toast(message)
        return
      }
      if (pendingBackup === request) pendingBackup = null
      if (active) dialog.close()
      await reload()
      if (active && !dialog.open) {
        resetLedgerFilters()
        state.independent = request.backup.entries.every(entry => entry.independent)
        dailyPeriod = null
        selectPeriodFor(latestDate.slice(0, 10))
        go('home')
      }
      toast(t('已恢复 {0} 笔流水{1}', restored, skippedDates ? t('，跳过 {0} 个冲突日期', skippedDates) : ''))
    } finally { control.disabled = false }
  },
  close: () => dialog.close()
}

async function handleError(error) {
  console.error(error)
  formError(t('操作未完成，请检查设备存储后重试。'))
}

document.addEventListener('click', event => {
  const control = event.target.closest('[data-action]')
  if (!control || control.disabled || control.inert) return
  if (ignoreSwipeClick && event.detail && control.closest('.transaction-swipe, .ticket, [data-action="confirm-remove"]')) {
    // A horizontal drag can still generate a click after release.
    ignoreSwipeClick = false
    event.preventDefault()
    return
  }
  if (control === swipedRow?.firstElementChild) { showSwipedRow(); return }
  const { action, value, list } = control.dataset
  if (masked && (['edit', 'review-bill', 'card-statement', 'card-settings', 'set-opening', 'use-template'].includes(action) ||
      (action === 'edit-template' && (value || control.dataset.entry)) || (action === 'edit-feature' && value && list !== 'merchants')) &&
      !confirm(t('编辑时将显示这笔金额，继续吗？'))) return
  if (masked && ['export-backup', 'export-backup-range', 'export-csv'].includes(action) &&
      !confirm(t('备份和 CSV 包含真实金额，继续吗？'))) return
  try { Promise.resolve(actions[control.dataset.action]?.(control.dataset, control)).catch(handleError) }
  catch (error) { handleError(error) }
})

const forms = {
  'template-form': templates.submit,
  ...cardManager.forms,
  'opening-form': submitOpening, 'cycle-form': submitCycle,
  'drive-config-form': submitDriveConfig,
  'entry-form': submitEntry, 'category-form': submitCategory, 'period-form': submitPeriod, 'map-form': mappingSubmit,
  'data-range-form': submitDataRange, 'clear-ledger-form': submitClearLedger, 'feature-form': submitFeature,
  'screen-form': form => applyScreenText(form.elements.screenText.value)
}
dialog.addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.target
  if (form.dataset.saving) return
  form.dataset.saving = 'true'
  const control = event.submitter
  if (control) control.disabled = true
  try {
    formError('')
    await forms[form.id]?.(form, control)
  } catch (error) { handleError(error) }
  finally {
    delete form.dataset.saving
    if (control) control.disabled = false
  }
})

dialog.addEventListener('change', event => {
  const control = event.target
  if (control.form?.id === 'template-form' && control.name === 'direction') {
    control.form.querySelector('.feature-category').outerHTML = featureCategoryPicker(null, true, control.value)
    return
  }
  if (control.id === 'sheet') { chooseSheet(control.value); return }
  if (control.dataset.importRow) {
    const number = Number(control.dataset.importRow)
    const { entry } = importState.preview.find(item => item.number === number)
    importState.overrides.set(number, control.value)
    const draft = importEntryDraft(number, entry)
    const row = control.closest('.import-row')
    const category = row.querySelector('.import-category')
    category.hidden = draft.direction === 'transfer'
    category.textContent = importCategoryLabel(draft.categoryId)
    row.querySelector('strong').textContent = draft.note || directionLabel(draft.direction)
    return
  }
  const form = control.form
  if (control.name === 'category' && control.closest('.card-plan')) {
    const name = form.elements.name
    const selected = state.categories.find(item => item.id === control.value)
    // Keep custom bill names when switching cards.
    if (name.value === name.defaultValue) {
      name.value = name.defaultValue = selected?.parentId ? categoryName(selected) : t('信用卡还款')
    }
    return
  }
  if (form?.id === 'feature-form' && form.dataset.list === 'bills' && control.name === 'direction') {
    form.querySelector('.feature-category').outerHTML = featureCategoryPicker('', true, control.value)
    return
  }
  if (form?.id === 'feature-form' && control.name === 'cycle' && form.dataset.sourceDay) {
    if (form.elements.start.value === form.dataset.suggestedStart) {
      const next = nextFutureBillDate(form.dataset.sourceDay, todayTokyo(), control.value) ?? ''
      form.elements.start.value = form.dataset.suggestedStart = next
    }
    return
  }
  if (form?.id === 'data-range-form') {
    if (control.name === 'month' && control.value) {
      const { start, end } = monthBounds(control.value)
      form.elements.start.value = start
      form.elements.end.value = end
    }
    formError('')
    updateDataRange(form)
    return
  }
  if (form?.id === 'map-form') {
    form.dataset.dirty = 'true'
    if (control.name === 'mode') {
      byId('map-signed').hidden = control.value !== 'signed'
      byId('map-pair').hidden = control.value !== 'pair'
    }
    return
  }
  if (form?.id !== 'entry-form') return
  if (control.name === 'direction') selectCategories(form)
  if (control.name === 'day') form.querySelector('.entry-day-text').textContent = dayText(control.value)
  if (control.name === 'currency') updateEntryCurrency(form)
  if (['currency', 'day', 'time'].includes(control.name)) refreshEntryQuote(form, control.name !== 'time')
})

dialog.addEventListener('keydown', event => {
  const picker = event.target.closest('.feature-category')
  if (event.key === 'Escape' && picker?.querySelector('.feature-category-toggle')?.getAttribute('aria-expanded') === 'true') {
    event.preventDefault()
    setFeatureCategoriesOpen(picker, false)
    return
  }
  if (event.key !== 'Enter' || !event.target.matches('.category-adder input')) return
  // Enter must not submit the entry; while an IME is composing it only confirms the text.
  event.preventDefault()
  if (!event.isComposing && event.keyCode !== 229) saveInlineCategory(event.target.closest('.category-picker')).catch(handleError)
})

// The date chip shows its own text over an invisible native input; mouse users need the picker opened for them.
dialog.addEventListener('click', event => {
  if (!event.target.matches('.entry-day input') || !matchMedia('(pointer: fine)').matches) return
  try { event.target.showPicker() } catch { /* Older browsers fall back to the focused input. */ }
})

dialog.addEventListener('input', event => {
  const control = event.target
  if (control.form?.id === 'entry-form' && control.name === 'day') control.form.querySelector('.entry-day-text').textContent = dayText(control.value)
  if (control.form?.id === 'entry-form' && control.name === 'amount') refreshEntryQuote(control.form, false)
})

byId('file-import').addEventListener('change', async event => {
  const file = event.target.files?.[0]
  if (!file) return
  openDialog(t('导入账单'), `<p id="import-loading" class="fine">${t('正在读取文件…')}</p>`)
  const indicator = byId('import-loading')
  try {
    const parsed = await readFile(file)
    if (dialog.open && byId('import-loading') === indicator) {
      importState = { file: parsed, overrides: new Map() }
      chooseSheet(parsed.sheetNames[0])
    }
  } catch (error) {
    if (dialog.open && byId('import-loading') === indicator) {
      openDialog(t('导入账单'), `<p class="form-error">${escape(error.message ? t(error.message) : t('无法读取这个表格。'))}</p>`)
    }
  } finally { if (event.target.files?.[0] === file) event.target.value = '' }
})

function previewBackup(backup, changed = false) {
  if (!backup.entries.length) {
    const { billsRestored, goalsRestored, openingsRestored, templatesRestored } = pendingFeatureRestore(state.features, backup.features)
    const details = []
    if (templatesRestored !== undefined) details.push(templatesRestored
      ? t('将恢复 {0} 个常用模板。', templatesRestored) : t('本机已有模板，保留本机设置。'))
    if (openingsRestored !== undefined) details.push(openingsRestored
      ? t('将恢复 {0} 项期初余额。', openingsRestored) : t('本机已有期初余额，保留本机设置。'))
    if (billsRestored !== undefined) details.push(billsRestored
      ? t('将恢复 {0} 项未完成的账单计划。', billsRestored) : t('本机已有账单计划，已保留本机设置。'))
    if (goalsRestored !== undefined) details.push(goalsRestored
      ? t('将恢复 {0} 个储蓄目标。', backup.features.goals.length) : t('本机已有储蓄目标，已保留本机设置。'))
    if (!details.length) details.push(t('备份中没有流水、未完成的账单计划或储蓄目标。'))
    const canRestore = billsRestored || goalsRestored || openingsRestored || templatesRestored
    // Never restore a list excluded from this preview, even if another tab clears it before confirmation.
    const features = { ...backup.features }
    if (!billsRestored) features.bills = []
    if (!goalsRestored) features.goals = []
    if (!openingsRestored) features.openings = []
    if (!templatesRestored) features.templates = []
    pendingBackup = canRestore ? { backup: { ...backup, features } } : null
    openDialog(t(canRestore ? '确认恢复备份' : '恢复备份'), `<div class="form-grid">
      ${details.map(message => `<p>${message}</p>`).join('')}
      ${canRestore ? `<p class="fine">${t('这份备份没有流水。恢复时会保留本机已有的数据和设置。')}</p>` : ''}
      ${errorPlaceholder}<div class="form-footer">${canRestore
        ? cancelButton() + button('confirm-restore', t('恢复备份'), '', '', 'primary')
        : button('close', t('关闭'))}</div></div>`)
    return
  }
  const plan = planBackupRestore(state.entries, backup.entries)
  pendingBackup = { backup, signature: restorePlanSignature(plan) }
  const labels = { add: '新增', replace: '替换', skip: '跳过（日期冲突）' }
  openDialog(t('确认恢复备份'), `<div class="form-grid">
    ${changed ? `<p class="form-error">${t('账本已变化，已更新恢复预览。请重新确认。')}</p>` : ''}
    <p>${t('备份包含 {0} 笔流水，共 {1} 个日期。', backup.entries.length, plan.changes.length)}</p>
    <div class="restore-days" tabindex="0" role="region" aria-label="${t('按日期预览')}">
      <table><thead><tr><th scope="col">${t('日期')}</th><th scope="col">${t('处理方式')}</th>
        <th scope="col">${t('本机笔数')}</th><th scope="col">${t('备份笔数')}</th></tr></thead>
        <tbody>${plan.changes.map(item => `<tr><th scope="row">${dayLabel(item.date)}</th>
          <td>${t(labels[item.action])}</td><td>${item.previous}</td><td>${item.incoming}</td></tr>`).join('')}</tbody>
      </table></div>
    <p class="fine">${t('只替换预览中标为「替换」的日期。')} ${t('包含日常收支和独立收支。')}</p>
    ${errorPlaceholder}<div class="form-footer">${cancelButton()}
      ${button('confirm-restore', t('按日期恢复'), plan.entries.length ? '' : 'disabled', '', 'danger')}</div></div>`)
}

byId('file-backup').addEventListener('change', async event => {
  const file = event.target.files?.[0]
  if (!file) return
  pendingBackup = null
  try {
    if (file.size > 32 * 1024 * 1024) throw new Error(t('备份文件超过 32 MB。'))
    const backup = validateBackup(JSON.parse(await file.text()))
    if (event.target.files?.[0] !== file) return
    previewBackup(backup)
  } catch {
    if (event.target.files?.[0] === file) openDialog(t('恢复备份'), `<p class="form-error">${t('无法读取备份。请选择由小日账导出的有效 JSON 文件。')}</p>`)
  } finally { if (event.target.files?.[0] === file) event.target.value = '' }
})

function updateConnectivity() {
  chrome()
  syncDriveNow()
  if (navigator.onLine) refreshRates().catch(handleError)
}
window.addEventListener('online', updateConnectivity)
window.addEventListener('offline', updateConnectivity)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(calendarTimer); hiddenAt = Date.now(); hidePaste(); return }
  refreshCalendar()
  // Coming back from another app usually means a shortcut just copied a payment screen.
  if (Date.now() - hiddenAt > 1500) offerPaste()
  queueDriveSync(0)
  reload().then(() => refreshRates()).catch(handleError)
})
document.addEventListener('keydown', event => {
  if (event.isComposing || event.keyCode === 229 || dialog.open) return
  if (event.key === 'Escape') {
    if (swipedRow) {
      event.preventDefault()
      resetEntrySwipe()
    } else if (state.ledgerSearchOpen && ['ledger-search', 'ledger-search-toggle'].includes(event.target.id)) {
      event.preventDefault()
      setLedgerSearchOpen(false)
    } else if (state.ledgerCategoriesOpen && (event.target.id === 'ledger-category-toggle' || byId('ledger-category-picker')?.contains(event.target))) {
      setLedgerCategoriesOpen(false)
    } else if (state.selecting) { stopSelecting(); refreshLedgerResults() }
  }
  // Search runs as you type; Enter just puts the phone keyboard away.
  if (event.key === 'Enter' && event.target.id === 'ledger-search') event.target.blur()
})

main.addEventListener('toggle', event => {
  if (event.target.id === 'daily-plans') state.plansExpanded = event.target.open
  if (event.target.id === 'category-budget-details') state.budgetExpanded = event.target.open
}, true)

main.addEventListener('change', event => {
  const control = event.target
  if (control.id !== 'app-language' || control.value === language) return
  try {
    saveLanguage(control.value)
    applyLanguage()
    render()
    byId('app-language').focus({ preventScroll: true })
  } catch (error) {
    control.value = language
    handleError(error)
  }
})

main.addEventListener('input', event => {
  if (event.target.id !== 'ledger-search') return
  state.ledgerQuery = event.target.value
  state.ledgerLimit = 60
  refreshLedgerResults()
})

document.addEventListener('pointerdown', event => {
  if (!byId('quick-paste').hidden && !event.target.closest('#quick-paste')) hidePaste()
  beginSwipe(event)
})
document.addEventListener('pointermove', moveTicketSwipe, { passive: true })
document.addEventListener('pointerup', finishTicketSwipe)
document.addEventListener('pointercancel', finishTicketSwipe)
document.addEventListener('pointermove', moveEntrySwipe, { passive: true })
document.addEventListener('pointerup', finishEntrySwipe)
document.addEventListener('pointercancel', finishEntrySwipe)
setInterval(() => {
  if (!document.hidden && navigator.onLine) refreshRates().catch(handleError)
}, 5 * 60 * 1000)

driveEvents.addEventListener('status', paintDriveSettings)
driveEvents.addEventListener('ledger', () => {
  const search = byId('ledger-search')
  if (search && document.activeElement === search && state.view === 'home') {
    readLedger().then(ledger => {
      Object.assign(state, ledger)
      if (byId('ledger-results')) refreshLedgerResults()
    }).catch(handleError)
  } else reload().catch(handleError)
})
setInterval(() => { if (!document.hidden) syncDriveNow() }, 60000)

function applyLanguage() {
  document.documentElement.lang = language
  document.title = t('小日账')
  document.querySelector('meta[name="description"]').content = t('小日账，适合 iPhone 的个人收支账本。')
  byId('mobile-nav').setAttribute('aria-label', t('主要导航'))
  byId('select-bar').setAttribute('aria-label', t('多选操作'))
  byId('notice').textContent = ''
  const loading = main.querySelector('.initial')
  if (loading) loading.textContent = t('正在打开账本…')
  byId('quick-paste').innerHTML = `<button type="button" class="quick-paste-main" data-action="screen-paste">${t('{0}粘贴屏幕账单', icon('scan', 18))}</button>
    <button type="button" class="quick-paste-close" data-action="dismiss-paste" aria-label="${t('关闭')}">${icon('close', 16)}</button>`
}

async function start() {
  initializeLanguage()
  watchScenery()
  bindCharts(main)
  const pinHeader = () => root.classList.toggle('scrolled', window.scrollY > 8)
  if (window.ResizeObserver) {
    const header = byId('topbar')
    new ResizeObserver(() => root.style.setProperty('--top-height', header.offsetHeight + 'px')).observe(header)
  }
  window.addEventListener('scroll', pinHeader, { passive: true })
  window.addEventListener('scroll', trimLedgerSpace, { passive: true })
  window.addEventListener('resize', trimLedgerSpace)
  pinHeader()
  refreshCalendar()
  darkMode.addEventListener('change', applyTheme)
  allowsMotion.addEventListener('change', applyTheme)
  window.addEventListener('storage', event => {
    if ([seasonKey, countryKey, appearanceKey, sceneryKey, null].includes(event.key)) applyTheme()
    if ((event.key === privacyKey || event.key === null) && syncPrivacy()) {
      const review = dialog.open && dialog.querySelector('.review')
      if (review) openReview(review.dataset.month, review.dataset.mode === 'year', byId('review-hide').checked, reviewSources.get(review))
      else if (dialog.open && !dialog.querySelector('form') && dialog.querySelector('.goal-card, .feature-row, .travel-album, .pay-details, .pay-row, .card-manager, .template-sheet')) dialog.close()
      render()
    }
  })
  window.addEventListener('pageshow', event => {
    if (event.persisted) refreshCalendar()
  })
  applyLanguage()
  try {
    await reload()
    initializeDrive().catch(handleError)
    offerPaste()
    refreshRates().catch(handleError)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
        offlineReady = true
        chrome()
      }).catch(error => console.warn(t('离线缓存暂时不可用'), error))
    }
  } catch (error) {
    console.error(error)
    chrome()
    main.innerHTML = `<div class="panel"><h1>${t('无法打开账本')}</h1><p class="fine">${t('请检查浏览器是否允许本地存储，然后重新打开应用。')}</p></div>`
  }
}
start()
