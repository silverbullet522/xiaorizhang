import { categoryName, formatDate, t } from './i18n.mjs'
import { displayMoney as money, masked } from './privacy.mjs'
import { beforePayday } from './paycheck.mjs'
import { amountMarkup, button, categoryArt, escape, icon, icoButton } from './ui.mjs'

const difference = (total, settled) => total == null || settled == null ? null : total - settled
const kinds = { salary: '工资', rent: '房租', card: '信用卡还款', otherExpense: '其他支出', otherIncome: '其他收入' }
const glyphs = { salary: 'wallet', rent: 'key-round', card: 'credit-card', otherExpense: 'receipt', otherIncome: 'coins' }

export function salaryResult(plan) {
  const { salary, expense, salaryBalance } = plan
  if (masked) return { label: t('工资与还款'), amount: null }
  if (salaryBalance == null) return { label: t('待换算'), amount: null }
  if (!salary) return expense ? { label: t('还需工资'), amount: expense } : { label: t('先记工资'), amount: null }
  const projected = plan.items.some(item => item.planned && item.kind !== 'otherIncome')
  if (!salaryBalance) return { label: t(projected ? '预计刚好够' : '工资刚好够'), amount: 0 }
  const short = salaryBalance < 0
  const label = short ? t(projected ? '预计工资缺口' : '工资缺口') : t(projected ? '预计工资结余' : '工资结余')
  return { label, amount: Math.abs(salaryBalance), short }
}

export function paycheckHero(plan, currency, today, period, layer) {
  const { label, amount, short } = salaryResult(plan)
  const value = money(amount, currency)
  return `<div class="digest-today">${layer}
    <div class="today-total"><h2>${short ? `<span class="pay-short">${label}</span>` : label}<time datetime="${today}">${period}</time></h2>
      <button type="button" class="veil" data-action="privacy" aria-label="${masked ? t('显示金额') : value + ' · ' + t('隐藏金额')}">
        <strong data-roll="paycheck" style="--digits:${value.length}">${amountMarkup(value)}</strong>${icon(masked ? 'blind' : 'eye', 16)}
      </button></div>
    <button type="button" class="pay-link" data-action="pay-details">
      ${icon('wallet', 15)}${t('收支明细')}${icon('right', 13)}
    </button>
  </div>`
}

function allocation(plan, currency) {
  if (masked || plan.expense == null || !plan.expense) return ''
  const parts = ['rent', 'card', 'otherExpense'].filter(key => plan[key])
  const scale = Math.max(plan.expense, plan.salary ?? 0)
  const ratio = plan.salary ? plan.expense / plan.salary * 100 : null
  // Don't round an overrun or a small positive balance to exactly 100%.
  const percentage = ratio == null ? '' : ratio > 100 && ratio < 100.1 ? '>100%' : ratio > 99.9 && ratio < 100 ? '<100%'
    : Number(ratio.toFixed(1)) + '%'
  return `<div class="pay-allocation">
    <div class="pay-split"><b>${t('支出合计')} ${money(plan.expense, currency)}</b>
      ${ratio == null ? '' : `<span class="${ratio > 100 ? 'short' : ''}">${t('占工资 {0}', escape(percentage))}</span>`}</div>
    <div class="pay-track" aria-hidden="true">${parts.map(key => `<i class="${key}" style="width:${plan[key] / scale * 100}%"></i>`).join('')}</div>
    <div class="pay-legend">${parts.map(key => `<span><i class="${key}"></i>${t(kinds[key])} ${money(plan[key], currency)}</span>`).join('')}</div>
  </div>`
}

function payNote(plan, currency, today) {
  if (masked) return ''
  const expected = difference(plan.salary, plan.receivedSalary)
  const notes = []
  let warning = ''
  if (expected > 0) {
    notes.push(t('工资待到账 {0}', money(expected, currency)))
    const gap = beforePayday(plan, today)
    if (gap) {
      const amount = money(gap.short, currency)
      warning = gap.day === today ? t('按到账工资还差 {0}', amount)
        : t('{0} 付款早于发薪，差 {1}', formatDate(gap.day, 'short'), amount)
    }
  }
  if (plan.otherIncome > 0) {
    notes.push(t('其他收入 {0}', money(plan.otherIncome, currency)))
    if (plan.balance != null) notes.push(t(plan.items.some(item => item.planned) ? '预计净额' : '全部净额') + ' ' + money(plan.balance, currency))
  }
  if (plan.estimated) notes.push(t('含参考汇率估算'))
  return notes.length ? `<p class="pay-note">${notes.join(' · ')}${warning ? `<b>${warning}</b>` : ''}</p>` : ''
}

