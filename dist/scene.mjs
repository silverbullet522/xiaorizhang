import { icon } from './ui.mjs'
import { t } from './i18n.mjs'
import { landscape, phaseFor } from './seasons.mjs'

export const sceneryKey = 'hiba-scenery'
const choices = {
  motion: { system: '跟随系统', on: '开启', off: '关闭' },
  weather: { clear: '晴天', rain: '雨天', snow: '雪天', dusk: '黄昏' },
  holiday: { auto: '自动', lunar: '春节', christmas: '圣诞', year: '新年', off: '无装饰' },
  cat: { visit: '偶尔来访', stay: '常驻', off: '不来访' }
}
const labels = { motion: '风景动效', weather: '天气', holiday: '节日装饰', cat: '三花猫串门' }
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
  const { motion, weather, holiday, cat } = scenery()
  localStorage.setItem(sceneryKey, JSON.stringify({ motion, weather, holiday, cat, [key]: value }))
}

export function sceneryControls(theme, prefs) {
  return `<div id="scenery-options">
    <div class="scene-sample"><img alt="" width="420" height="250" src="${landscape(theme, theme.season)}">${sceneLayer(prefs, theme)}</div>
    ${Object.entries(choices).map(([key, values]) => `<fieldset><legend>${t(labels[key])}</legend>
      <div class="scene-choices">${Object.entries(values).map(([value, title]) =>
        `<button type="button" data-action="scene-option" data-group="${key}" data-value="${value}" aria-pressed="${value === prefs[key]}">
        ${symbols[value] ? icon(symbols[value], 16) : ''}${t(title)}</button>`).join('')}</div></fieldset>`).join('')}
    <p class="fine">${t('节日按设备日期切换。试着轻点风景里的三花猫。')}</p>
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

export function calicoBadge() {
  return `<svg aria-hidden="true" viewBox="-17 -19 34 31" width="32" height="30">${ears}${happy}${face}</svg>`
}

function rainShelter(country) {
  const color = { japan: '#387394', usa: '#cb473e', china: '#344961' }[country]
  return `<g class="shelter" stroke="#4f3940" stroke-width="1.2">
    <path stroke-width="2.4" d="M-22-20V17M22-20V17"/>
    <path fill="${color}" d="M-27-19Q-15-20-12-29h24q5 9 15 10v2h-54Z"/>
    <path fill="none" stroke="#fff1c5" d="M-26-18h52m-39-10h26"/>
    <path stroke="#d3efff" stroke-linecap="round" d="M-26-15v2m52-2v4"/>
  </g>`
}

function calico(prefs, theme) {
  if (prefs.cat === 'off') return ''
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
        </g>
        <path class="curl" fill="#f48941" stroke="#513545" stroke-width="1.1" d="M14 13Q9 10-3 13q-5 1-3 4t21 0Z"/>
      </g>
      <path class="sleep-sign" stroke="#fff4cb" stroke-linejoin="round" stroke-width="1.6" fill="none" d="M12-10h5l-5 5h5m1-14h7l-7 6h7"/>
      <path class="cat-heart" fill="#f45664" stroke="#fff3e6" stroke-width="1.4" d="M0-22q-13-8-6-12 3-2 6 2 4-5 7-1 4 5-7 11Z"/>
    </svg></button>`
}

const petTimers = new WeakMap()

export function petCalico(control) {
  const tricks = ['wink', 'wave', 'stretch'].filter(value => value !== control.dataset.trick)
  control.dataset.trick = tricks[Math.floor(Math.random() * tricks.length)]
  clearTimeout(petTimers.get(control))
  petTimers.set(control, setTimeout(() => delete control.dataset.trick, 1550))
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

export async function mountLandscape(container, theme) {
  const host = container.querySelector('.live-landscape')
  if (!host || host.shadowRoot || document.documentElement.dataset.scenery !== 'moving') return
  const [url, key] = landscape(theme, theme.season, true).split('#')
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
    host.dataset.ready = ''
  } catch {
    // The single-image fallback stays visible when the artwork cannot be loaded.
    host.remove()
  }
}

export function watchScenery() {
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
  usa: [[234, 219], [310, 210], [340, 189], [401, 174]]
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
