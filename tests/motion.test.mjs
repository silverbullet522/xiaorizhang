import assert from 'node:assert/strict'
import test from 'node:test'

const preference = { matches: true }
globalThis.matchMedia = () => preference
const { animateDeletion, deletionPosition, deletionScroll, entryPosition, entryScroll, remainingDeletionHeight } = await import('../dist/motion.mjs')
delete globalThis.matchMedia

function listAt(top, entries) {
  const rows = Object.entries(entries).map(([value, y]) => ({
    dataset: { value }, getBoundingClientRect: () => ({ top: y, height: 64, bottom: y + 64 })
  }))
  return {
    querySelectorAll: selector => selector === '.transaction' ? rows : [],
    getBoundingClientRect: () => ({ top })
  }
}

test('新建时只记录屏幕内的流水，保存后抵消新增行或新日期组的高度', () => {
  const position = entryPosition(listAt(-500, { off: -40, a: 139, b: 244, below: 852 }), 1239, 56, 852)
  assert.deepEqual([...position.anchors], [['a', 139], ['b', 244]])
  assert.equal(entryScroll(position, listAt(-500, { added: -450, a: 203, b: 308 }), 1239), 1303)
  // A different day was added and the first visible row no longer matches the filter.
  assert.equal(entryScroll(position, listAt(-500, { b: 349 }), 1239), 1344)
  assert.equal(entryScroll(position, listAt(-500, {}), 1279), 1239)
})

test('连续记账不重复补偿浏览器的滚动，稍后汇率更新沿用新的阅读位置', () => {
  const position = entryPosition(listAt(-500, { a: 139 }), 1239, 56, 852)
  assert.equal(entryScroll(position, listAt(-564, { a: 139 }), 1303), 1303)
  const next = entryPosition(listAt(-564, { a: 139 }), 1303, 56, 852)
  assert.equal(entryScroll(next, listAt(-564, { a: 203 }), 1303), 1367)
  const moved = entryPosition(listAt(-900, { a: -133, b: 90 }), 1639, 56, 852)
  assert.equal(entryScroll(moved, listAt(-935, { b: 55 }), 1639), 1604)
})

test('首页顶部、摘要可见或首次记账时，保存后保持打开面板前的页面位置', () => {
  for (const [list, y] of [[listAt(10, { a: 77 }), 0], [listAt(130, { a: 172 }), 530], [null, 200]]) {
    const position = entryPosition(list, y, 56, 852)
    assert.equal(entryScroll(position, listAt(10, { a: 141 }), y + 40), y)
  }
})

test('删除确认前固定上一笔相对屏幕的位置，补偿提醒栏出现和页面位移', () => {
  const before = deletionPosition(listAt(-580, { a: 150, b: 214, c: 278 }), 'b', 1200)
  assert.equal(before.anchor, 'a')
  assert.equal(deletionScroll(before, listAt(-580, { a: 150, c: 214 }), 1200), 1200)
  // After the prompt the viewport shifted 40px, and a 72px bill reminder appeared.
  assert.equal(deletionScroll(before, listAt(-548, { a: 182, c: 246 }), 1240), 1272)
  const after = listAt(-580, { a: 150, c: 214 })
  assert.equal(deletionScroll(before, after, 1272), 1272)
  assert.equal(before.positions.get('c') - 214, 64)
})

test('删除首笔、最后一笔或锚点已变化时按列表顶部定位，不把首页顶端滚走', () => {
  const list = listAt(126, { a: 168, b: 232 })
  const first = deletionPosition(list, 'a', 534)
  assert.equal(deletionScroll(first, listAt(91, { b: 133 }), 534), 499)
  assert.equal(deletionScroll(deletionPosition(list, 'b', 534), listAt(91, {}), 534), 499)
  assert.equal(deletionScroll(deletionPosition(list, 'a', 0), listAt(163, {}), 0), 0)
})

test('减少动态效果只取消补位动画，不影响滚动补偿', () => {
  preference.matches = false
  try {
    const before = deletionPosition(listAt(65, { a: 105 }), 'a', 500)
    assert.equal(deletionScroll(before, listAt(115, {}), 500), 550)
    animateDeletion({ get children() { assert.fail('不应播放动画') } }, before)
  } finally { preference.matches = true }
})

test('列表底部删除后保持原位，回滚时逐步释放留白，弹性滚动不拉长页面', () => {
  // A 105px day disappeared from the bottom of a 2687px page.
  assert.equal(remainingDeletionHeight(2687, 1843, 844, 739), '2687px')
  assert.equal(remainingDeletionHeight(2687, 1873, 844, 709), '2687px')
  assert.equal(remainingDeletionHeight(2687, 1800, 844, 782), '2644px')
  assert.equal(remainingDeletionHeight(2644, 1738, 844, 844), '')
  assert.equal(remainingDeletionHeight(2687, 0, 844, 500), '')
  assert.equal(remainingDeletionHeight(2687, 1843, 844, 100), '2365px')
})
