import { amountMinor, cardCategoryId, dateTime } from './core.mjs'
import { cardCalendar, cardDueDate } from './cashflow.mjs'
import { firstUnpostedDate } from './features.mjs'
import { categoryName, formatDate, t } from './i18n.mjs'
import { shiftMonth } from './journal.mjs'
import { displayMoney as money, masked } from './privacy.mjs'
import { button, categoryArt, currencyOptions, escape, icoButton, icon, option } from './ui.mjs'

function cardCategories(categories) {
  const root = categories.find(item => (item.presetId ?? item.id) === cardCategoryId)
  return root ? categories.filter(item => item.parentId === root.id) : []
}

const schedule = (state, bill) => cardCalendar(bill, state.entries, state.features.bills)
const dueDay = bill => Number((bill.anchor ?? bill.start).slice(8))
const inputAmount = (amount, currency) => amount == null ? '' : currency === 'JPY' ? String(amount) : (amount / 100).toFixed(2)

function cardLabel(card, name) {
  return masked ? icon('credit-card', 22) + escape(t('信用卡还款')) :
    categoryArt(card?.icon ?? 'credit-card', 28, card?.name) + escape(categoryName(card) || name)
}

function cardRow(bill, card, period, today, month) {
  const { due, entry, plan, inactive } = period
  const payment = entry ?? plan ?? period.bill
  const paid = entry && entry.at.slice(0, 10) <= today
  const needsAmount = !entry && !plan && !inactive && payment.minor == null
  const state = inactive ? (card ? t('尚未开始') : t('请重新选卡')) : paid ? t('已还')
    : needsAmount ? t('待出账') : plan ? t('已有还款计划') : payment.minor === 0 ? t('无需还款') : t('待还')
  const link = `data-value="${escape(bill.id)}" data-month="${month}"`
  const action = entry ? 'edit' : plan ? 'edit-feature' : inactive ? 'card-settings' : 'card-statement'
  const attrs = entry || plan ? `data-value="${escape(payment.id)}" data-list="bills"` : `${link} data-due="${due}"`
  const amount = masked ? '••••' : !payment || needsAmount ? '' :
    money(payment.minor, payment.currency) + ' ' + payment.currency
  const when = entry ? entry.at.slice(0, 10) : inactive ? bill.start : due
  const settled = !masked && (paid || payment?.minor === 0)
  const overdue = !masked && !settled && !inactive && when < today
  const allowReview = period.bill?.minor > 0 && !masked
  return `<section class="card-month">
    <div class="pay-split">
      <b>${cardLabel(card, bill.name)}</b>
      ${icoButton('card-settings', 'settings', t('还款设置'), link)}
    </div>
    <button type="button" class="card-amount" data-action="${action}" ${attrs}>
      <span><small>${formatDate(when, 'short')}</small>
        <span class="${settled ? 'benefit' : overdue ? 'overdue' : ''}">${masked ? t('信用卡还款') : state}${overdue ? ' · ' + t('已过还款日') : ''}</span></span>
      <strong>${amount || (needsAmount ? t('填金额') : '')}</strong>${icon('right', 15)}
    </button>
    ${allowReview ? button('review-bill', t(due > today ? '提前入账' : '核对入账'), `${link} data-due="${due}"`, 'check', 'subtle') : ''}
  </section>`
}

function monthlyCard(item, cards) {
  return !item.statements && item.independent && item.direction !== 'income' && item.next &&
    item.cycle === 'monthly' && cards.some(card => card.id === item.categoryId)
}

