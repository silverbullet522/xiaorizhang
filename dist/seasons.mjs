export const countries = {
  japan: {
    name: '日本', place: '富士山', artwork: 'railway.svg',
    seasons: { spring: '春樱', summer: '盛夏', autumn: '秋枫', winter: '冬雪' }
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
export const appearances = { system: '跟随系统', day: '白昼', night: '深夜' }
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

export function readTheme(systemDark, date = new Date()) {
  const country = readPreference(countryKey, countries, 'japan')
  const appearance = readPreference(appearanceKey, appearances, 'system')
  const night = appearance === 'system' ? systemDark : appearance === 'night'
  const mode = readSeason()
  const calendar = currentSeason(date)
  const season = mode === 'auto' ? calendar : mode
  return { country, appearance, night, mode, calendar, season }
}

export function landscape(theme, season, moving = false) {
  const artwork = countries[theme.country].artwork
  return `./${artwork}#${season}${theme.night ? '-night' : ''}${moving ? '' : '-still'}`
}
