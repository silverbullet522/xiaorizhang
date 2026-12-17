import { money } from './core.mjs'
import { t, language, formatDate, categoryName } from './i18n.mjs'
import { countries, landscape } from './seasons.mjs'

export const percent = ratio => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(ratio)

// Self-contained artwork can be printed directly on a photo, a ticket or a PNG.
export const countryCodes = { japan: 'JP', china: 'CN', usa: 'US' }
const stamps = {
  japan: `<path fill="#5a73ab" d="M5 41Q17 34 26 16h7Q42 34 55 41v5H5Z"/>
    <path fill="#fffaf0" d="m20 27 6-11h7l7 12-7-5-3 7-3-7-5 7 1-5Z"/>
    <path fill="#304975" d="m31 30 5-4 17 15H37zM5 40l9-3 17 7H5Z"/>
    <rect x="5" y="40" width="50" height="8" fill="#67a4b8"/>
    <rect x="12" y="36" width="36" height="9" rx="2" fill="#fff5dc" stroke="#233956"/>
    <path stroke="#d44b38" stroke-width="2" d="M12 43h36"/>
    <path stroke="#254769" stroke-width="3" stroke-dasharray="4 1" d="M14 39h33"/>`,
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

// Rasterize the very same still scene the picker uses at the final print resolution.
async function cover(theme) {
  const [asset, target] = landscape(theme, theme.season).split('#')
  const response = await fetch(asset)
  if (!response.ok) throw new Error('cover')
  const svg = (await response.text()).replace('<svg ', '<svg width="1200" height="714" ')
    .replaceAll(':target', '#' + target)
  return decodeSvg(svg)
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
  const [picture, stamp] = await Promise.all([
    cover(theme), decodeSvg(postage(theme, report.range.start.slice(0, report.annual ? 4 : 7)))
  ])
  const { period, summary, details, note, change, rate } = cardText(report, categories, hidden)
  const { annual, currency, bins } = report
  const style = getComputedStyle(document.documentElement)
  const color = name => style.getPropertyValue('--' + name).trim()
  const paper = color('surface')
  const ink = color('ink')
  const soft = color('muted')
  const accent = color('link')
  const title = t(annual ? '年度账单' : '月度账单')
  const heading = report.independent ? t('独立收支 · {0}', title) : title
  const region = t(countries[theme.country].place)
  const count = t('{0} 笔收支', report.count)
  canvas.width = 1200
  canvas.height = 2208
  canvas.setAttribute('aria-label', [heading, period, region, currency, count, ...summary.flat(), t('储蓄率'), rate, change, ...details.flat(), note].filter(Boolean).join(' · '))
  const ctx = canvas.getContext('2d')
  ctx.scale(3, 3)
  function text(value, x, y, size, fill, weight = 500, align = 'left', max = 350, truncate = false) {
    ctx.font = weight + ' ' + size + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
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
    ctx.moveTo(20, y)
    ctx.lineTo(380, y)
    ctx.stroke()
    ctx.setLineDash([])
  }
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, 400, 736)
  ctx.drawImage(picture, 0, 0, 400, 238)
  // A fine dot grid and airmail border on the writing side of the card.
  ctx.save()
  ctx.fillStyle = ink
  ctx.globalAlpha = .11
  for (let x = 4; x < 400; x += 8) {
    for (let y = 244; y < 728; y += 8) ctx.fillRect(x, y, .67, .67)
  }
  ctx.globalAlpha = .8
  ctx.lineWidth = 6
  for (let x = -4; x <= 400; x += 16) {
    ctx.strokeStyle = x % 32 === 12 ? color('sunset') : color('bar-out')
    ctx.beginPath()
    ctx.moveTo(x, 739)
    ctx.lineTo(x + 9, 731)
    ctx.stroke()
  }
  ctx.restore()
  const skyInk = color('sky-text')
  text(heading, 22, 31, 14, skyInk, 650)
  text(period, 20, 66, 28, skyInk, 800, 'left', 180)
  ctx.drawImage(stamp, 18, 76, 119, 68.25)
  text(t('储蓄率'), 22, 266, 13, soft)
  text(rate, 21, 301, 31, accent, 760, 'left', 214)
  text(currency, 377, 267, 14, accent, 750, 'right')
  text(count, 377, 295, 14, soft, 550, 'right', 133)
  summary.forEach(([key, value], i) => {
    const x = 22 + 122 * i
    text(key, x, 333, 12, soft, 500, 'left', 110)
    text(value, x, 355, value.length > 11 ? 11 : 15, ink, 680, 'left', 116)
  })
  rule(374)
  text(t(annual ? '每月支出' : '每日支出'), 22, 402, 14, ink, 650)
  if (change) text(change, 378, 402, 12, soft, 550, 'right', 205)
  const high = Math.max(1, ...bins.map(bin => bin.expense))
  const space = 356 / bins.length
  const bar = Math.min(16, space * .64)
  bins.forEach(({ expense }, i) => {
    const x = 22 + (i + .5) * space
    const height = expense ? Math.max(4, 59 * expense / high) : 2
    ctx.fillStyle = !expense ? color('line-strong') : expense === high ? color('sunset') : color('bar-out')
    ctx.beginPath()
    ctx.roundRect(x - bar / 2, 481 - height, bar, height, 3)
    ctx.fill()
    if (annual || i === bins.length - 1 || i % 7 === 0 && bins.length - i > 3) text(i + 1, x, 497, 10, soft, 500, 'center')
  })
  rule(512)
  details.forEach(([key, value, caption], i) => {
    const y = 540 + 36 * i
    text(key, 22, y, 12, soft, 500, 'left', 128)
    text(value, caption ? 274 : 378, y, 13, ink, 650, 'right', caption ? 121 : 229, i === 1 || i === 2)
    if (caption) text(caption, 378, y, 11, accent, 600, 'right', 99)
  })
  rule(668)
  text(note, 22, 693, 11, soft)
  text(t('小日账'), 22, 718, 13, ink, 700)
  text(annual ? 'YEAR IN REVIEW' : 'MONTH IN REVIEW', 378, 718, 10, soft, 650, 'right')
}

export async function postcardFile(canvas, period) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('png')
  return new File([blob], 'Hiba-' + period + '.png', { type: 'image/png' })
}
