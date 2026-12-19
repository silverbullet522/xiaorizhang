import { escape, icon, icoButton, landmark, button, meterFill } from './ui.mjs'
import { t, categoryName, formatDate } from './i18n.mjs'
import { landscape } from './seasons.mjs'
import { footprints, spendingInsights, shiftMonth } from './journal.mjs'
import { displayMoney as money, masked } from './privacy.mjs'
import { percent } from './postcard.mjs'

export function periodArrows(month, annual, action) {
  const delta = annual ? 12 : 1
  const arrow = step => {
    const next = shiftMonth(month, step)
    const label = annual ? step < 0 ? '上一年' : '下一年' : step < 0 ? '上个月' : '下个月'
    return icoButton(action, step < 0 ? 'left' : 'right', t(label), next ? `data-value="${next}"` : 'disabled')
  }
  return `<div class="journal-period">${arrow(-delta)}<strong>${annual ? month.slice(0, 4) : formatDate(month, 'month')}</strong>${arrow(delta)}</div>`
}

export function stampCalendar(entries, month, today, theme) {
  const { days, offset, recorded, best } = footprints(entries, month, today)
  const week = Array.from({ length: 7 }, (_, i) => formatDate('2024-09-0' + (i + 1), 'weekdayNarrow'))
  return `${periodArrows(month, false, 'stamp-month')}
    <div class="stamp-cover"><img src="${landscape(theme, theme.season)}" alt="">
      <div><strong>${t('记账 {0} 天', recorded)}</strong><span>${t('最长连续 {0} 天', best)}</span></div></div>
    <div class="stamp-grid">
      ${week.map(day => `<span>${day}</span>`).join('')}
      ${days.map(({ day, count }, i) => `<button type="button" data-action="stamp-day" data-value="${day}"
        ${i === 0 ? `style="grid-column:${offset + 1}"` : ''} ${!count ? 'disabled' : ''}
        ${day === today ? 'aria-current="date"' : ''} aria-label="${formatDate(day)} · ${t('{0} 笔', count)}">
        ${count ? landmark(theme.country) : ''}<b>${i + 1}</b></button>`).join('')}
    </div><p class="fine">${t('每个有流水的日期都会盖章，点邮戳查看当天流水。')}</p>`
}

function detailLink({ start, end }, { category, shop, label }, content) {
  const group = category != null ? `data-category="${escape(category)}"` : ''
  const merchant = shop != null ? `data-shop="${escape(shop)}" data-label="${escape(shop ? label : t('无备注'))}"` : ''
  return `<button type="button" data-action="insight-ledger" data-start="${start}" data-end="${end}" ${group} ${merchant}>
    ${content}${icon('right', 14)}</button>`
}

function breakdown({ filter, period, previous, drivers, monthsData }, amount, label) {
  const periods = monthsData ?? (previous ? [period, previous] : [period])
  const dateLabel = ({ start, end }) => {
    if (monthsData) return formatDate(start, 'monthOnly')
    const style = start.slice(0, 4) === end.slice(0, 4) ? 'short' : 'numeric'
    return start === end ? formatDate(start, style) : [start, end].map(date => formatDate(date, style)).join(' – ')
  }
  const row = (title, value) => `<tr><th scope="row">${title}</th>${periods.map(p => `<td>${value(p)}</td>`).join('')}</tr>`
  const heading = !previous ? t('主要支出') : period.amount >= previous.amount ? t('主要增幅来源') : t('主要降幅来源')
  const sources = drivers.map(source => {
    const name = filter.category != null ? source.shop ? source.label : t('无备注') : label(source.category)
    const sign = previous && source.amount > 0 ? '+' : ''
    return detailLink(source.amount < 0 ? previous : period, source,
      `<span>${escape(name)}</span><b>${sign}${amount(source.amount)}</b>`)
  }).join('')
  return `<div class="insight-detail">
    <table><thead><tr><td></td>${periods.map(p => `<th scope="col">${dateLabel(p)}</th>`).join('')}</tr></thead>
    <tbody>${row(t('支出合计'), p => amount(p.amount))}
    ${row(t('消费次数'), p => t('{0} 笔', p.count))}
    ${row(t('平均每笔'), p => p.count ? amount(p.average) : '–')}
    ${row('', p => p.count ? detailLink(p, filter, t('查看流水')) : '')}</tbody></table>
    ${sources ? `<div class="insight-sources"><h3>${heading}</h3>${sources}</div>` : ''}</div>`
}

