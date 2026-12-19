import { categoryName, formatDate, t } from './i18n.mjs'
import { displayMoney as money, masked } from './privacy.mjs'
import { incomeTimingGap } from './paycheck.mjs'
import { cashflow } from './cashflow.mjs'
import { amountMarkup, button, categoryArt, escape, icon, icoButton } from './ui.mjs'

const difference = (total, settled) => total == null || settled == null ? null : total - settled
const kinds = { salary: '工资', rent: '房租', card: '信用卡还款', otherExpense: '其他支出', otherIncome: '其他收入' }
const glyphs = { salary: 'wallet', rent: 'key-round', card: 'credit-card', otherExpense: 'receipt', otherIncome: 'coins' }

export function balanceResult(plan) {
  const { balance, items } = plan
  if (masked) return { label: t('独立收支'), amount: null }
  if (balance == null) return { label: t('待换算'), amount: null }
  if (!items.length) return { label: t('暂无收支'), amount: null }
  if (plan.pendingStatements) {
    if (items.length === plan.pendingStatements) return { label: t('待出账'), amount: null }
    return { label: t(balance < 0 ? '暂估缺口' : '暂估结余'), amount: Math.abs(balance), short: balance < 0 }
  }
  const projected = items.some(item => item.planned)
  if (!balance) return { label: t(projected ? '预计收支持平' : '收支持平'), amount: 0 }
  const short = balance < 0
  const label = short ? t(projected ? '预计缺口' : '收支缺口') : t(projected ? '预计结余' : '收支结余')
  return { label, amount: Math.abs(balance), short }
}

export function paycheckHero(plan, currency, today, period, layer) {
  const { label, amount, short } = balanceResult(plan)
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
  const scale = Math.max(plan.expense, plan.income ?? 0)
  const ratio = plan.income ? plan.expense / plan.income * 100 : null
  // Don't round an overrun or a small positive balance to exactly 100%.
  const percentage = ratio == null ? '' : ratio > 100 && ratio < 100.1 ? '>100%' : ratio > 99.9 && ratio < 100 ? '<100%'
    : Number(ratio.toFixed(1)) + '%'
  return `<div class="pay-allocation">
    <div class="pay-split"><b>${t('支出合计')} ${money(plan.expense, currency)}</b>
      ${ratio == null ? '' : `<span class="${ratio > 100 ? 'short' : ''}">${t('占收入 {0}', escape(percentage))}</span>`}</div>
    <div class="pay-track" aria-hidden="true">${parts.map(key => `<i class="${key}" style="width:${plan[key] / scale * 100}%"></i>`).join('')}</div>
    <div class="pay-legend">${parts.map(key => `<span><i class="${key}"></i>${t(kinds[key])} ${money(plan[key], currency)}</span>`).join('')}</div>
  </div>`
}

