import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { messages } from '../dist/translations.mjs'
import {
  appearanceKey, countries, countryKey, currentSeason, landscape, readSeason, readTheme,
  saveAppearance, saveCountry, saveSeason, seasonKey, seasonMonths
} from '../dist/seasons.mjs'

test('自动主题按设备本地日期换季，覆盖闰日和跨年', () => {
  const expected = [
    'winter', 'winter', 'spring', 'spring', 'spring', 'summer',
    'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'
  ]
  for (const [month, season] of expected.entries()) {
    assert.equal(currentSeason(new Date(2028, month, 1)), season)
    assert.equal(currentSeason(new Date(2028, month + 1, 0, 23, 59, 59, 999)), season)
  }
  assert.equal(currentSeason(new Date(2029, 0, 1)), 'winter')
})

function devicePreferences(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  const items = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: key => items.delete(key)
  } })
  return items
}

test('札幌可独立保存并按设备月份切换植被，切回富士山不会重置时段', t => {
  const prefs = devicePreferences(t)
  saveCountry('hokkaido')
  saveAppearance('clock')
  for (const [month, label] of [[4, '丁香'], [7, '薰衣草'], [10, '银杏'], [12, '雪灯']]) {
    const theme = readTheme(false, new Date(2026, month - 1, 23, 21))
    assert.equal(theme.country, 'hokkaido')
    assert.equal(countries[theme.country].seasons[theme.season], label)
    assert.equal(landscape(theme, theme.season), `./sapporo.svg#${theme.season}-night-still`)
  }
  assert.equal(prefs.get(countryKey), 'hokkaido')
  saveSeason('winter')
  saveCountry('japan')
  const theme = readTheme(true, new Date(2026, 6, 1, 17))
  assert.equal(landscape(theme, theme.season, true), './railway.svg#winter-sunset')
})

test('手动主题只写入本机偏好，恢复自动时移除偏好，无效偏好回退到自动', t => {
  const items = devicePreferences(t)
  assert.equal(readSeason(), 'auto')
  for (const season of ['spring', 'summer', 'autumn', 'winter']) {
    saveSeason(season)
    assert.equal(readSeason(), season)
  }
  saveSeason('auto')
  assert.equal(items.size, 0)
  items.set(seasonKey, 'constructor')
  assert.equal(readSeason(), 'auto')
})

test('原有季节选择沿用日本风景，切换国家、外观、自动换季互不覆盖', t => {
  const items = devicePreferences(t)
  const july = new Date(2026, 6, 1)
  items.set(seasonKey, 'spring')
  assert.deepEqual(readTheme(true, july), {
    country: 'japan', appearance: 'system', night: true, mode: 'spring', calendar: 'summer', season: 'spring'
  })
  saveCountry('china')
  saveAppearance('day')
  assert.equal(landscape(readTheme(true, july), 'spring', true), './jiangnan.svg#spring')
  assert.equal(readTheme(true, july).season, 'spring')
  saveAppearance('night')
  saveSeason('auto')
  const theme = readTheme(false, july)
  assert.equal(landscape(theme, theme.season), './jiangnan.svg#summer-night-still')
  saveCountry('usa')
  assert.equal(readTheme(false, july).mode, 'auto')
  assert.equal(landscape(readTheme(false, july), theme.season), './golden-gate.svg#summer-night-still')
  saveAppearance('system')
  assert.equal(readTheme(true, july).night, true)
  assert.equal(readTheme(false, july).night, false)
  saveCountry('japan')
  assert.equal(items.size, 0)
  items.set(countryKey, '__proto__')
  items.set(appearanceKey, 'unknown')
  assert.equal(readTheme(false, july).country, 'japan')
  assert.equal(readTheme(false, july).appearance, 'system')
})

test('各国地名和四季名称都有繁中、日文和英文翻译', () => {
  for (const { name, place, seasons } of Object.values(countries)) {
    for (const label of [name, place, ...Object.values(seasons)]) {
      assert.equal(messages[label]?.length, 3, label)
      assert.ok(messages[label].every(value => value.trim()), label)
    }
  }
})

test('各国四季的昼夜预览与动态场景使用相同配色，离线清单包含全部画作', () => {
  const worker = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8')
  for (const [country, { artwork, seasons }] of Object.entries(countries)) {
    const svg = readFileSync(new URL('../dist/' + artwork, import.meta.url), 'utf8')
    assert.ok(worker.includes(`'${artwork}'`))
    assert.deepEqual(Object.keys(seasons), Object.keys(seasonMonths))
    for (const season of Object.keys(seasons)) {
      for (const night of [false, true]) {
        const classes = moving => {
          const url = landscape({ country, night }, season, moving)
          const id = url.split('#')[1]
          const match = svg.match(new RegExp(`<g id="${id}" class="([^"]+)"`))
          assert.ok(match, url)
          return match[1].split(' ')
        }
        const still = classes(false)
        assert.equal(still.includes('dark'), night)
        assert.deepEqual(classes(true), [...still, 'moving'])
      }
    }
  }
})
