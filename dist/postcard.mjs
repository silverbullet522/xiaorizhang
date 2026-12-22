import { money } from './core.mjs'
import { t, language, formatDate, categoryName } from './i18n.mjs'
import { countries, landscape } from './seasons.mjs'
import { masked } from './privacy.mjs'

export const percent = ratio => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(ratio)

// Self-contained artwork can be printed directly on a photo, a ticket or a PNG.
export const countryCodes = { japan: 'JP', hokkaido: 'SP', china: 'CN', usa: 'US' }
const stamps = {
  japan: `<path fill="#5a73ab" d="M5 41Q17 34 26 16h7Q42 34 55 41v5H5Z"/>
    <path fill="#fffaf0" d="m20 27 6-11h7l7 12-7-5-3 7-3-7-5 7 1-5Z"/>
    <path fill="#304975" d="m31 30 5-4 17 15H37zM5 40l9-3 17 7H5Z"/>
    <rect x="5" y="40" width="50" height="8" fill="#67a4b8"/>
    <rect x="12" y="36" width="36" height="9" rx="2" fill="#fff5dc" stroke="#233956"/>
    <path stroke="#d44b38" stroke-width="2" d="M12 43h36"/>
    <path stroke="#254769" stroke-width="3" stroke-dasharray="4 1" d="M14 39h33"/>`,
  hokkaido: `<path fill="#779bb7" d="m5 34 15-13 13 10 9-4 13 8v13H5Z"/>
    <path fill="#fffaf1" d="m12 28 8-7 8 6-7-2-3 3v-2Z"/>
    <path fill="#49788f" d="M5 31q13 2 22 8l28-5v14H5Z"/>
    <path fill="#ecf6fb" d="M5 41q33-5 50 1v6H5Z"/>
    <g fill="none" stroke="#c5392d" stroke-linecap="round" stroke-linejoin="round">
      <path stroke-width="2" d="M37 8v10m-10 24q6-9 7-21h6q1 12 7 21M31 34h12"/>
      <path d="m34 22 8 11m-2-11-8 11m-3 5q8-9 16 0M37 12l-3 6h6Z"/>
    </g>
    <rect x="29" y="17" width="16" height="6" rx="1" fill="#e34930"/>
    <path stroke="#ffebac" stroke-width="2" stroke-dasharray="2 1" d="M31.5 20h11"/>
    <path fill="#205961" d="m46 43 4-7h-2l3-7 3 7h-2l3 7Z"/>
    <path fill="none" stroke="#263e52" d="m16 35 4-4-4-2h9"/>
    <rect x="7" y="35" width="26" height="10" rx="2" fill="#1b8c76" stroke="#263e52"/>
    <path fill="#fff3d0" d="M8 36h24v6H8Z"/>
    <path stroke="#263e52" stroke-width="4" stroke-dasharray="4 1" d="M8.5 39h24"/>`,
  china: `<path fill="#629099" d="M5 37 17 28l12 11 13-13 13 11v10H5Z"/>
    <path fill="#ce573a" d="M24 18h12v22H24Z"/>
    <path fill="#223b53" d="m30 9 2 7q5 4 10 3-2 4-12 4t-12-4q5 1 10-3zm-5 15q-5 4-10 2 2 5 15 5t15-5q-7 1-10-2zm-2 8q-6 4-10 2 3 5 17 5t17-5q-6 2-10-2z"/>
    <path stroke="#ffe193" stroke-width="3" stroke-dasharray="2 2" d="M25 25h10m-10 8h10"/>
    <path fill="#40636f" d="M5 38h50v10H5z"/><path fill="#fff0d1" d="M9 40q1 4 8 4h8q6 0 8-4l-5 2H14Z"/>
    <path stroke="#ffeba6" stroke-linecap="round" d="M36 42h8m-20 4h15"/>`,
  usa: `<path fill="#5488a5" d="m5 34 12-5 17 10 17-12 4 2v19H5Z"/>
    <path stroke="#b13524" fill="none" stroke-width="1.5" d="M5 30 15 18q11 25 23-7 10 12 17 12M5 39l50-8M24 29v7m6-8v7m17-17v14"/>
    <path stroke="#dc4930" stroke-width="3" fill="none" d="M15 16v26m23-33v32m5-30v30"/>
    <path stroke="#bd3729" stroke-width="2" d="M38 14h5m-5 6h5m-5 6h5"/>
    <path fill="#fff5d6" d="m25 34-6 9h6zm1 0v9h4zm-8 10q6 6 14 0Z"/>`
}