function payNote(plan, currency, today) {
  if (masked) return ''
  const expected = difference(plan.income, plan.received)
  const notes = []
  if (plan.pendingStatements) notes.push(t('未计入 {0} 笔待出账还款', plan.pendingStatements))
  let warning = ''
  if (expected > 0) {
    notes.push(t('待到账 {0}', money(expected, currency)))
    const gap = incomeTimingGap(plan, today)
    if (gap) {
      const amount = money(gap.short, currency)
      warning = gap.day === today ? t(plan.opening ? '当前资金还差 {0}' : '按已到账收入还差 {0}', amount)
        : t('{0} 预计资金缺口 {1}', formatDate(gap.day, 'short'), amount)
    }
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
  const due = difference(plan.expense, plan.paid)
  return figures([['收入合计', plan.income], ['已付', plan.paid], ['待付', plan.pendingStatements && !due ? null : due]], currency, true) +
    allocation(plan, currency) + payNote(plan, currency, today)
}

export function paycheckReport(plan, currency) {
  const { label, amount, short } = balanceResult(plan)
  const note = !masked && plan.pendingStatements ? t('未计入 {0} 笔待出账还款', plan.pendingStatements) : ''
  return `<button type="button" data-action="pay-details" class="pay-report panel">
    ${icon('wallet', 19)}<span>${label}</span><strong class="${short ? 'short' : ''}">${money(amount, currency)}</strong>
    <span>${t('收支明细')}</span>${icon('right', 16)}${note ? `<small class="statement-note">${note}</small>` : ''}</button>`
}

function rowName(item) {
  const { bill, entry, kind, category } = item
  if (masked) return t(kinds[kind])
  const categoryLabel = categoryName(category)
  const record = bill ?? entry
  const title = record.name || record.note || categoryLabel || t(kinds[kind])
  if ((bill?.statements || title === category?.name) && categoryLabel) return categoryLabel
  return kind === 'card' && category?.parentId && !title.includes(categoryLabel) ? categoryLabel + ' · ' + title : title
}

export function payRow(item, today, currency) {
  const { bill, entry, kind, planned, day, first } = item
  const record = bill ?? entry
  const income = record.direction === 'income'
  const id = escape(record.id)
  const card = !masked && kind === 'card' && item.category?.parentId ? item.category : null
  const name = rowName(item)
  const glyph = card ? categoryArt(card.icon, 21, card.name) : icon(glyphs[kind], 18)
  const action = item.pendingStatement ? 'card-statement' : entry ? 'edit' : first ? 'review-bill' : 'prior-bill'
  const label = item.pendingStatement ? t('待出账') : entry ? (planned ? t(income ? '待到账' : '待付') : t(income ? '已到账' : '已付'))
    : !first ? t('先核对前一期') : t(day > today ? '提前入账' : '核对入账')
  const amount = item.pendingStatement ? t('填金额') :
    (income ? '+' : '−') + money(record.minor, record.currency) + (currency === record.currency ? '' : ' ' + record.currency)
  return `<div class="pay-row">
    <button type="button" data-action="${action}" data-list="bills" data-value="${id}" data-due="${day}">
      ${glyph}<span><b>${escape(name)}</b><small>${formatDate(day, 'short')} · ${label}</small></span>
      <strong class="${income ? 'benefit' : ''}">${amount}</strong>${icon('right', 13)}
    </button>
    ${bill && first && !item.pendingStatement ? icoButton(bill.statements ? 'card-statement' : 'edit-feature', 'pencil',
      t('编辑{0}', escape(name)), `data-list="bills" data-value="${id}" data-due="${day}"`) : ''}
  </div>`
}

function timeline(plan, today, currency) {
  if (masked || !plan.items.length) return ''
  const { lowest, rows } = cashflow(plan, today)
  const status = !lowest ? t('待换算') : plan.pendingStatements === rows.length ? t('待出账') :
    t('{0} 最低余额 {1}', formatDate(lowest.day, 'short'), money(lowest.balance, currency))
  const short = lowest?.balance < 0
  return `<details class="cashflow">
    <summary>${icon('chart', 18)}<span>${t('余额时间线')}
      <small>${status}</small></span>${short ? `<b>${t('缺口 {0}', money(-lowest.balance, currency))}</b>` : ''}${icon('down', 16)}
    </summary>
    <p class="fine">${t('按每日结束时的余额判断缺口。期初余额不计入收入。')}
      ${rows.some(row => row.awaiting) ? t('到期未确认的收入暂不计入余额。') : ''}
      ${plan.pendingStatements ? t('未计入 {0} 笔待出账还款', plan.pendingStatements) : ''}</p>
    <ol>${rows.map(({ item, income, after, awaiting }) => {
      const label = item.pendingStatement ? t('待出账') : item.amount == null ? t('待换算') :
        (income ? '+' : '−') + money(item.amount, currency)
      const note = awaiting ? t('待到账') : item.planned ? t('计划') : t('已入账')
      return `<li>
        <div><b>${escape(rowName(item))}</b><small>${formatDate(item.day, 'short')} · ${note}</small></div>
        <div><b class="${income ? 'benefit' : ''}">${label}</b>
          <small>${awaiting || item.pendingStatement ? t('未计入') : t('余额 {0}', money(after, currency))}</small></div></li>`
    }).join('')}</ol>
  </details>`
}

export function payDetails(plan, today, currency) {
  const pending = plan.items.filter(item => item.planned)
  const posted = plan.items.filter(item => !item.planned).reverse()
  const rows = items => items.map(item => payRow(item, today, currency)).join('')
  return `<div class="pay-details">
    ${figures([['已到账', plan.received], ['已付', plan.paid], ['当前净额', plan.cashBalance]], currency)}
    ${figures([['收入合计', plan.income], ['支出合计', plan.pendingStatements && !plan.expense ? null : plan.expense], [plan.pendingStatements ? '暂估净额' : pending.length ? '预计净额' : '全部净额',
      plan.pendingStatements === plan.items.length ? null : plan.balance]], currency)}
    ${payNote(plan, currency, today)}
    <div class="pay-tools">${button('set-opening', plan.opening == null && !masked ? t('设置期初余额') : t('期初余额') + ' ' + money(plan.opening, currency), '', 'pencil', 'subtle')}
      ${button('card-manager', t('信用卡管理'), '', 'credit-card', 'subtle')}</div>
    ${timeline(plan, today, currency)}
    <div class="pay-split"><h3>${t('待收待付')}</h3>${button('add-plan', t('添加计划'), '', 'plus', 'subtle')}</div>
    ${pending.length ? rows(pending) : `<p class="fine">${t('暂无待收待付')}</p>`}
    ${posted.length ? `<h3>${t('已入账')}</h3>${rows(posted)}` : ''}
    <div class="form-footer">${button('manage-feature', t('固定账单'), 'data-value="bills"', 'calendar')}</div>
  </div>`
}
