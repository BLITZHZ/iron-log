import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openStore, attempt, saveField, finish, restore, previousBackup, rawDump } from '../src/storage.js'
import { makeBackup } from '../src/dataFormat.js'
import { androidStorage } from '../src/androidStorage.js'

const draft = { id: 2, type: 'A', date: '2026-03-01T10:00:00.000Z',
  exercises: [{ id: 'x', name: 'Жим', weight: '35', reps: ['8', ''] }] }
const legacy = {
  'iron-program': '{"A":["Жим"]}', 'iron-history': '[]', 'iron-current': JSON.stringify(draft),
  'iron-transaction': null, 'iron-before-import': null, 'iron-damaged': 'original',
}
const source = { getItem: key => legacy[key] }
const unavailable = () => { throw Error('legacy unavailable') }

// A fresh JS context can only see committed rows. Android tests cover the actual SQLite boundary.
function fixture() {
  let snapshot
  const native = {
    load: () => snapshot ? JSON.stringify(snapshot) : 'new',
    migrate: raw => {
      if (snapshot) return false
      snapshot = { revision: 1, values: JSON.parse(raw) }
      return true
    },
    put: (revision, key, encoded) => {
      if (revision !== snapshot.revision) return false
      snapshot.values[key] = JSON.parse(encoded)
      snapshot.revision++
      return true
    },
  }
  return { native, open: (getLegacy = unavailable) => androidStorage(native, getLegacy) }
}

test('AND-06 fresh context sees last weight and reps without lifecycle events or legacy access', () => {
  const { open } = fixture()
  const storage = open(() => source)
  assert.deepEqual(rawDump(storage), legacy)
  let session = openStore(storage)
  for (const [weight, reps] of [['45.5', ['8', '']], ['45.5', ['8', '13']], ['45.5', ['8', '13', '9']]]) {
    const next = { ...draft, exercises: [{ ...draft.exercises[0], weight, reps }] }
    session = saveField(storage, session, 'currentWorkout', next)
    assert.deepEqual(openStore(open()).data.currentWorkout, next)
  }
  assert.equal(legacy['iron-current'], JSON.stringify(draft))
})

test('failed or partial migration never opens an empty replacement', () => {
  const { native, open } = fixture()
  assert.throws(() => open(() => ({ getItem: key => key === 'iron-history' ? unavailable() : source.getItem(key) })))
  assert.equal(native.load(), 'new')
  assert.throws(() => androidStorage({ ...native, migrate: () => false }, () => source))
  assert.throws(() => androidStorage({ ...native, load: () => '{"revision":1,"values":{}}' }, () => source))
  assert.throws(() => androidStorage({ ...native, load: () => null }, () => source))
  assert.deepEqual(rawDump(open(() => source)), legacy)
})

test('malformed legacy data and pending finish remain recoverable after migration', () => {
  const corrupt = fixture().open(() => ({ getItem: k => k === 'iron-history' ? '[{' : source.getItem(k) }))
  assert.ok(openStore(corrupt).problem)
  assert.equal(rawDump(corrupt)['iron-history'], '[{')
  const { open } = fixture()
  const first = open(() => ({ getItem: k => k === 'iron-transaction'
    ? JSON.stringify({ type: 'finish', draft }) : source.getItem(k) }))
  assert.equal(openStore(first).recovered, 'draft')
  assert.deepEqual(openStore(open()).data.currentWorkout, draft)
})

test('rejected or ambiguous commit blocks stale writes and never silently falls back', () => {
  const { open, native } = fixture()
  const storage = open(() => source)
  const session = openStore(storage)
  native.put = () => false
  const result = attempt(storage, session, () => saveField(storage, session, 'currentWorkout', null))
  assert.ok(result.error)
  assert.ok(result.session.problem)
  assert.deepEqual(openStore(open()).data.currentWorkout, draft)
})

test('stale writers cannot resurrect a finished draft and import snapshot survives reopening', () => {
  const { open } = fixture()
  const storage = open(() => source)
  const stale = open()
  const before = openStore(storage)
  finish(storage, before)
  assert.throws(() => stale.setItem('iron-current', JSON.stringify(draft)))
  const saved = openStore(open()).data
  assert.deepEqual(saved.history, [draft])
  assert.equal(saved.currentWorkout, null)
  restore(storage, openStore(storage), makeBackup(before.data))
  assert.deepEqual(previousBackup(open()).history, [draft])
  assert.deepEqual(openStore(open()).data.currentWorkout, draft)
})
