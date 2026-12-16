import assert from 'node:assert/strict'
import test from 'node:test'

const preference = { matches: true }
globalThis.matchMedia = () => preference
const { collapseEntry, remainingDeletionHeight } = await import('../dist/motion.mjs')
delete globalThis.matchMedia

test('删除动画结束到读取账本完成之间，旧行不会恢复高度', async () => {
  const day = { style: {} }
  const row = {
    closest: () => day, parentElement: { childElementCount: 2 },
    offsetHeight: 64, style: {},
    animate(frames) {
      assert.equal(frames[0].height, '64px')
      assert.equal(frames.at(-1).height, '0px')
      return { finished: Promise.resolve() }
    }
  }
  await collapseEntry(row)
  assert.equal(row.style.height, '0px')
  assert.equal(day.style.height, undefined)
})

test('删除当日唯一流水时连同日期标题一起收起，减少动态效果时也保持收起', async () => {
  const day = { style: {}, offsetHeight: 101, animate: () => assert.fail('不应播放动画') }
  const row = { closest: () => day, parentElement: { childElementCount: 1 } }
  preference.matches = false
  try {
    await collapseEntry(row)
    assert.equal(day.style.height, '0px')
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
