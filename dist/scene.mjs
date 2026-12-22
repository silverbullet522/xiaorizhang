import { icon } from './ui.mjs'
import { tokyoNow } from './core.mjs'
import { t } from './i18n.mjs'
import { landscape, phaseFor } from './seasons.mjs'

export const sceneryKey = 'hiba-scenery'
const choices = {
  motion: { system: '跟随系统', on: '开启', off: '关闭' },
  weather: { clear: '晴天', rain: '雨天', snow: '雪天', dusk: '黄昏' },
  holiday: { auto: '自动', lunar: '春节', christmas: '圣诞', year: '新年', off: '无装饰' },
  cat: { visit: '偶尔来访', stay: '常驻', off: '不来访' },
  outfit: { local: '随风景', plain: '不戴帽', japan: '站长', china: '船家', usa: '缆车员', hokkaido: '毛线帽' }
}
const labels = { motion: '风景动效', weather: '天气', holiday: '节日装饰', cat: '三花猫串门', outfit: '三花猫的帽子' }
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
  const { event, ...prefs } = scenery()
  localStorage.setItem(sceneryKey, JSON.stringify({ ...prefs, [key]: value }))
}

export function sceneryControls(theme, prefs) {
  const options = Object.entries(choices).filter(([key]) => key !== 'outfit' || prefs.cat !== 'off')
  return `<div id="scenery-options">
    <div class="scene-sample"><img alt="" width="420" height="250" src="${landscape(theme, theme.season)}">${sceneLayer(prefs, theme)}</div>
    ${options.map(([key, values]) => `<fieldset><legend>${t(labels[key])}</legend>
      <div class="scene-choices">${Object.entries(values).map(([value, title]) =>
        `<button type="button" data-action="scene-option" data-group="${key}" data-value="${value}" aria-pressed="${value === prefs[key]}">
        ${key === 'outfit' ? calicoBadge(value, theme.country) : symbols[value] ? icon(symbols[value], 16) : ''}${t(title)}</button>`).join('')}</div></fieldset>`).join('')}
    <p class="fine">${t('节日按设备日期切换。')} ${prefs.cat === 'off' ? '' : t('摸摸三花猫，每个地方都有不同的回礼。')}</p>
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

const ears = `<path fill="#fff7e4" stroke="#4a3342" stroke-width="1.4" stroke-linejoin="round"
  d="M-14-4l.7-12q0-2 2-1l7 6q5-1 9 0l7-5q1-1 1.5 1L14-3q3 12-14 12Q-17 9-14-4Z"/>
  <path fill="#f18a30" d="m-13.5-4 .9-12.7 9 6q-3 8-10 6.7M-12-3l2 1-2 1Z"/>
  <path fill="#433246" d="M4-10.7 12-16l1.5 13Q8-2 4-10.7Z"/>
  <path fill="#ffb48c" d="m-11-12 3 3-3 1Zm21 .5-3 3 3 1Z"/>
  <path stroke="#fba98f" stroke-width="2" stroke-linecap="round" d="M-11 2h2M9 2h2"/>`

const face = `<path fill="#c66058" d="M-2 .5q2-1 4 0L0 3Z"/>
  <path d="M-3 3q1.2 2 3-.3Q1.8 5 3 3" fill="none" stroke="#513545" stroke-width="1.1" stroke-linecap="round"/>`
const happy = '<path fill="none" stroke="#3c2838" stroke-width="1.8" stroke-linecap="round" d="M-9 0q2.5-4 5 0M4 0q2.5-4 5 0"/>'

const hats = {
  japan: `<g transform="translate(-1 -11) rotate(-8)" stroke="#302337" stroke-width="1.2">
    <path fill="#305680" d="M-8 1l-3-7Q0-12 11-6L8 1Z"/>
    <path fill="#202c49" d="M-8-1H8Q6 4-8 1Z"/>
    <path stroke="#fff0a8" d="M-8-2H8"/><circle fill="#ffce4a" cy="-5" r="2" stroke="none"/>
  </g>`,
  china: `<g transform="translate(0 -11) rotate(9)" stroke="#59402c" stroke-linejoin="round">
    <path fill="#efad46" stroke-width="1.25" d="M-13 0-1-9Q0-10 1-9L13 0Q0 3-13 0Z"/>
    <path stroke="#be632f" fill="none" d="M-6 0-1-8M0-8V0M1-8 6 0"/>
    <path stroke="#fff3be" d="M-10-1Q0 1 10-1"/>
  </g>`,
  usa: `<g transform="translate(2 -11) rotate(10)" stroke="#572a36" stroke-width="1.2">
    <path fill="#d94234" d="M-9 0q0-10 8-10 9 0 9 10Z"/>
    <path fill="#ffb54a" d="M-8-1H12Q8 3-8 0Z"/>
    <path fill="#fff7bb" stroke="none" d="m0-9 1 2 2 .5L1.5-5 2-3 0-4-2-3l.5-2L-3-6.5l2-.5Z"/>
  </g>`,
  hokkaido: `<g transform="translate(0 -10) rotate(-8)" stroke="#5d2b42" stroke-width="1.15" stroke-linejoin="round">
    <circle cx="-2" cy="-9.3" r="3" fill="#fff5db"/>
    <path fill="#e03244" d="M-9 0Q-9-7-2-7.5 7-8 9 0Z"/>
    <path fill="#ff5c51" stroke="none" d="M-8-1q.5-5 6-6-3 2-3 6Z"/>
    <path d="m-6-4 1.5 1.5L-3-4m1-1 1.5 1.5L1-5m1.5.5L4-3l1.5-1.5" stroke="#ffe4b2" fill="none"/>
    <path fill="#fff2d2" d="M-10 0q0-2 10-2t10 2v2Q0 1-10 2Z"/>
    <path stroke="#d68c77" stroke-width=".9" d="M-7-.5v2m3-2.5v2m4-2.3v2M4-1v2m3-1.5v2"/>
  </g>`
}

function hat(outfit, country) {
  const style = outfit === 'local' ? country : outfit
  return hats[style] ? `<g class="cat-hat" data-hat="${style}">${hats[style]}</g>` : ''
}

export function calicoBadge(outfit = 'plain', country) {
  return `<svg aria-hidden="true" viewBox="-17 -23 34 34" width="32" height="30">${ears}${happy}${face}${hat(outfit, country)}</svg>`
}

function rainShelter(country) {
  const color = { japan: '#387394', usa: '#cb473e', china: '#344961', hokkaido: '#217574' }[country]
  return `<g class="shelter" stroke="#4f3940" stroke-width="1.2">
    <path stroke-width="2.4" d="M-22-20V17M22-20V17"/>
    <path fill="${color}" d="M-27-19Q-15-20-12-29h24q5 9 15 10v2h-54Z"/>
    <path fill="none" stroke="#fff1c5" d="M-26-18h52m-39-10h26"/>
    <path stroke="#d3efff" stroke-linecap="round" d="M-26-15v2m52-2v4"/>
  </g>`
}

// The souvenir belongs to the location, even when a cat wears a different hat.
const gifts = {
  japan: {
    message: '三花猫送你一张富士山车票。',
    art: `<g transform="rotate(-12)">
      <path fill="#fff2c7" stroke="#672d30" stroke-width="1.3" d="M-14-9H14V-3a3 3 0 0 0 0 6V9H-14V3a3 3 0 0 0 0-6Z"/>
      <path d="M7-8V8" stroke="#bf5745" stroke-dasharray="2 1"/>
      <circle cx="1" cy="-4" r="3.2" fill="#ee5145"/>
      <path fill="#386caa" d="M-11 5-4-5h2L5 5Z"/><path fill="white" d="M-7-1-4-5h2L1-1H-2L-3 0-5-1Z"/>
    </g>`
  },
  china: {
    message: '三花猫送你一盏江南灯笼。',
    art: `<path stroke="#ffc142" stroke-width="3" d="M0-13V13"/>
      <path stroke="#622039" stroke-width="3" d="M-5-9H5M-5 9H5"/>
      <rect x="-10" y="-8" width="20" height="16" rx="7" fill="#ed3929" stroke="#8c2d38"/>
      <ellipse rx="6" ry="8" fill="#ff7538"/><path fill="#fff99e" d="M0-6 4 0 0 6-4 0Z"/>`
  },
  usa: {
    message: '三花猫送你一只旧金山缆车铃。',
    art: `<g transform="rotate(14)" stroke="#723032" stroke-width="1.4">
      <circle cy="-9" r="2.8" fill="#ef9631"/><circle cy="8" r="3" fill="#ffb33a"/>
      <path fill="#ffcb40" d="M-10 7Q-7 3-7-1A7 7 0 0 1 7-1Q7 3 10 7Z"/>
      <path fill="none" stroke="#fffcd4" stroke-width="2" stroke-linecap="round" d="M-4 0Q-4-4-1-5M-11-4l-3-2M11-4l3-2"/>
    </g>`
  },
  hokkaido: {
    message: '三花猫送你一颗札幌雪花水晶球。',
    art: `<g transform="translate(-2 -5)" stroke-linecap="round" stroke-linejoin="round">
      <circle r="16.5" fill="#b6edff" stroke="#303a67" stroke-width="1.3"/>
      <circle r="14.5" fill="#426baa"/>
      <path fill="#87bceb" d="M-14 3Q-9-2-5 1L1-3 9 2l5-2q0 14-14 14T-14 3Z"/>
      <path fill="#145361" d="M-13 7l3-6h-1.6l2.8-6 2.6 6H-8l3 7ZM6 8l2-5H7l2.6-6 2.6 6h-1.4l2 4Z"/>
      <path fill="#eafcff" d="M-11.4.2-8.8-5l2.2 5-2.2-1.4Zm19 2L9.6-3l2.1 5.2L9.6 1Z"/>
      <path fill="none" stroke="#ff654c" stroke-width="2" d="M-5 8Q0 1 0-10 0 1 5 8ZM-3 4h6"/>
      <rect x="-4.5" y="-6" width="9" height="4" rx="1" fill="#d83934"/>
      <path stroke="#fff09b" stroke-width="1.5" d="M0-11v2M-3-4h6"/>
      <path fill="#fff" d="M-13 6q5-2 11 1t15-1Q10 14.5 0 14.5T-13 6Z"/>
      <g fill="#fff">
        <path class="globe-snow" stroke="white" stroke-width="1.6" d="M-11-6h.1M-4-11h.1M8-9h.1M5-1h.1"/>
        <path class="globe-snow" stroke="white" stroke-width="1.4" d="M-7-9h.1M-5-1h.1M4-12h.1M12-4h.1"/>
        <path fill="none" stroke="#ecfcff" stroke-width="2" d="M-12-9q2-3 6-4M13 6l1-3"/>
      </g>
      <path fill="#ac4533" stroke="#562f46" stroke-width="1.2" d="M-10 12h20l2 6h-24Z"/>
      <path stroke="#ffcd62" stroke-width="1.5" d="M-9 14h18m-20 3h22"/>
    </g>`
  }
}

function calico(prefs, theme) {
  if (prefs.cat === 'off') return ''
  const gift = gifts[theme.country] ?? gifts.japan
  const sleeping = phaseFor(theme) === 'night'
  const scarf = theme.season === 'winter' || prefs.weather === 'snow'
  const kind = theme.country === 'usa' ? 'resident' : 'visitor'
  return `<button class="journey-cat ${kind} ${prefs.cat}${sleeping ? ' asleep' : ''}"
    type="button" data-action="pet-calico" aria-label="${t('摸摸三花猫')}">
    <svg aria-hidden="true" viewBox="-30 -39 60 60">
      <ellipse cx="3" cy="17" rx="19" ry="3" fill="#231837" opacity=".34"/>
      ${prefs.weather === 'rain' ? rainShelter(theme.country) : ''}
      <g class="kitten">
        <g class="cat-tail" stroke-linecap="round" fill="none">
          <path stroke="#513545" stroke-width="6" d="M6 14q17 7 19-6"/>
          <path stroke="#f6953b" stroke-width="4" d="M6 14q17 7 19-6"/>
          <path stroke="#513545" stroke-width="4.6" d="M24 11q.7-1 1-3"/>
        </g>
        <path d="M-11 16Q-14 3 0 2q14 1 11 14z" stroke="#4a3342" stroke-width="1.4" fill="#fff6dd"/>
        <path d="M5 6q6 1 6 9H5Z" fill="#f18a30"/>
        <path d="M-4 14v2m8-2v2" stroke="#75443b" stroke-linecap="round"/>
        ${scarf ? `<path fill="#e03b2c" stroke="#972138" stroke-width="1" d="M-11 6Q0 9 11 6v4l-5 1 4 6H5l-3-6-13-1Z"/>
          <path stroke="#fff1cf" d="M-7 8h2m10 7 3-1"/>` :
          '<path d="M-9 7q9 3 18 0" stroke="#db443b" stroke-width="2.8"/><circle fill="#ffc43e" cy="11" r="2.4"/>'}
        <g class="cat-head">
          ${ears}
          <path class="sleepy-eyes" fill="none" stroke="#3c2838" stroke-width="1.8" stroke-linecap="round" d="M-9-1q2.5 3 5 0M4-1q2.5 3 5 0"/>
          <g class="cat-eyes" fill="#382436">
            <ellipse cx="-6.4" cy="-1.5" rx="1.9" ry="2.7"/><ellipse cx="6.4" cy="-1.5" rx="1.9" ry="2.7"/>
            <path stroke="#fff" stroke-linecap="round" d="M-7-2.5h.1m12.7 0h.1"/>
          </g>
          <g class="cat-smile">${happy}</g>
          ${face}
          ${hat(prefs.outfit ?? 'local', theme.country)}
        </g>
        <path class="curl" fill="#f48941" stroke="#513545" stroke-width="1.1" d="M14 13Q9 10-3 13q-5 1-3 4t21 0Z"/>
      </g>
      <path class="sleep-sign" stroke="#fff4cb" stroke-linejoin="round" stroke-width="1.6" fill="none" d="M12-10h5l-5 5h5m1-14h7l-7 6h7"/>
      <g class="cat-gift"><g transform="translate(0 -44)">
        ${gift.art}
        <path fill="#f45664" stroke="#fff3e6" stroke-width="1.2" d="M15-8q-9-6-4-8 2-1 4 2 3-4 5-1 2 3-5 7Z"/>
      </g></g>
    </svg></button>
    <span class="sr-only" role="status" data-gift="${t(gift.message)}"></span>`
}

const petTimers = new WeakMap()

export function petCalico(control) {
  // A second tap changes the trick but keeps [data-trick] set. Replay just
  // the gift without restarting the scenery or animating the still mode.
  if (control.dataset.trick) {
    const gift = control.querySelector('.cat-gift')
    for (const animation of gift.getAnimations?.({ subtree: true }) ?? []) animation.currentTime = 0
  }
  const tricks = ['wink', 'wave', 'stretch'].filter(value => value !== control.dataset.trick)
  control.dataset.trick = tricks[Math.floor(Math.random() * tricks.length)]
  const status = control.parentElement.querySelector('[data-gift]')
  status.textContent = status.dataset.gift
  clearTimeout(petTimers.get(control))
  petTimers.set(control, setTimeout(() => {
    delete control.dataset.trick
    status.textContent = ''
  }, 1550))
}

export const sceneMoves = (motion, system) => motion === 'on' || (motion !== 'off' && system)

// Each mounted illustration owns its animation timeline. Sharing a background
// image between two different :target fragments can reset animations on repaint.
const drawings = new Map()
export function liveDrawing(source, key) {
  return source.replaceAll(':root', 'svg').replaceAll(':target', '#' + key)
}

async function drawing(url) {
  if (!drawings.has(url)) {
    drawings.set(url, fetch(url).then(async response => {
      if (!response.ok) throw new Error('Scene unavailable')
      const source = await response.text()
      if (!source.trimStart().startsWith('<svg ')) throw new Error('Invalid scene')
      return source
    }).catch(error => { drawings.delete(url); throw error }))
  }
  return drawings.get(url)
}

// The clock on the live tower keeps Sapporo time. Printed artwork and
// static thumbnails retain the city sign, with no baked-in timestamp.
const segments = ['M0 0h5', 'M5 0v5', 'M5 5v5', 'M0 10h5', 'M0 5v5', 'M0 0v5', 'M0 5h5']
const numerals = ['012345', '12', '01643', '01623', '5612', '05623', '056234', '012', '0123456', '015623']
export function towerTime(date) {
  const time = tokyoNow(date).slice(11, 16)
  return [...time.replace(':', '')].map(digit => [...numerals[digit]].map(n => segments[n]).join(''))
}

let towerTimer
function refreshTowers() {
  clearTimeout(towerTimer)
  if (document.hidden) return
  const now = new Date()
  let digits
  for (const host of document.querySelectorAll('.live-landscape[data-clock]')) {
    if (host.closest('dialog:not([open])')) continue
    const paths = host.shadowRoot.querySelectorAll('#digital-clock path')
    digits ??= towerTime(now)
    paths.forEach((path, index) => path.setAttribute('d', digits[index]))
  }
  if (digits) towerTimer = setTimeout(refreshTowers, 60000 - now.getTime() % 60000)
}

export async function mountLandscape(container, theme) {
  const host = container.querySelector('.live-landscape')
  const moving = document.documentElement.dataset.scenery === 'moving'
  if (!host || host.shadowRoot || (!moving && theme.country !== 'hokkaido')) return
  const [url, key] = landscape(theme, theme.season, moving).split('#')
  try {
    const source = await drawing(url)
    if (!host.isConnected || host.shadowRoot) return
    // Only our bundled illustrations are used. Isolate their IDs, paint
    // servers and keyframes from the page, including the weather overlay.
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = `<style>
      svg { display: block; width: 100%; height: 100% }
      #distance { transform: translateY(var(--scenery-offset, 0px)) }
      #foreground { transform: translateY(calc(var(--scenery-offset, 0px) * .26)) }
      .passenger { display: none }
      svg * { animation-play-state: var(--scene-play, running) !important }
    </style>${liveDrawing(source, key)}`
    if (theme.country === 'hokkaido') {
      if (!moving) host.style.setProperty('--scenery-offset', '0px')
      host.dataset.clock = ''
      shadow.getElementById('timetable').setAttribute('display', 'none')
      shadow.getElementById('digital-clock').removeAttribute('display')
      refreshTowers()
    }
    host.dataset.ready = ''
  } catch {
    // The single-image fallback stays visible when the artwork cannot be loaded.
    host.remove()
  }
}

export function watchScenery() {
  document.addEventListener('visibilitychange', refreshTowers)
  const enabled = matchMedia('(max-width: 735px) and (prefers-reduced-motion: no-preference)')
  let frame
  let previous
  function update() {
    frame = null
    const offset = enabled.matches ? Math.min(22, Math.max(0, window.scrollY * .105)) : 0
    if (offset === previous) return
    previous = offset
    document.documentElement.style.setProperty('--scenery-offset', offset.toFixed(1) + 'px')
  }
  window.addEventListener('scroll', () => {
    if (!frame && enabled.matches) frame = requestAnimationFrame(update)
  }, { passive: true })
  enabled.addEventListener('change', update)
  update()
}

// Positions in the 420 × 250 foreground keep the lights off the balance and chart.
const fireflies = {
  japan: [[297, 179], [324, 193], [366, 169], [402, 198]],
  china: [[234, 190], [285, 207], [339, 171], [403, 188]],
  usa: [[234, 219], [310, 210], [340, 189], [401, 174]],
  hokkaido: [[235, 166], [282, 189], [341, 207], [397, 169]]
}

function nightLights({ weather, event }, theme) {
  if (phaseFor(theme) !== 'night' || weather !== 'clear') return ''
  const meteor = event === 'off' ? `<g class="meteor" fill="#fffbe9">
    <path opacity=".72" d="M274 11 301-3 275 12Z"/>
    <circle cx="274" cy="12" r="1.5"/><circle cx="274" cy="12" r="3.6" opacity=".2"/>
  </g>` : ''
  if (theme.season !== 'summer') return meteor
  return meteor + (fireflies[theme.country] ?? []).map(([x,y], i) =>
    `<g transform="translate(${x} ${y})"><g class="firefly" style="--flight:${4 + i * .7}s;--delay:-${i * 2.3}s">
      <circle r="5" fill="#ffdf52" opacity=".16"/><circle r="2.7" fill="#f8ff7d" opacity=".34"/>
      <circle r="1.4" fill="#fffed2"/>
    </g></g>`).join('')
}

export function sceneLayer(prefs, theme) {
  const { weather, event } = prefs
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
  return `<div class="scene-layer" data-weather="${weather}">
    <div class="live-landscape" aria-hidden="true"></div>
    <svg viewBox="0 0 420 250" preserveAspectRatio="none" aria-hidden="true">
      ${nightLights(prefs, theme)}${particles}${ornament(event)}
    </svg>
    ${calico(prefs, theme)}
  </div>`
}
