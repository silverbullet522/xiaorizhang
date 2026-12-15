export const seasons = {
  spring: '春樱',
  summer: '盛夏',
  autumn: '秋枫',
  winter: '冬雪'
}

export const seasonKey = 'hiba-season'

// Use the device calendar independently of the Tokyo accounting period.
export function currentSeason(date = new Date()) {
  return ['winter', 'spring', 'summer', 'autumn'][Math.floor((date.getMonth() + 1) / 3) % 4]
}

export function readSeason() {
  try {
    const saved = localStorage.getItem(seasonKey)
    if (Object.hasOwn(seasons, saved)) return saved
  } catch { /* Use the calendar if device preferences are unavailable. */ }
  return 'auto'
}

export function saveSeason(value) {
  if (value === 'auto') localStorage.removeItem(seasonKey)
  else if (Object.hasOwn(seasons, value)) localStorage.setItem(seasonKey, value)
}
