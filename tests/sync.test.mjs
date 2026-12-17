import test from 'node:test'
import assert from 'node:assert/strict'
import { withQuotes } from '../dist/core.mjs'
import { emptyReplica, mergeLedgerChanges, mergeReplicas, readReplica, replicaLedger, withPresets } from '../dist/sync-ledger.mjs'

// Exercise the same backup validation as Drive without opening the browser database.
globalThis.indexedDB = { open: () => ({}) }
const { backupDocument, validateBackup } = await import('../dist/storage.mjs')
delete globalThis.indexedDB

const fresh = () => replicaLedger(emptyReplica())
const entry = (id, note = id, sourceKey = null) => ({ id, direction: 'expense', note, sourceKey, categoryId: null })
const sync = (base, ledger, remote = [], options = {}) => mergeLedgerChanges(base, ledger, remote, { time: 100, id: 'local', ...options })

const oldCategories = () => fresh().categories.filter(item => item.parentId !== 'misc-4')
  .map(item => item.id === 'misc-4' ? { ...item, parentId: 'misc' } : item)

test('旧版还款分类原位升级，重复打开和恢复备份保留流水、计划、预算和自定义图标', () => {
  const categories = oldCategories()
  const card = categories.find(item => item.id === 'misc-4')
  card.icon = 'wallet'
  card.name = '信用卡扣款'
  const ledger = { ...fresh(), categories }
  const at = '2026-12-01T00:00:00'
  ledger.entries.push({ ...entry('paid'), at, createdAt: at + '.000Z', categoryId: card.id, currency: 'JPY', minor: 300,
    settlementYen: null, sourceRate: null, yen: 300, yuan: null, fx: {}, independent: true })
  ledger.features.budgets.push({ id: 'budget', categoryId: card.id, currency: 'JPY', minor: 9000 })
  ledger.features.bills.push({ id: 'plan', name: '卡费', categoryId: card.id, independent: true,
    start: '2026-12-01', next: '2027-01-01', cycle: 'monthly', currency: 'JPY', minor: 5000 })
  const upgraded = withPresets(categories, [])
  assert.equal(card.parentId, 'misc')
  assert.deepEqual(upgraded.find(item => item.id === card.id), { ...card, parentId: null })
  assert.deepEqual(upgraded.filter(item => item.parentId === card.id).slice(0, 3).map(item => item.name), ['PayPay卡', '乐天卡', '煤炉卡'])
  assert.ok(withPresets(upgraded, []).every((item, i) => item === upgraded[i]))
  assert.deepEqual(validateBackup(backupDocument(ledger)), { ...ledger, categories: upgraded })
})

test('旧版预设别名和重名一级分类共存，删除后的预设不会恢复', () => {
  const categories = oldCategories().map(item => item.id === 'misc-4' ? { ...item, id: 'mycard', presetId: item.id } : item)
  const card = categories.find(item => item.id === 'mycard')
  card.name = '卡'.repeat(24)
  const taken = [card.name, '卡'.repeat(19) + '（原分类）'].map((name, i) => ({
    id: 'custom' + i, name, parentId: null, direction: 'expense', icon: 'wallet'
  }))
  categories.push(...taken)
  const upgraded = validateBackup(backupDocument({ ...fresh(), categories, deletedPresets: ['misc-4-0'] }))
  const root = upgraded.categories.find(item => item.id === card.id)
  assert.equal(root.parentId, null)
  assert.equal(root.name, '卡'.repeat(18) + '（原分类2）')
  assert.deepEqual(upgraded.categories.filter(item => item.id.startsWith('custom')), taken)
  assert.equal(upgraded.categories.find(item => item.id === 'misc-4-1').parentId, card.id)
  assert.ok(!upgraded.categories.some(item => ['misc-4', 'misc-4-0'].includes(item.id)))
  assert.deepEqual(validateBackup(backupDocument(upgraded)), upgraded)
  const deleted = withPresets(oldCategories().filter(item => item.id !== 'misc-4'), ['misc-4'])
  assert.ok(!deleted.some(item => item.id === 'misc-4' || item.parentId === 'misc-4'))
})

test('旧设备的分类设置与新设备的分卡还款合并后保留卡种，不回写覆盖远端用户修改', () => {
  const old = { ...fresh(), categories: oldCategories() }
  const base = { ...emptyReplica(), setup: { stamp: [10, 'old'], value: old } }
  const remote = { ...base, setup: { stamp: [11, 'old'], value: { ...old, currency: 'CNY' } } }
  const payment = { ...entry('card-payment'), independent: true, categoryId: 'misc-4-0' }
  const result = sync(base, { ...fresh(), entries: [payment] }, [remote])
  const merged = replicaLedger(result)
  assert.equal(merged.currency, 'CNY')
  assert.deepEqual(merged.entries, [payment])
  assert.deepEqual(merged.categories, fresh().categories)
  assert.deepEqual(old.categories, oldCategories())
})

test('独立设备的新增和修改可以合并，空设备不会覆盖云端分类设置', () => {
  const a = sync(emptyReplica(), { ...fresh(), currency: 'CNY', entries: [entry('a')] })
  const b = sync(emptyReplica(), { ...fresh(), entries: [entry('b')] }, [], { id: 'other' })
  const merged = sync(emptyReplica(), fresh(), [a, b])
  assert.equal(replicaLedger(merged).currency, 'CNY')
  assert.deepEqual(replicaLedger(merged).entries.map(item => item.id), ['a', 'b'])

  const edit = sync(merged, { ...replicaLedger(merged), entries: [entry('a', '改备注'), entry('b')] })
  assert.equal(replicaLedger(mergeReplicas([merged, edit])).entries[0].note, '改备注')
})

