import test from 'node:test'
import assert from 'node:assert/strict'
import { currentSeason, readSeason, saveSeason, seasonKey } from '../dist/seasons.mjs'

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

test('手动主题只写入本机偏好，恢复自动时移除偏好，无效偏好回退到自动', t => {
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