const stampSky = { spring: '#ffcccf', summer: '#a1e5ec', autumn: '#ffd582', winter: '#bfd6ee' }

export function postage(theme, period) {
  const { country, season, night } = theme
  const paper = '#fffbeb'
  const label = t(countries[country].place)
  const labelWidth = label.replace(/[^\x00-\x7f]/g, 'xx').length
  const date = period.replace('-', '.')
  const ink = night ? '#ffefca' : '#7e3329'
  return `<svg class="airmail" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 136 78" width="544" height="312" aria-hidden="true" font-family="sans-serif" text-anchor="middle">
    <g transform="translate(6 6) rotate(-6 30 33)">
      <path d="M1 1H59V65H1Z" fill="${paper}" stroke="${paper}" stroke-width="4" stroke-dasharray="4 2"/>
      <path fill="${stampSky[season]}" d="M5 5h50v43H5z"/>
      <circle cx="${country === 'japan' ? 42 : 16}" cy="15" r="7" fill="#fc8051"/>
      ${stamps[country]}
      <path fill="none" stroke="#764e4555" d="M5 5h50v43H5z"/>
      <text x="30" y="60" fill="#333d54" font-weight="bold" font-size="9">${countryCodes[country]} · ${period.slice(-2)}</text>
    </g>
    <g transform="translate(99 38) rotate(7)" fill="${ink}" stroke="${ink}" stroke-width="1.3" opacity=".9">
      <g fill="none">
        <path d="M-31 6q-8-4-16 0t-16 0m32 5q-8-4-16 0t-16 0m32 5q-8-4-16 0t-16 0"/>
        <circle r="32"/><circle r="28" stroke-width=".85" stroke-dasharray="2.5 1"/>
        <path d="M-25-9h50M-25 8h50"/>
      </g>
      <g stroke="none" font-weight="bold">
        <text y="-13" font-size="8.3">${date}</text>
        <text y="3" font-size="${Math.min(11, 94 / labelWidth).toFixed(1)}">${label}</text>
        <text y="20" letter-spacing="1.5" font-size="8">HIBA</text>
      </g>
    </g>
  </svg>`
}

export function cardText(report, categories, hidden) {
  hidden = hidden || masked
  const { annual, range, currency, income, expense, net, savings, peak, frequent, category, quiet, recorded, pending, count } = report
  const amount = value => hidden ? '••••' : money(value, currency)
  const categoryLabel = categoryName(categories.find(c => c.id === category?.key)) || t('未分类')
  const period = annual ? range.start.slice(0, 4) : formatDate(range.start.slice(0, 7), 'month')
  const summary = [
    [t('总支出'), amount(expense)], [t('总收入'), amount(income)], [t('净收支'), amount(net)]
  ]
  const details = [
    [t('支出最高日'), peak ? formatDate(peak.key, 'short') : '—', peak && !hidden ? amount(peak.amount) : ''],
    [t('支出最多的分类'), category ? categoryLabel : '—', category && !hidden ? amount(category.amount) : ''],
    [t('最常出现的备注'), frequent ? hidden ? '••••' : frequent.name : '—', frequent ? t('{0} 次', frequent.count) : ''],
    [t('无支出记录'), count ? t('{0} 天', quiet) : '—', t('记账 {0} 天', recorded)]
  ]
  const note = pending ? t('当前金额为已换算小计，{0} 笔待换算。', pending)
    : !count ? t('此期间暂无收支') : t('截至 {0}', formatDate(range.end, 'numeric'))
  const complete = range.end === range.last
  const comparison = annual ? complete ? '较上年' : '较上年同期' : complete ? '较上月' : '较上月同期'
  const change = report.change == null ? '' : t(comparison) + ' ' + (report.change > 0 ? '+' : '') + percent(report.change)
  return { period, summary, details, note, change, rate: savings == null ? '—' : percent(savings) }
}

