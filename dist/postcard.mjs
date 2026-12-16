import { money } from './core.mjs'
import { t, language, formatDate, categoryName } from './i18n.mjs'
import { countries, landscape } from './seasons.mjs'

export const percent = ratio => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(ratio)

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
  const image = new Image()
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    image.src = url
    await image.decode()
    return image
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

export async function drawPostcard(canvas, report, categories, theme, hidden) {
  const picture = await cover(theme)
  const { period, summary, details, note, change, rate } = cardText(report, categories, hidden)
  const { annual, currency, bins } = report
  const style = getComputedStyle(document.documentElement)
  const color = name => style.getPropertyValue('--' + name).trim()
  const paper = color('surface')
  const ink = color('ink')
  const soft = color('muted')
  const accent = color('link')
  const heading = t(annual ? '年度账单' : '月度账单')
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
  URL.revokeObjectURL(picture.src)
  const skyInk = color('sky-text')
  text(heading, 22, 36, 14, skyInk, 650)
  text(period, 20, 73, 28, skyInk, 800, 'left', 180)
  ctx.save()
  ctx.translate(74, 104)
  ctx.rotate(-.07)
  ctx.strokeStyle = skyInk
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(-53, -13, 106, 26, 13)
  ctx.stroke()
  text(region, 0, 4, 12, skyInk, 650, 'center', 98)
  ctx.restore()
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