function notes(state, today) {
  const report = spendingInsights(state, today)
  const { change, category, increase, frequent, forecast, over, decline, peak, pending, savings } = report
  const amount = value => money(value, state.currency)
  const label = id => categoryName(state.categories.find(c => c.id === id)) || t('未分类')
  const lines = []
  const details = masked ? null : report.details
  function note(glyph, title, value, detail) {
    const content = `<i>${icon(glyph, 17)}</i><span>${escape(title)}</span><strong>${escape(value)}</strong>`
    lines.push(detail ? `<li><details><summary class="insight-row">${content}${icon('down', 15)}</summary>
      ${breakdown(detail, amount, label)}</details></li>` : `<li><div class="insight-row">${content}</div></li>`)
  }
  const cycle = state.range?.payday
  const full = report.range.end === (cycle ? state.range.end : report.range.last)
  const comparison = cycle ? (full ? '支出较上期' : '支出较上期同期') : (full ? '支出较上月' : '支出较上月同期')
  const growth = cycle ? (full ? '{0} 比上期多花' : '{0} 比上期同期多花') : (full ? '{0} 比上月多花' : '{0} 比上月同期多花')
  if (change != null) note('chart', t(comparison), (change > 0 ? '+' : '') + percent(change), details?.overall)
  if (increase) note('up', t(growth, label(increase.id)), amount(increase.extra), details?.increase)
  if (category) note('tag', t('支出最多 · {0}', label(category.key)), amount(category.amount), details?.category)
  if (frequent) note('store', t('{0} · {1} 次', masked ? t('常用备注') : frequent.name, frequent.count), amount(frequent.amount), details?.frequent)
  if (decline) note('down', t('{0} 连续三个月下降', label(decline.id)), t('截至 {0}', formatDate(decline.end, 'monthOnly')), details?.decline)
  if (forecast != null) note('calendar', t('按日均估算的月底支出'), amount(forecast), details?.overall)
  if (over) note('wallet', t('按日均估算，月底超出预算'), amount(over), details?.overall)
  if (!lines.length && savings != null) note('prize', t('储蓄率'), percent(savings))
  if (peak) note('sparkle', t('支出最高日 · {0}', formatDate(peak.key, state.range ? 'numeric' : 'short')), amount(peak.amount), details?.peak)
  if (pending) lines.push(`<li class="fine">${t('{0} 笔待换算', pending)}</li>`)
  return lines.length ? `<ul class="insight-list">${lines.join('')}</ul>` :
    `<p class="fine">${t('有了收支记录，就能在这里发现消费习惯。')}</p>`
}

export function journalPanel(state, today, theme) {
  const period = state.range ? [state.range.start, state.range.end].map(date => formatDate(date, 'numeric')).join(' – ')
    : formatDate(state.month, 'month')
  return `<div class="journal-panel">
    <section class="panel insights" data-today="${today}">
      <div class="panel-head"><div><h2>${t('消费洞察')}</h2><p>${period}</p></div>
        ${button('footprints', t('记账足迹'), '', 'calendar', 'subtle')}</div>
      ${notes(state, today)}
    </section>
    <section class="story-cover"><img alt="" src="${landscape(theme, theme.season)}">
      <div><span>${t('小日账')}</span><h2>${t('账单明信片')}</h2>
      ${button('review', t('月度账单'), 'data-value="month"', 'right')}
      ${button('review', t('年度账单'), 'data-value="year"', 'right')}</div>
      <footer>
        ${button('album', t('年度相册'), 'data-value="year"', 'album')}
        ${button('album', t('车票收藏册'), 'data-value="tickets"', 'tickets')}
      </footer>
    </section></div>`
}

export function goalCard(goal, theme) {
  const progress = Math.min(goal.saved / goal.minor, 1)
  const done = progress === 1
  const status = done ? t('已达成') : percent(Math.min(progress, .999))
  return `<button type="button" class="goal-card" data-action="edit-feature" data-list="goals" data-value="${goal.id}">
    <span class="goal-scene" style="--progress:${progress * 100}%"><img src="${landscape(theme, theme.season)}" alt=""></span>
    <span class="goal-copy"><strong>${escape(goal.name)}</strong>
      <small>${money(goal.saved, goal.currency)} / ${money(goal.minor, goal.currency)} ${goal.currency}</small>
      <span class="goal-rail">${meterFill('goal:' + goal.id, progress)}<i style="left:${progress * 100}%"></i></span>
    </span><b>${done ? icon('check', 15) : ''}${status}</b>
  </button>`
}

export function goalPanel(goals, theme) {
  if (!goals.length) return ''
  const active = goals.find(goal => goal.saved < goal.minor) ?? goals[0]
  return `<section class="goal-panel panel">
    <div class="panel-head"><h2>${t('储蓄目标')}</h2>
    ${button('manage-feature', t('管理'), 'data-value="goals"', '', 'subtle')}</div>
    ${goalCard(active, theme)}</section>`
}
