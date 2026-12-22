import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  appearances, countries, landscape, nextPhaseBoundary, phaseFor, readTheme, saveAppearance, saveCountry, saveSeason
} from '../dist/seasons.mjs'
import {
  calicoBadge, chooseScenery, liveDrawing, petCalico, sceneLayer, sceneMoves, scenery, sceneryControls, sceneryKey, towerTime
} from '../dist/scene.mjs'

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

test('各地四季五个时段内联完整画作，交通工具和季节特效共用激活的图层', () => {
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
        assert.match(scene, /class="live-landscape"/)
        assert.doesNotMatch(scene, /far-plane|close-plane/)
        const live = liveDrawing(source, key)
        assert.doesNotMatch(live, /:target|:root/)
        const vehicle = { japan: '#train', hokkaido: '#tram', china: '#boat', usa: '.car' }[country]
        assert.ok(live.includes('.moving#' + key + ' ~ * ' + vehicle + ' {'))
        const effect = { japan: '.fall', hokkaido: '.flurry', china: '.float', usa: '.breeze' }[country]
        assert.ok(live.includes('.moving#' + key + ' ~ * ' + effect + ' { animation:'))
      }
    }
  }
})

test('札幌电视塔用日本时间逐分显示四位数码，跨午夜归零，静态明信片保留地名', () => {
  const digits = iso => towerTime(new Date(iso)).map(d => d.split('M').length - 1)
  assert.deepEqual(digits('2026-12-23T14:59:59Z'), [5, 5, 5, 6]) // 23:59
  assert.deepEqual(digits('2026-12-23T15:00:00Z'), [6, 6, 6, 6]) // 00:00
  assert.deepEqual(digits('2026-12-23T09:14:00Z'), [2, 7, 2, 4]) // 18:14
  const shapes = Array.from({length:10}, (_, n) => towerTime(new Date(Date.UTC(2026, 11, 23, 15, n)))[3])
  assert.equal(new Set(shapes).size, 10)
  const scene = readFileSync(new URL('../dist/sapporo.svg', import.meta.url), 'utf8')
  const board = scene.match(/<g id="digital-clock" display="none"[^>]*>(.*?)<\/g>/s)[1]
  assert.equal(board.match(/<path/g).length, 4)
  assert.match(scene, /<text[^>]+>SAPPORO<\/text>/)
  const ids = [...scene.matchAll(/ id="([^"]+)"/g)].map(match => match[1])
  assert.equal(ids.length, new Set(ids).size)
  for (const [, asset] of scene.matchAll(/(?:href="|url\()#([\w-]+)/g)) assert.ok(ids.includes(asset), asset)
})

test('风景默认尊重系统偏好，也能单独开启或关闭', () => {
  assert.equal(sceneMoves('system', false), false)
  assert.equal(sceneMoves('system', true), true)
  assert.equal(sceneMoves('on', false), true)
  assert.equal(sceneMoves('off', true), false)
})

test('深夜画作衔接页头，晴夜才有流星，盛夏才有萤火，节日烟花独占天空', () => {
  const css = readFileSync(new URL('../dist/scenery.css', import.meta.url), 'utf8')
  for (const [country, { artwork }] of Object.entries(countries)) {
    const svg = readFileSync(new URL('../dist/' + artwork, import.meta.url), 'utf8')
    const sky = svg.match(/\.dark:target ~ \* \{[^}]*--sky: (#[a-f\d]+)/)[1]
    assert.ok(css.includes(`[data-country="${country}"][data-light][data-phase="night"] { --sky: ${sky}`))
    const theme = { country, season: 'summer', phase: 'night', night: true }
    const layer = sceneLayer(prefs, theme)
    assert.match(layer, /class="meteor"/)
    assert.match(layer, /class="firefly"/)
    assert.doesNotMatch(sceneLayer(prefs, { ...theme, season: 'winter' }), /firefly/)
    assert.doesNotMatch(sceneLayer(prefs, { ...theme, phase: 'blue' }), /meteor|firefly/)
    assert.doesNotMatch(sceneLayer({ ...prefs, event: 'year' }, theme), /meteor/)
    for (const weather of ['rain', 'snow', 'dusk']) {
      assert.doesNotMatch(sceneLayer({ ...prefs, weather }, theme), /meteor|firefly/)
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

test('三花猫默认随风景装扮，可以单独选帽子，回礼始终属于当前地点', t => {
  device(t)
  const theme = { country: 'japan', season: 'spring', night: false }
  for (const [country, gift] of Object.entries({ japan: '富士山车票', hokkaido: '札幌雪花水晶球', china: '江南灯笼', usa: '旧金山缆车铃' })) {
    const layer = sceneLayer(scenery(), { ...theme, country })
    assert.ok(layer.includes(`data-hat="${country}"`))
    assert.ok(layer.includes(gift))
  }
  localStorage.setItem(sceneryKey, JSON.stringify({ outfit: 'invalid' }))
  assert.equal(scenery().outfit, 'local')
  chooseScenery('outfit', 'china')
  chooseScenery('cat', 'off')
  assert.doesNotMatch(sceneryControls(theme, scenery()), /data-group="outfit"|data-gift=/)
  chooseScenery('cat', 'stay')
  assert.match(sceneryControls(theme, scenery()), /data-group="outfit" data-value="china" aria-pressed="true"/)
  const traveler = sceneLayer(scenery(), theme)
  assert.match(traveler, /data-hat="china"/)
  assert.match(traveler, /富士山车票/)
  chooseScenery('outfit', 'plain')
  assert.doesNotMatch(sceneLayer(scenery(), theme), /data-hat=/)
})

test('札幌毛线帽可带到其他风景，雪花水晶球只在札幌回礼，雪花遵循动效开关', t => {
  device(t)
  const theme = { country: 'hokkaido', season: 'winter', night: false }
  assert.match(calicoBadge('local', theme.country), /data-hat="hokkaido"/)
  chooseScenery('outfit', 'hokkaido')
  const other = { ...theme, country: 'japan' }
  assert.match(sceneryControls(other, scenery()), /data-group="outfit" data-value="hokkaido" aria-pressed="true"/)
  const visitor = sceneLayer(scenery(), other)
  assert.match(visitor, /data-hat="hokkaido"/)
  assert.doesNotMatch(visitor, /globe-snow|札幌雪花水晶球/)
  const local = sceneLayer({ ...prefs, weather: 'rain', outfit: 'plain' }, theme)
  assert.doesNotMatch(local, /data-hat=|undefined/)
  assert.match(local, /globe-snow/)
  assert.match(local, /data-gift="三花猫送你一颗札幌雪花水晶球。"/)
  const css = readFileSync(new URL('../dist/scenery.css', import.meta.url), 'utf8')
  assert.match(css, /\[data-scenery="moving"\] \.journey-cat\[data-trick\] \.globe-snow \{ animation:/)
})

test('连续摸猫会换动作并延长回礼时间，无障碍提示随之消失', t => {
  const callbacks = new Set()
  t.mock.method(globalThis, 'setTimeout', callback => {
    callbacks.add(callback)
    return callback
  })
  t.mock.method(globalThis, 'clearTimeout', callback => callbacks.delete(callback))
  const status = { dataset: { gift: '富士山车票' } }
  const animation = { currentTime: 800 }
  const flurry = { currentTime: 800 }
  const cat = {
    dataset: {}, parentElement: { querySelector: () => status },
    querySelector: () => ({ getAnimations: options => options?.subtree ? [animation, flurry] : [animation] })
  }
  petCalico(cat)
  const first = cat.dataset.trick
  assert.equal(status.textContent, status.dataset.gift)
  petCalico(cat)
  assert.notEqual(cat.dataset.trick, first)
  assert.equal(animation.currentTime, 0)
  assert.equal(flurry.currentTime, 0)
  assert.equal(callbacks.size, 1)
  for (const callback of callbacks) callback()
  assert.equal(status.textContent, '')
  assert.equal(cat.dataset.trick, undefined)
})