test('同来源流水只出现一次，删除标记不会在合并旧版本时复活', () => {
  const a = sync(emptyReplica(), { ...fresh(), entries: [entry('import-a', '午餐', 'file:receipt:1')] })
  const b = sync(emptyReplica(), { ...fresh(), entries: [entry('import-b', '午餐', 'file:receipt:1')] }, [], { id: 'other' })
  const merged = mergeReplicas([a, b])
  assert.equal(replicaLedger(merged).entries.length, 1)
  const removed = sync(merged, { ...replicaLedger(merged), entries: [] }, [merged])
  assert.deepEqual(replicaLedger(mergeReplicas([a, b, removed])).entries, [])
})

test('一次性独立计划支持零流水备份，两台设备提前还款合并后仍只有一笔', () => {
  const ledger = fresh()
  const bill = { id: 'card', name: '信用卡还款', categoryId: null, independent: true, currency: 'JPY', minor: 45000,
    cycle: 'once', start: '2027-01-05', next: '2027-01-05' }
  ledger.features.bills = [bill]
  const roundTrip = value => validateBackup(JSON.parse(JSON.stringify(backupDocument(value))))
  const base = sync(emptyReplica(), roundTrip(ledger))
  assert.deepEqual(replicaLedger(base).features.bills, [bill])
  const paid = { ...bill, next: null }
  const at = '2026-12-31T09:00:00'
  const settle = id => {
    const current = replicaLedger(base)
    current.features.bills = [paid]
    current.entries = [{ ...entry(id, bill.name, 'recurring:card:2027-01-05'), at, createdAt: at + '.000Z',
      independent: true, currency: 'JPY', minor: bill.minor, settlementYen: null, sourceRate: null, yen: bill.minor, yuan: null, fx: {} }]
    return sync(base, current, [], { id })
  }
  const merged = roundTrip(replicaLedger(mergeReplicas([base, settle('phone'), settle('tablet')])))
  assert.deepEqual(merged.features.bills, [paid])
  assert.equal(merged.entries.length, 1)
  assert.equal(merged.entries[0].at, at)
  assert.equal(merged.entries[0].sourceKey, 'recurring:card:2027-01-05')
})

test('独立账本和工资模板经过换算、备份及云同步仍保留归属，可将流水移回日常', () => {
  const ledger = fresh()
  const at = '2026-03-01T10:00:00'
  const daily = { ...entry('coffee'), at, createdAt: at + '.000Z', currency: 'JPY', minor: 300,
    settlementYen: null, sourceRate: null, yen: 300, yuan: null, fx: {} }
  const bill = { id: 'pay', name: '工资', categoryId: 'salary', direction: 'income', independent: true,
    start: '2026-03-01', next: '2026-04-01', cycle: 'monthly', currency: 'JPY', minor: 210000 }
  const salary = withQuotes({ ...daily, id: 'income', direction: bill.direction, independent: true, categoryId: 'salary',
    note: bill.name, minor: bill.minor, sourceKey: 'recurring:pay:2026-03-01' }, { CNY: { date: '2026-02-27', rate: 0.05 } })
  ledger.features.bills.push(bill)
  ledger.entries = [daily, salary]
  const backup = JSON.parse(JSON.stringify(backupDocument(ledger)))
  assert.deepEqual(validateBackup(backup), ledger)
  assert.equal(salary.yuan, 1050000)
  assert.equal(salary.independent, true)
  const replica = sync(emptyReplica(), ledger)
  const remote = readReplica(JSON.parse(JSON.stringify({ format: 'hiba-drive-sync', version: 1, replica })))
  const other = sync(emptyReplica(), fresh(), [remote])
  const merged = validateBackup(backupDocument(replicaLedger(other)))
  assert.deepEqual(merged.features.bills, [bill])
  assert.deepEqual(merged.entries, [daily, salary])
  delete merged.entries[1].independent
  const updated = sync(other, merged, [remote])
  assert.deepEqual(replicaLedger(updated).entries, merged.entries)
  assert.equal(replicaLedger(updated).features.bills[0].independent, true)
  backup.entries[1].independent = 'true'
  assert.throws(() => validateBackup(backup), /无法恢复/)
})

test('清除同步账本丢弃清除前的数据，并保留之后录入的新流水', () => {
  const before = sync(emptyReplica(), { ...fresh(), currency: 'CNY', entries: [entry('old')] })
  const unseen = sync(before, { ...replicaLedger(before), entries: [entry('old'), entry('unseen')] })
  const cleared = sync(before, { ...fresh(), entries: [entry('new')] }, [unseen], { reset: true })
  const oldDevice = sync(before, { ...replicaLedger(before), entries: [entry('old', '离线修改')] }, [cleared])
  assert.equal(replicaLedger(oldDevice).currency, 'JPY')
  assert.deepEqual(replicaLedger(oldDevice).entries, [entry('new')])
})

test('非法云端副本会停止同步', () => {
  assert.throws(() => readReplica({ format: 'hiba-drive-sync', version: 2, replica: emptyReplica() }), /invalid-cloud/)
  const replica = sync(emptyReplica(), { ...fresh(), entries: [entry('a')] })
  const payload = { format: 'hiba-drive-sync', version: 1, replica }
  assert.deepEqual(readReplica(JSON.parse(JSON.stringify(payload))), replica)
  replica.entries.push(replica.entries[0])
  assert.throws(() => readReplica(payload), /invalid-cloud/)
})
