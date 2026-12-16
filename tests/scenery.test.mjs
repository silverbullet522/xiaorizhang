import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  appearances, countries, landscape, nextPhaseBoundary, phaseFor, readTheme, saveAppearance, saveCountry, saveSeason
} from '../dist/seasons.mjs'
import { calicoBadge, sceneLayer } from '../dist/scene.mjs'

const hours = [[0, 'night'], [5, 'dawn'], [7, 'day'], [16, 'sunset'], [18, 'blue'], [20, 'night']]
const prefs = { weather: 'clear', cat: 'stay', event: 'off' }

function device(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const data = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
    getItem: key => data.get(key) ?? null
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
}

test('光影跟随设备时间，覆盖各个切换点和跨年，系统外观与手动选择保持独立', t => {
  device(t)
  saveCountry('china')
  saveSeason('spring')
  saveAppearance('clock')
  for (const [i, [hour, phase]] of hours.entries()) {
    const date = new Date(2026, 11, 31, hour)
    const next = nextPhaseBoundary(date)
    assert.equal(next.getTime(), new Date(2026, 11, 31, hours[i + 1]?.[0] ?? 29).getTime())
    for (const systemDark of [true, false]) {
      for (const instant of [date, new Date(next.getTime() - 1)]) {
        const theme = readTheme(systemDark, instant)
        assert.equal(phaseFor(theme), phase)
        assert.equal(theme.night, phase === 'night' || phase === 'blue')
        assert.equal(theme.country, 'china')
        assert.equal(theme.season, 'spring')
      }
    }
  }
  const noon = new Date(2026, 0, 1, 12)
  saveAppearance('sunset')
  assert.equal(phaseFor(readTheme(true, noon)), 'sunset')
  saveAppearance('system')
  assert.equal(phaseFor(readTheme(true, noon)), 'night')
  assert.equal(phaseFor(readTheme(false, noon)), 'day')
})

test('三国四季五个时段的全图、动图、前后景使用相同画作和配色', () => {
  for (const [country, { artwork, seasons }] of Object.entries(countries)) {
    const source = readFileSync(new URL('../dist/' + artwork, import.meta.url), 'utf8')
    const ids = new Map([...source.matchAll(/<g id="([^"]+)" class="([^"]+)"/g)].map(([, id, classes]) => [id, classes]))
    assert.match(source, /<g id="distance">/)
    assert.match(source, /<g id="foreground">/)
    for (const season of Object.keys(seasons)) {
      for (const phase of Object.keys(appearances).filter(value => !['system', 'clock'].includes(value))) {
        const theme = { season, country, phase, night: phase === 'night' || phase === 'blue' }
        const key = landscape(theme, season, true).split('#')[1]
        const colors = ids.get(key + '-still')
        assert.ok(colors, artwork + ' ' + key)
        assert.equal(colors.includes('dark'), theme.night)
        assert.equal(ids.get(key), colors + ' moving')
        const scene = sceneLayer(prefs, theme)
        for (const plane of ['close', 'far']) {
          assert.equal(ids.get(key + '-' + plane), colors + ' ' + plane + ' moving')
          assert.ok(scene.includes(artwork + '#' + key + '-' + plane))
        }
      }
    }
  }
})

test('三花猫可单独关闭，夜晚会打盹，雨天有屋檐，徽章没有交互元素', () => {
  for (const country of Object.keys(countries)) {
    const theme = { country, season: 'winter', night: true }
    const night = sceneLayer(prefs, theme)
    assert.match(night, /<button [^>]*asleep[^>]*data-action="pet-calico"/)
    assert.doesNotMatch(sceneLayer({ ...prefs, cat: 'off' }, theme), /pet-calico/)
    assert.doesNotMatch(sceneLayer(prefs, { ...theme, night: false }), /asleep/)
    assert.match(sceneLayer({ ...prefs, weather: 'rain' }, theme), /class="shelter"/)
  }
  assert.match(calicoBadge(), /^<svg aria-hidden="true"/)
  assert.doesNotMatch(calicoBadge(), /button|data-action/)
})
