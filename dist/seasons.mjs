export const countries = {
  japan: {
    name: '日本', place: '富士山', artwork: 'railway.svg',
    seasons: { spring: '春樱', summer: '盛夏', autumn: '秋枫', winter: '冬雪' }
  },
  hokkaido: {
    name: '北海道', place: '札幌', artwork: 'sapporo.svg',
    seasons: { spring: '丁香', summer: '薰衣草', autumn: '银杏', winter: '雪灯' }
  },
  china: {
    name: '中国', place: '江南', artwork: 'jiangnan.svg',
    seasons: { spring: '春桃', summer: '夏荷', autumn: '金秋', winter: '雪梅' }
  },
  usa: {
    name: '美国', place: '旧金山', artwork: 'golden-gate.svg',
    seasons: { spring: '春花', summer: '夏帆', autumn: '秋霞', winter: '冬灯' }
  }
}

export const seasonMonths = { spring: '3–5月', summer: '6–8月', autumn: '9–11月', winter: '12–2月' }
export const appearances = {
  system: '跟随系统', clock: '跟随时间',
  dawn: '晨曦', day: '白昼', sunset: '日落', blue: '暮蓝', night: '深夜'
}
export const seasonKey = 'hiba-season'
export const countryKey = 'hiba-country'
export const appearanceKey = 'hiba-appearance'

// Use the device calendar independently of the Tokyo accounting period.
export function currentSeason(date = new Date()) {
  return ['winter', 'spring', 'summer', 'autumn'][Math.floor((date.getMonth() + 1) / 3) % 4]
}

function readPreference(key, options, fallback) {
  try {
    const saved = localStorage.getItem(key)
    if (Object.hasOwn(options, saved)) return saved
  } catch { /* Device preferences may be unavailable. */ }
  return fallback
}

function savePreference(key, options, fallback, value) {
  if (value === fallback) localStorage.removeItem(key)
  else if (Object.hasOwn(options, value)) localStorage.setItem(key, value)
}

export const readSeason = () => readPreference(seasonKey, seasonMonths, 'auto')
export const saveSeason = value => savePreference(seasonKey, seasonMonths, 'auto', value)
export const saveCountry = value => savePreference(countryKey, countries, 'japan', value)
export const saveAppearance = value => savePreference(appearanceKey, appearances, 'system', value)

// Local wall-clock boundaries, independent of both Tokyo bookkeeping and OS dark mode.
const lightChanges = [[5, 'dawn'], [7, 'day'], [16, 'sunset'], [18, 'blue'], [20, 'night']]

export function nextPhaseBoundary(date) {
  const next = new Date(date)
  const hour = lightChanges.find(([hour]) => hour > date.getHours())?.[0]
  next.setHours(hour ?? 24 + lightChanges[0][0], 0, 0, 0)
  return next
}

function localPhase(date) {
  let phase = 'night'
  for (const [hour, light] of lightChanges) {
    if (date.getHours() < hour) break
    phase = light
  }
  return phase
}

export const phaseFor = theme => theme.phase ?? (theme.night ? 'night' : 'day')

export function readTheme(systemDark, date = new Date()) {
  const country = readPreference(countryKey, countries, 'japan')
  const appearance = readPreference(appearanceKey, appearances, 'system')
  const phase = appearance === 'clock' ? localPhase(date) : appearance
  const night = appearance === 'system' ? systemDark : phase === 'night' || phase === 'blue'
  const mode = readSeason()
  const calendar = currentSeason(date)
  const season = mode === 'auto' ? calendar : mode
  const theme = { country, appearance, night, mode, calendar, season }
  if (appearance !== 'system') theme.phase = phase
  return theme
}

export function landscape(theme, season, moving = false) {
  const artwork = countries[theme.country].artwork
  const phase = phaseFor(theme)
  return `./${artwork}#${season}${phase === 'day' ? '' : '-' + phase}${moving ? '' : '-still'}`
}
