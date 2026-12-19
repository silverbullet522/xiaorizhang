import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyFeatures, orderedTemplates, pendingFeatureRestore, readFeatures, reorderTemplates, validFeature } from '../dist/features.mjs'
import { bindTemplatePress, createTemplates } from '../dist/templates.mjs'

const template = { id: 'b', name: '拿铁', note: '<Starbucks>', categoryId: 'coffee', currency: 'JPY', minor: 500,
  direction: 'expense', rank: 0, independent: false }
const categories = new Map([['coffee', 'expense']])

test('模板验证归属、方向与币种，恢复时重映射本地分类且不会覆盖本机', () => {
  const incoming = readFeatures({templates: [template]}, categories)
  assert.deepEqual(incoming.templates, [template])
  const restored = pendingFeatureRestore(emptyFeatures(), incoming, () => 'my-coffee')
  assert.equal(restored.features.templates[0].categoryId, 'my-coffee')
  assert.equal(pendingFeatureRestore(incoming, incoming).templatesRestored, 0)
  for (const field of [{rank:-1},{currency:'X'},{direction:'income'},{minor:0},{minor:1.1},{independent:'no'},{name:' '}]) {
    assert.equal(validFeature('templates', { ...template, ...field }, categories), null)
  }
})

test('排序在按 ID 同步之后仍然有效，不修改旧模板', () => {
  const items = [template, {...template, id:'a', rank:1}, {...template, id:'c', rank:2}]
  const moved = reorderTemplates(items, 'a', 1)
  assert.deepEqual(orderedTemplates([...moved].reverse()).map(item => item.id), ['b','c','a'])
  assert.deepEqual(reorderTemplates(moved, 'a', -1), items)
  assert.equal(reorderTemplates(items, 'b', -1), items)
  assert.equal(reorderTemplates(items, 'missing', 1), items)
})

test('选用模板仅预填新增表单，不带旧流水日期、账单来源或其他副作用', () => {
  let draft
  const ui = createTemplates({state:{features:{templates:[template]}}, openEntry:(...args) => { draft=args }})
  ui.actions['use-template']({value:'b'})
  assert.deepEqual(draft, [null, null, null, template])
  assert.equal(draft[3].day, undefined)
})

test('轻点及滑动取消长按，长按仅打开一次并拦截随后的合成点击', async () => {
  const root = new EventTarget()
  const control = { isConnected:true }
  root.closest = () => control
  let opened = 0
  bindTemplatePress(root, () => opened++)
  const fire = (type, x = 1) => root.dispatchEvent(Object.assign(new Event(type, {cancelable:true}),
    { pointerId:1, button:0, detail:1, isPrimary:true, clientX:x, clientY:1 }))
  fire('pointerdown')
  fire('pointerup')
  assert.ok(fire('click'))
  fire('pointerdown')
  fire('pointermove', 45)
  fire('pointerup')
  fire('pointerdown')
  await new Promise(resolve => setTimeout(resolve, 500))
  fire('pointerup')
  assert.equal(opened, 1)
  assert.equal(fire('click'), false)
  assert.ok(fire('click'))
})