// Use only observed behaviour. Sparse records and incomplete currency conversions
// get a factual caption rather than an extrapolated profile.
function portrait(report, top, note) {
  const { annual, pending, count, expenseCount, weekends, frequent, ranking, bins, elapsed, quiet } = report
  if (pending) return [t('等候换算'), note]
  if (!count) return [t('此期间暂无收支'), '']
  if (!expenseCount) return [t('收入到账'), t('无支出记录')]
  if (expenseCount === 1) return [t('记下一笔'), t('支出最多 · {0}', top)]
  if (weekends >= 3 && weekends * 2 >= expenseCount) {
    return [t('周末足迹'), t('周末记下 {0} 笔，占支出笔数的 {1}。', weekends, percent(weekends / expenseCount))]
  }
  if (frequent?.count >= 3 && frequent.count * 3 >= expenseCount) {
    return [t('熟悉的日常'), t('同一商户或备注出现了 {0} 次。', frequent.count)]
  }
  if (annual && bins.every(bin => bin.count)) return [t('四季有迹'), t('十二个月，每个月都有支出记录。')]
  if (report.expense && report.category.amount * 2 >= report.expense) {
    return [annual ? t('重心明确') : top, (annual ? top + ' · ' : '') +
      t('这一类有 {0} 笔，占支出金额的 {1}。', report.category.count, percent(report.category.amount / report.expense))]
  }
  return [t('多彩日常'), t('{0} 天，{1} 笔支出，分布在 {2} 个分类。', elapsed - quiet, expenseCount, ranking.length)]
}

export function magazineText(report, categories, hidden) {
  hidden = hidden || masked
  const card = cardText(report, categories, hidden)
  const { annual, expense, expenseCount, currency, bins, pending } = report
  const amount = value => hidden ? '••••' : money(value, currency)
  const category = key => categoryName(categories.find(c => c.id === key)) || t('未分类')
  const ranks = pending ? [] : report.ranking.slice(0, 4).map(item => ({
    name: category(item.key),
    count: t('{0} 笔', item.count), amount: amount(item.amount), share: expense ? item.amount / expense : 0
  }))
  const profile = portrait(report, ranks[0]?.name, card.note)
  const facts = []
  if (!pending && report.peak) facts.push(card.details[0])
  if (!pending && report.frequent) facts.push(card.details[2])
  else if (!pending && report.ranking.length) {
    const most = report.ranking.reduce((best, item) => item.count > best.count ? item : best)
    facts.push([t('支出笔数最多的分类'), category(most.key), t('{0} 笔', most.count)])
  }
  if (!annual || pending) facts.push([t('周末支出笔数'), t('{0} 笔', report.weekends)])
  facts.push(card.details[3])
  if (annual) {
    if (expense && !pending) {
      const values = bins.map(bin => bin.expense)
      const peak = values.indexOf(Math.max(...values))
      const month = report.range.start.slice(0, 5) + String(peak + 1).padStart(2, '0')
      facts.unshift([t('支出最高月'), formatDate(month, 'monthOnly'), amount(values[peak])])
    }
    facts.push([t('有支出的月份'), t('{0} 个月', bins.filter(bin => bin.count).length)])
  }
  const average = expenseCount && !pending ? amount(Math.round(expense / expenseCount)) : '—'
  return { ...card, ranks, profile, facts, average }
}

// The inner spread is a single continuous view of the route at a different time
// of day. Crop the original vector viewBox before rasterizing so both halves stay sharp.
async function artwork(theme) {
  const [asset, target] = landscape(theme, theme.season).split('#')
  const response = await fetch(asset)
  if (!response.ok) throw new Error('cover')
  const svg = await response.text()
  const phase = theme.night ? 'dawn' : theme.phase === 'sunset' ? 'blue' : 'sunset'
  const spread = landscape({ ...theme, phase }, theme.season).split('#')[1]
  const top = { japan: 92, hokkaido: 139, usa: 138, china: 144 }[theme.country]
  return Promise.all([
    decodeSvg(svg.replace('<svg ', '<svg width="1000" height="595" ').replaceAll(':target', '#' + target)),
    decodeSvg(svg.replace('<svg ', '<svg width="2000" height="400" ')
      .replace(/viewBox="0 -?\d+ 420 250"/, `viewBox="0 ${top} 420 84"`).replaceAll(':target', '#' + spread))
  ])
}