function figures(values, currency, interactive = false) {
  const amounts = values.map(([, value]) => money(value, currency))
  const digits = Math.max(...amounts.map(value => value.length))
  const figure = value => interactive ? `<button type="button" data-action="privacy" class="veil" title="${t(masked ? '显示金额' : '隐藏金额')}">${amountMarkup(value)}</button>` : amountMarkup(value)
  return `<dl class="digest-stats pay-stats${digits > 11 ? ' stacked' : ''}" style="--digits:${digits}">
    ${values.map(([label], index) => `<div><dt>${t(label)}</dt><dd>${figure(amounts[index])}</dd></div>`).join('')}
  </dl>`
}

export function paycheckTicket(plan, currency, today) {
  return figures([['工资合计', plan.salary], ['已付', plan.paid], ['待付', difference(plan.expense, plan.paid)]], currency, true) +
    allocation(plan, currency) + payNote(plan, currency, today)
}

export function paycheckReport(plan, currency) {
  const { label, amount, short } = salaryResult(plan)
  return `<button type="button" data-action="pay-details" class="pay-report panel">
    ${icon('wallet', 19)}<span>${label}</span><strong class="${short ? 'short' : ''}">${money(amount, currency)}</strong>
    <span>${t('收支明细')}</span>${icon('right', 16)}</button>`
}

export function payRow(item, today, currency) {
  const { bill, entry, kind, planned, day, first } = item
  const record = bill ?? entry
  const income = record.direction === 'income'
  const id = escape(record.id)
  const card = !masked && kind === 'card' && item.category?.parentId ? item.category : null
  const cardName = categoryName(card)
  const title = masked ? t(kinds[kind]) : record.name || record.note || categoryName(item.category) || t(kinds[kind])
  const name = card && !title.includes(cardName) ? cardName + ' · ' + title : title
  const glyph = card ? categoryArt(card.icon, 21, card.name) : icon(glyphs[kind], 18)
  const action = entry ? 'edit' : first ? 'review-bill' : 'prior-bill'
  const label = entry ? (planned ? t(income ? '待到账' : '待付') : t(income ? '已到账' : '已付'))
    : !first ? t('先核对前一期') : t(day > today ? '提前入账' : '核对入账')
  const amount = money(record.minor, record.currency) + (currency === record.currency ? '' : ' ' + record.currency)
  return `<div class="pay-row">
    <button type="button" data-action="${action}" data-list="bills" data-value="${id}" data-due="${day}">
      ${glyph}<span><b>${escape(name)}</b><small>${formatDate(day, 'short')} · ${label}</small></span>
      <strong class="${income ? 'benefit' : ''}">${income ? '+' : '−'}${amount}</strong>${icon('right', 13)}
    </button>
    ${bill && first ? icoButton('edit-feature', 'pencil', t('编辑{0}', escape(name)), `data-list="bills" data-value="${id}"`) : ''}
  </div>`
}

export function payDetails(plan, today, currency) {
  const pending = plan.items.filter(item => item.planned)
  const posted = plan.items.filter(item => !item.planned).reverse()
  const income = plan.salary == null || plan.otherIncome == null ? null : plan.salary + plan.otherIncome
  const rows = items => items.map(item => payRow(item, today, currency)).join('')
  return `<div class="pay-details">
    ${figures([['已到账', plan.received], ['已付', plan.paid], ['当前净额', plan.cashBalance]], currency)}
    ${figures([['收入合计', income], ['支出合计', plan.expense], [pending.length ? '预计净额' : '全部净额', plan.balance]], currency)}
    ${payNote(plan, currency, today)}
    <p class="fine">${t('请用「工资」或其子分类记录工资。其他收入计入净额，不抵扣工资缺口。')}</p>
    <div class="pay-split"><h3>${t('待收待付')}</h3>${button('add-plan', t('添加计划'), '', 'plus', 'subtle')}</div>
    ${pending.length ? rows(pending) : `<p class="fine">${t('暂无待收待付')}</p>`}
    ${posted.length ? `<h3>${t('已入账')}</h3>${rows(posted)}` : ''}
    <div class="form-footer">${button('manage-feature', t('固定账单'), 'data-value="bills"', 'calendar')}</div>
  </div>`
}