export function cardList(state, month, today) {
  const cards = cardCategories(state.categories)
  const bills = state.features.bills
  const schedules = bills.filter(item => item.statements)
  const fixed = bills.filter(item => monthlyCard(item, cards) && !schedules.some(bill => item.categoryId === bill.categoryId))
  const rows = schedules.map(bill => ({ bill, item: schedule(state, bill).at(month) }))
    .sort((a, b) => a.item.due.localeCompare(b.item.due))
    .map(({ bill, item }) => cardRow(bill, cards.find(card => card.id === bill.categoryId), item, today, month)).join('')
  const arrow = delta => {
    const target = shiftMonth(month, delta)
    return icoButton('card-manager', delta < 0 ? 'left' : 'right', t(delta < 0 ? '上个月' : '下个月'),
      target ? `data-month="${target}"` : 'disabled')
  }
  const available = cards.some(card => ![...schedules, ...fixed].some(bill => bill.categoryId === card.id))
  return `<div class="card-manager">
    <div class="journal-period">${arrow(-1)}<strong>${formatDate(month, 'month')}</strong>${arrow(1)}</div>
    ${rows || `<p class="fine">${t('设定每月还款日，出账后再填本期金额。')}</p>`}
    ${fixed.map(item => `<button type="button" class="feature-row" data-action="card-settings" data-value="${escape(item.id)}">
      <span><strong>${cardLabel(cards.find(card => card.id === item.categoryId), item.name)}</strong>
      <small>${t('固定账单')} · ${t('改为按月填金额')}</small></span>${icon('right', 16)}</button>`).join('')}
    ${cards.length ? '' : `<p class="fine">${t('请先在信用卡还款分类下添加卡片。')}</p>`}
    ${available ? `<div class="form-footer">${button('card-settings', t('添加信用卡'), `data-month="${month}"`, 'plus', 'primary')}</div>` : ''}
  </div>`
}

const field = (label, input) => `<label class="form-field">${label}${input}</label>`
const footer = (month, remove = '') => `<p role="alert" class="form-error"></p><div class="form-footer">${remove}
  ${button('card-manager', t('返回'), `data-month="${month}"`)}<button type="submit" class="button primary">${t('保存')}</button></div>`

function amountField(amount, currency = '') {
  return field(t('本期还款金额') + (currency ? ' · ' + currency : ''),
    `<input name="amount" inputmode="decimal" maxlength="30" value="${inputAmount(amount, currency)}" placeholder="${t('待出账')}">`) +
    `<p class="fine">${t('留空表示待出账，填 0 表示本期无需还款。')}</p>`
}