async function decodeSvg(svg) {
  const image = new Image()
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function drawPostcard(canvas, report, categories, theme, hidden) {
  const [[picture, panorama], stamp] = await Promise.all([
    artwork(theme), decodeSvg(postage(theme, report.range.start.slice(0, report.annual ? 4 : 7)))
  ])
  const { period, summary, note, change, rate, ranks, profile, facts, average } = magazineText(report, categories, hidden)
  const { annual, currency, bins, expenseCount } = report
  const style = getComputedStyle(document.documentElement)
  const color = name => style.getPropertyValue('--' + name).trim()
  const paper = color('surface')
  const ink = color('ink')
  const soft = color('muted')
  const accent = color('link')
  const title = t(annual ? '年度账单' : '月度账单')
  const heading = report.independent ? t('独立收支 · {0}', title) : title
  const region = t(countries[theme.country].place)

  // Three equal pages share one print master. Its longest edge stays below 4096 px.
  const height = 532
  const scale = 2.5
  canvas.width = 400 * scale
  canvas.height = height * scale * 3
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  const labels = []
  function text(value, x, y, size, fill, weight = 500, align = 'left', max = 350, truncate = false, serif = false) {
    const family = serif ? 'Georgia, "Songti SC", "Yu Mincho", serif' : '-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
    ctx.font = weight + ' ' + size + 'px ' + family
    ctx.fillStyle = fill
    ctx.textAlign = align
    // Keep all digits even for large amounts. Only free-form text gets an ellipsis.
    let label = String(value)
    if (truncate && ctx.measureText(label).width > max) {
      const chars = Array.from(label).slice(0, 40)
      while (chars.length && ctx.measureText(chars.join('') + '…').width > max) chars.pop()
      label = chars.join('') + '…'
    }
    ctx.fillText(label, x, y, max)
  }
  function rule(y) {
    ctx.setLineDash([3, 4])
    ctx.strokeStyle = color('line-strong')
    ctx.beginPath()
    ctx.moveTo(22, y)
    ctx.lineTo(378, y)
    ctx.stroke()
    ctx.setLineDash([])
  }
  function openPage(page) {
    ctx.save()
    ctx.translate(0, height * (page - 1))
    ctx.beginPath()
    ctx.rect(0, 0, 400, height)
    ctx.clip()
    ctx.fillStyle = paper
    ctx.fillRect(0, 0, 400, height)
    if (page === 1) ctx.drawImage(picture, 0, 0, 400, 238)
    else ctx.drawImage(panorama, (page - 2) * 1000, 0, 1000, 400, 0, 0, 400, 160)
    ctx.fillStyle = ink
    ctx.globalAlpha = .095
    for (let x = 4; x < 400; x += 8) {
      for (let y = page === 1 ? 244 : 164; y < height; y += 8) ctx.fillRect(x, y, .7, .7)
    }
    ctx.globalAlpha = 1
  }
  function closePage(caption, description) {
    const page = labels.length + 1
    labels.push([heading, period, region, ...description].filter(Boolean).join(' · '))
    rule(489)
    text(caption, 22, 513, 12, soft, 500, 'left', 268)
    text('HIBA    0' + page + ' / 03', 378, 513, 11, accent, 700, 'right', 84)
    ctx.lineWidth = 6
    for (let x = -4; x <= 400; x += 16) {
      ctx.strokeStyle = x % 32 === 12 ? color('sunset') : color('bar-out')
      ctx.beginPath()
      ctx.moveTo(x, height + 3)
      ctx.lineTo(x + 9, height - 5)
      ctx.stroke()
    }
    ctx.restore()
  }
  function bar(x, y, width, h, fill) {
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.roundRect(x, y, width, h, 3)
    ctx.fill()
  }
  function chart(field, base, maxHeight) {
    const high = Math.max(1, ...bins.map(bin => bin[field]))
    const space = 356 / bins.length
    const width = Math.min(16, space * .64)
    bins.forEach((bin, i) => {
      const x = 22 + (i + .5) * space
      const value = bin[field]
      const h = value ? Math.max(4, maxHeight * value / high) : 2
      bar(x - width / 2, base - h, width, h, !value ? color('line-strong') : value === high ? color('sunset') : color('bar-out'))
      if (annual || i === bins.length - 1 || i % 7 === 0 && bins.length - i > 3) {
        text(i + 1, x, base + 15, 11, soft, 500, 'center')
      }
    })
  }

  openPage(1)
  const skyInk = color('sky-text')
  text(heading, 22, 31, 15, skyInk, 650, 'left', 216)
  text(period, 20, 68, 34, skyInk, 700, 'left', 189, false, true)
  ctx.drawImage(stamp, 18, 78, 119, 68.25)
  text(t('储蓄率'), 22, 264, 13, soft)
  text(rate, 20, 298, 34, accent, 700, 'left', 207, false, true)
  const count = t('{0} 笔收支', report.count)
  text(region + ' · ' + currency, 378, 265, 14, accent, 700, 'right', 144)
  text(count, 378, 293, 15, ink, 600, 'right', 144)
  summary.forEach(([key, value], i) => {
    const x = 22 + 122 * i
    text(key, x, 325, 13, soft, 500, 'left', 108)
    text(value, x, 348, 16, ink, 680, 'left', 111)
  })
  rule(365)
  const trend = t(annual ? '每月支出' : '每日支出')
  text(trend, 22, 390, 14, ink, 650, 'left', 146)
  if (change) text(change, 378, 390, 13, soft, 550, 'right', 205)
  chart('expense', 457, 53)
  closePage(note, [currency, count, ...summary.flat(), t('储蓄率'), rate, trend, change, note])

  openPage(2)
  const ranking = t('消费排行')
  const subtitle = ranks.length ? t('按支出金额排序，显示前 {0} 名', ranks.length) : report.pending ? note : t('无支出记录')
  text(ranking, 21, 197, 25, ink, 700, 'left', 295, false, true)
  text(currency, 378, 195, 14, accent, 750, 'right')
  text(subtitle, 22, 220, 13, soft)
  rule(236)
  const spacing = Math.min(76, 202 / Math.max(1, ranks.length))
  ranks.forEach(({ name, count, amount, share }, i) => {
    const y = 263 + i * spacing
    text('0' + (i + 1), 22, y + 4, 23, i ? soft : accent, 700, 'left', 35, false, true)
    text(name, 65, y, 16, ink, 650, 'left', 125, true)
    text(count, 195, y, 12, soft, 500, 'left', 58)
    text(amount, 378, y, 16, ink, 680, 'right', 117)
    bar(65, y + 12, 235, 5, color('surface-3'))
    if (share) bar(65, y + 12, Math.max(4, 235 * share), 5, color(i ? 'bar-out' : 'sunset'))
    text(percent(share), 378, y + 19, 12, accent, 650, 'right', 72)
  })
  if (ranks.length <= 2) {
    ctx.drawImage(stamp, 250, 363, 130, 74.6)
    text(t('小日账'), 22, 399, 19, accent, 700, 'left', 164, false, true)
    text(period + '  ·  ' + region, 22, 422, 14, soft, 500, 'left', 220)
  }
  const metrics = [t('消费次数'), t('{0} 笔', expenseCount), t('平均每笔'), average]
  rule(445)
  text(metrics[0] + ' · ' + metrics[1], 22, 472, 13, ink, 600, 'left', 147)
  text(metrics[2] + ' · ' + metrics[3], 378, 472, 13, ink, 600, 'right', 205)
  closePage(heading + ' · ' + period, [ranking, subtitle,
    ...ranks.flatMap(item => [item.name, item.count, item.amount, percent(item.share)]), ...metrics])

  openPage(3)
  const feature = t(annual ? '年度消费画像' : '月度关键词')
  text(feature, 22, 186, 14, accent, 680)
  text(profile[0], 20, 226, 33, ink, 700, 'left', 354, true, true)
  text(profile[1], 22, 251, 14, soft, 500, 'left', 356, true)
  rule(269)
  const rhythm = t(annual ? '每月支出笔数' : '每日支出笔数')
  text(rhythm, 22, 293, 14, ink, 650)
  chart('count', 336, 31)
  const step = Math.min(34, 118 / facts.length)
  facts.forEach(([key, value, caption], i) => {
    const y = 376 + step * i
    text(key, 22, y, 13, soft, 500, 'left', 128)
    text(value, caption ? 269 : 378, y, 14, ink, 650, 'right', caption ? 116 : 224, true)
    if (caption) text(caption, 378, y, 12, accent, 600, 'right', 103)
  })
  closePage(t('小日账') + ' · ' + period, [feature, ...profile, rhythm, ...facts.flat()])
  canvas.setAttribute('aria-label', labels.join(' · '))
  return labels
}

export async function postcardFile(canvas, period) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('png')
  return new File([blob], 'Hiba-' + period + '.png', { type: 'image/png' })
}
