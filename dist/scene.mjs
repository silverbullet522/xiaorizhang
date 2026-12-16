import { icon } from './ui.mjs'
import { t } from './i18n.mjs'
import { landscape } from './seasons.mjs'

export const sceneryKey = 'hiba-scenery'
const choices = {
  weather: { clear: '晴天', rain: '雨天', snow: '雪天', dusk: '黄昏' },
  holiday: { auto: '自动', lunar: '春节', christmas: '圣诞', year: '新年', off: '无装饰' },
  cat: { visit: '偶尔来访', stay: '常驻', off: '不来访' }
}
const labels = { weather: '天气', holiday: '节日装饰', cat: '三花猫串门' }
const symbols = { clear: 'summer', rain: 'rain', snow: 'winter', dusk: 'dusk' }

export function festival(date) {
  const month = date.getMonth() + 1
  const day = date.getDate()
  if (month === 12 && day >= 24 && day <= 26) return 'christmas'
  if ((month === 12 && day === 31) || (month === 1 && day <= 3)) return 'year'
  if (month > 2) return 'off'
  const lunar = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' })
  if (lunar.resolvedOptions().calendar === 'chinese') {
    const parts = Object.fromEntries(lunar.formatToParts(date).map(({ type, value }) => [type, value]))
    if (parts.month === '1' && Number(parts.day) <= 7) return 'lunar'
  }
  return 'off'
}

export function scenery(date = new Date()) {
  let saved
  try { saved = JSON.parse(localStorage.getItem(sceneryKey)) } catch { /* Use defaults. */ }
  const prefs = {}
  for (const [key, values] of Object.entries(choices)) {
    prefs[key] = Object.hasOwn(values, saved?.[key]) ? saved[key] : Object.keys(values)[0]
  }
  return { ...prefs, event: prefs.holiday === 'auto' ? festival(date) : prefs.holiday }
}

export function chooseScenery(key, value) {
  if (!Object.hasOwn(choices, key) || !Object.hasOwn(choices[key], value)) return
  const { weather, holiday, cat } = scenery()
  localStorage.setItem(sceneryKey, JSON.stringify({ weather, holiday, cat, [key]: value }))
}

export function sceneryControls(theme, prefs) {
  return `<div id="scenery-options">
    <div class="scene-sample"><img alt="" width="420" height="250" src="${landscape(theme, theme.season)}">${sceneLayer(prefs, theme)}</div>
    ${Object.entries(choices).map(([key, values]) => `<fieldset><legend>${t(labels[key])}</legend>
      <div class="scene-choices">${Object.entries(values).map(([value, title]) =>
        `<button type="button" data-action="scene-option" data-group="${key}" data-value="${value}" aria-pressed="${value === prefs[key]}">
        ${symbols[value] ? icon(symbols[value], 16) : ''}${t(title)}</button>`).join('')}</div></fieldset>`).join('')}
    <p class="fine">${t('节日按设备日期切换。小猫从旧金山出发，偶尔到日本和江南串门。')}</p>
  </div>`
}

function ornament(event) {
  if (event === 'off') return ''
  const cord = '<path d="M226-5q81 61 201 3" fill="none" stroke="#944433" stroke-width="1.8"/>'
  if (event === 'lunar') return cord + [[265, 15], [326, 24], [386, 15]].map(([x,y], i) =>
    `<g transform="translate(${x} ${y})"><g class="sway">
      <path d="M0-5v44" stroke="#cf3c18" stroke-width="2"/>
      <rect x="-6" y="5" width="12" height="26" rx="2" fill="#ffca55"/>
      <rect x="-13" y="7" width="26" height="21" rx="9" fill="#df3026"/>
      <ellipse cy="17.5" rx="8" ry="10.5" fill="#ff6431"/>
      <path d="M0 10l6 7-6 8-6-8Z" fill="#ffdc74"/>
      <path stroke="#f3a02f" stroke-width="${i === 1 ? 5 : 3}" d="M0 33v7"/>
    </g></g>`).join('')
  if (event === 'christmas') return cord + Array.from({ length: 11 }, (_, i) => {
    const x = 234 + i * 18
    const y = 26 - .0027 * (x - 320) ** 2
    return `<g transform="translate(${x} ${y})"><path d="M0-4v9" stroke="#285243" stroke-width="2"/>
      <circle class="twinkle" cy="11" r="8" fill="#ffeb7c" opacity=".4"/><circle cy="11" r="4" fill="${['#ff5145','#fff2ae','#1bab88'][i % 3]}"/>
      <circle cx="-1" cy="10" r="1.3" fill="white"/></g>`
  }).join('')
  return [[242, 45, 1], [388, 64, .8], [301, 26, .53]].map(([x,y,scale], i) =>
    `<g transform="translate(${x} ${y}) scale(${scale})"><g class="sky-burst" style="animation-delay:-${i*1.7}s" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="8 4 1 34" stroke-dashoffset="-11">
      ${Array.from({ length: 16 }, (_, n) => `<path transform="rotate(${n*22.5})" fill="none" stroke="${n%2 ? '#ffd157' : '#ff7664'}" d="M0 0v${n%2 ? 32 : 24}"/>`).join('')}
      <path fill="#fff7be" d="M0-6 2-2 6 0 2 2 0 6-2 2-6 0-2-2Z"/></g></g>`).join('')
}

const cat = `<path fill="none" stroke="#67382c" stroke-width="5" stroke-linecap="round" d="M8 15q16 7 17-4"/>
  <path fill="#fffbeb" stroke="#543b43" stroke-width="1.2" d="M-10 17q-3-8 3-11-9-2-5-13l1-9 7 5h8l7-5 1 9Q16 4 7 6q6 3 3 11Z"/>
  <path fill="#ed853b" d="M-12-6l2-9 6 5-3 5Zm3 15 4 1v6h-5Z"/><path fill="#373045" d="m4-10 6-5 2 9-6 1Z"/>
  <g class="blink" stroke-linecap="round" stroke="#392736" stroke-width="2.3"><path d="M-6-3v2M6-3v2"/></g>
  <path fill="#ed7d7c" d="M-2 0h4L0 2Z"/><path d="M-8 6q8 3 16 0" fill="none" stroke="#ca3a36" stroke-width="2.4"/><circle cy="9" r="2" fill="#ffc948"/>`

export function sceneLayer(prefs, theme) {
  const { weather, event, cat: mode } = prefs
  const rain = weather === 'rain'
  const particles = rain || weather === 'snow' ? [0,1,2].map(layer => {
    const pattern = Array.from({ length: rain ? 64 : 32 }, (_, i) => {
      const x = (i * 137 + layer * 97) % 460
      const y = (i * 71 + layer * 103 + i * i * 7) % 250
      return `M${x} ${y}${rain ? 'l-3 10' : 'h.1'}`
    }).join('')
    return `<g class="fall" style="--speed:${rain ? 1.5-layer*.26 : 12-layer*2}s" stroke="white" stroke-linecap="round" stroke-width="${rain ? .8+layer*.26 : 1.7+layer*.86}" opacity="${rain ? .52 : .87}">
      <path d="${pattern}"/><path transform="translate(0 -250)" d="${pattern}"/></g>`
  }).join('') : ''
  return `<div class="scene-layer" data-weather="${weather}" aria-hidden="true"><svg viewBox="0 0 420 250" preserveAspectRatio="none">
    ${particles}${ornament(event)}
    ${mode !== 'off' && theme.country !== 'usa' ? `<g transform="translate(${theme.country === 'japan' ? 357 : 378} 208)"><g class="visitor ${mode}">${cat}</g></g>` : ''}
    </svg></div>`
}