// Keep the calendar selection on each form. After saving, return to that
// month even if the main ledger is showing a pay period across two months.
export function createCardManager({ state, period, today, openDialog, formError, saveFeature, deleteFeature, onSaved }) {
  const findBill = id => state.features.bills.find(item => item.id === id)
  const changed = () => formError(t('设置已变化，请返回后重试。'))
  // Pass the version the user saw into saveFeature's conflict check.
  let editing
  function activeMonth() {
    const { start, end } = period()
    const now = today()
    return (start <= now && now <= end ? now : start).slice(0, 7)
  }
  function show({ month = activeMonth() } = {}) {
    openDialog(t('信用卡管理'), cardList(state, month, today()))
  }
  function editBill(value, month = activeMonth()) {
    const bill = findBill(value)
    const cards = cardCategories(state.categories)
    const fixed = bill && monthlyCard(bill, cards)
    if (value && !bill?.statements && !fixed) return
    if (fixed) {
      const first = firstUnpostedDate(bill, new Set(state.entries.map(item => item.sourceKey)))
      if (!first) return
      month = first.slice(0, 7)
    }
    const options = cards.filter(card => bill?.categoryId ? card.id === bill.categoryId :
      !state.features.bills.some(item => item.categoryId === card.id && (item.statements || monthlyCard(item, cards))))
    const day = bill ? dueDay(bill) : 27
    const remove = bill?.statements ? button('card-remove', t('删除'), '', 'trash', 'danger leading') : ''
    editing = bill
    openDialog(t(bill ? '还款设置' : '添加信用卡'), `<form class="form-grid" id="card-settings-form" data-id="${escape(value)}" data-month="${month}">
      ${field(t('选择信用卡'), `<select name="category" required>${options.map(card => option(card.id, categoryName(card), bill?.categoryId)).join('')}</select>`)}
      <div class="form-pair">
        ${field(t('每月还款日'), `<select name="day">${Array.from({ length: 31 }, (_, n) => option(n + 1, n + 1, day)).join('')}</select>`)}
        ${field(t('币种'), `<select name="currency"${bill ? ' disabled' : ''}>${currencyOptions(bill?.currency ?? state.currency)}</select>`)}
      </div>
      <p class="fine">${t('从 {0} 开始，短月按月末还款。', formatDate(bill?.statements ? bill.start : month, 'month'))}</p>
      ${fixed ? `<p class="fine">${t('原金额只用于首期。已入账的还款不受影响。')}</p>` : ''}
      ${bill?.statements ? '' : amountField(bill?.minor, bill?.currency)}
      ${footer(month, remove)}</form>`)
  }
  function statement({ value, due }) {
    const bill = findBill(value)
    if (!bill?.statements) return
    const month = due.slice(0, 7)
    const item = schedule(state, bill).at(month)
    if (item.due !== due || !item.bill) return show({ month })
    const card = state.categories.find(item => item.id === bill.categoryId)
    editing = bill
    openDialog(t('本期还款金额'), `<form class="form-grid" id="card-statement-form" data-id="${escape(value)}" data-month="${month}" data-due="${due}">
      <div class="pay-split"><b>${cardLabel(card, bill.name)}</b><time>${formatDate(due)}</time></div>
      ${amountField(item.bill.minor, bill.currency)}
      ${footer(month)}</form>`)
  }
  async function submit(form) {
    const { id, month, due } = form.dataset
    const data = form.elements
    const previous = editing
    if ((id || undefined) !== previous?.id || (id && !findBill(id))) return changed()
    const currency = previous?.currency ?? data.currency.value
    const statements = { ...previous?.statements }
    if (data.amount) {
      if (data.amount.value.trim()) {
        const minor = amountMinor(data.amount.value, currency)
        if (minor == null || minor < 0) return formError(t('请输入零或有效的正数金额。'))
        statements[month] = minor
      } else delete statements[month]
    }
    let item
    if (due) {
      if (!previous?.statements) return changed()
      const current = schedule(state, previous).at(month)
      if (current.due !== due || !current.bill) return changed()
      item = { ...previous, statements }
    } else {
      const categoryId = data.category.value
      const card = cardCategories(state.categories).find(item => item.id === categoryId)
      const day = Number(data.day.value)
      if (!card || !Number.isInteger(day) || day < 1 || day > 31 || !dateTime(month + '-01')) return changed()
      const start = cardDueDate(previous?.statements ? previous.start.slice(0, 7) : month, day)
      item = { ...previous, id: id || crypto.randomUUID(), currency, name: card.name, categoryId,
        independent: true, cycle: 'monthly', start, next: start, minor: 0, statements,
        anchor: '1900-01-' + String(day).padStart(2, '0') }
    }
    const result = await saveFeature('bills', item, previous)
    if (result === 'duplicate') return formError(t('这张卡已有每月还款计划。'))
    if (result !== 'saved') return changed()
    await onSaved()
    if (form.isConnected) show({ month })
  }
  async function remove(_, control) {
    const form = control.form
    const { id, month } = form.dataset
    if (!findBill(id)?.statements || !confirm(t('移除这张卡的还款计划？已入账的还款会保留。'))) return
    await deleteFeature('bills', id)
    await onSaved()
    if (form.isConnected) show({ month })
  }
  return {
    actions: {
      'card-manager': show, 'card-settings': ({ value, month }) => editBill(value, month),
      'card-statement': statement, 'card-remove': remove
    },
    forms: { 'card-settings-form': submit, 'card-statement-form': submit },
    editBill
  }
}
