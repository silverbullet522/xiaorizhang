import test from 'node:test'
import assert from 'node:assert/strict'
import { categoryName, saveLanguage, systemLanguage } from '../dist/i18n.mjs'
import { cardCategoryId, defaults } from '../dist/core.mjs'

test('卡片名称随界面语言切换，保留用户改过的卡名', () => {
  const cards = defaults.filter(item => item.parentId === cardCategoryId).slice(0, 3)
  globalThis.localStorage = { setItem() {} }
  try {
    saveLanguage('ja')
    assert.deepEqual(cards.map(categoryName), ['PayPayカード', '楽天カード', 'メルカード'])
    assert.equal(categoryName({ ...cards[1], id: 'mine', presetId: cards[1].id }), '楽天カード')
    assert.equal(categoryName({ ...cards[1], name: '乐天家庭卡' }), '乐天家庭卡')
    saveLanguage('zh-TW')
    assert.deepEqual(cards.map(categoryName), ['PayPay卡', '樂天卡', '煤爐卡'])
    saveLanguage('en')
    assert.deepEqual(cards.map(categoryName), ['PayPay Card', 'Rakuten Card', 'Mercard'])
  } finally {
    saveLanguage('zh-CN')
    delete globalThis.localStorage
  }
})

test('按系统语言偏好顺序选择支持的语言，未匹配时使用简体中文', () => {
  assert.equal(systemLanguage(['ja-JP', 'en-US']), 'ja')
  assert.equal(systemLanguage(['de-DE', 'en-GB']), 'en')
  assert.equal(systemLanguage(['zh-HK']), 'zh-TW')
  assert.equal(systemLanguage(['zh-Hant-CN']), 'zh-TW')
  assert.equal(systemLanguage(['zh-Hans-TW']), 'zh-CN')
  assert.equal(systemLanguage(['zh-SG']), 'zh-CN')
  assert.equal(systemLanguage(['fr-FR']), 'zh-CN')
})
