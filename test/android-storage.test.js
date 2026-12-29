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

test('D18 migration distinguishes absent keys from literal null and checks every returned row', () => {
  const rows = { ...legacy, 'iron-current': 'null', 'iron-damaged': null }
  const getLegacy = () => ({ getItem: key => rows[key] })
  const { open } = fixture()
  assert.deepEqual(rawDump(open(getLegacy)), rows)
  assert.deepEqual(rawDump(open()), rows)

  for (const key of Object.keys(rows)) {
    const { native, open: migrate } = fixture()
    const load = native.load
    native.load = () => {
      const raw = load()
      if (raw === 'new') return raw
      const snapshot = JSON.parse(raw)
      snapshot.values[key] = rows[key] === null ? 'null' : null
      return JSON.stringify(snapshot)
    }
    assert.throws(() => migrate(getLegacy), /подтвердить запись/, key)
  }
})

test('D18 invalid native revisions block opening even with six valid rows', () => {
  for (const revision of [0, -1, 1.5, '1', Number.MAX_SAFE_INTEGER + 1]) {
    const native = { load: () => JSON.stringify({ revision, values: legacy }) }
    assert.throws(() => androidStorage(native, unavailable), /подтвердить запись/, String(revision))
  }
})

test('D18 lost migration acknowledgement resumes from committed rows without rereading WebView', () => {
  const { native, open } = fixture()
  const migrate = native.migrate
  native.migrate = raw => {
    assert.equal(migrate(raw), true)
    throw Error('lost reply')
  }
  assert.throws(() => open(() => source), /lost reply/)
  assert.deepEqual(rawDump(open()), legacy)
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

test('D18 interrupted finish migrates and survives a lost reply during draft cleanup', () => {
  const rows = { ...legacy, 'iron-history': JSON.stringify([draft]),
    'iron-transaction': JSON.stringify({ type: 'finish', draft }) }
  const { native, open } = fixture()
  const storage = open(() => ({ getItem: key => rows[key] }))
  const put = native.put
  native.put = (...args) => {
    const committed = put(...args)
    native.put = put
    if (committed) throw Error('lost reply')
    return false
  }
  assert.match(openStore(storage).problem.message, /lost reply/)
  assert.throws(() => storage.setItem('iron-current', rows['iron-current']))
  assert.deepEqual(rawDump(open()), { ...rows, 'iron-current': null })
  assert.equal(openStore(open()).recovered, 'finished')
  const reopened = openStore(open())
  assert.equal(reopened.recovered, false)
  assert.equal(reopened.data.currentWorkout, null)
  assert.deepEqual(reopened.data.history, [draft])
})

test('rejected commit blocks stale writes and never silently falls back', () => {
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
