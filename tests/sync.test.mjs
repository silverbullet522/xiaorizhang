import test from 'node:test'
import assert from 'node:assert/strict'
import { withQuotes } from '../dist/core.mjs'
import { emptyReplica, mergeLedgerChanges, mergeReplicas, readReplica, replicaLedger } from '../dist/sync-ledger.mjs'

// Exercise the same backup validation as Drive without opening the browser database.
globalThis.indexedDB = { open: () => ({}) }
const { backupDocument, validateBackup } = await import('../dist/storage.mjs')
delete globalThis.indexedDB

const fresh = () => replicaLedger(emptyReplica())
const entry = (id, note = id, sourceKey = null) => ({ id, direction: 'expense', note, sourceKey, categoryId: null })
const sync = (base, ledger, remote = [], options = {}) => mergeLedgerChanges(base, ledger, remote, { time: 100, id: 'local', ...options })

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
