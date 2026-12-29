import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import { exportFile } from '../src/backupFiles.js'
import { makeBackup, readBackupFile } from '../src/dataFormat.js'
import { attempt, openStore, saveField, finish, restore, previousBackup, rawDump } from '../src/storage.js'

const P = 'iron-program'
const H = 'iron-history'
const C = 'iron-current'
const pending = 'iron-transaction'
const date = '2026-03-01T10:00:00.000Z'
const exercises = [{ id: 'x', name: 'Жим', weight: '35', reps: ['8', ''] }]
const draft = { id: 2, type: 'A', date, exercises }
const history = [{ ...draft, id: 1 }]
const programs = [{ id: 'A', name: 'Программа A', exercises: ['Жим'] }]
const initial = { [P]: '{"A":["Жим"]}', [H]: JSON.stringify(history), [C]: JSON.stringify(draft) }
const original = { programs, history, currentWorkout: draft }
const backup = {
  app: 'IRON LOG', version: 1, exportedAt: date,
  programs: [{ id: 'a', name: 'Другая', exercises: [] }],
  history: [{ ...draft, id: 7 }, { ...draft, id: 6 }],
  currentWorkout: null,
}

// Each snapshot is the entire simulated disk at a possible process termination.
function disk(seed = initial) {
  const values = { ...seed }
  const snapshots = []
  function write(key, value) {
    if (value === null) delete values[key]
    else values[key] = value
    snapshots.push({ ...values })
  }
  return {
    values, snapshots,
    getItem: key => values[key] ?? null,
    setItem: (key, value) => write(key, value),
    removeItem: key => write(key, null),
  }
}

function quota() {
  throw new DOMException('Full', 'QuotaExceededError')
}

test('first run and old A/B data are read without writes', () => {
  const empty = disk({})
  const first = openStore(empty)
  assert.deepEqual(first.data.programs.map(p => p.id), ['A', 'B'])
  assert.deepEqual(first.data.history, [])
  assert.equal(first.data.currentWorkout, null)
  assert.deepEqual(empty.snapshots, [])
  const old = disk()
  assert.deepEqual(openStore(old).data, original)
  assert.deepEqual(old.snapshots, [])
  const both = disk({ [P]: '{"A":["Жим"],"B":[]}', [C]: 'null' })
  assert.deepEqual(openStore(both).data.programs, [...programs, { id: 'B', name: 'Программа B', exercises: [] }])
})

test('D18 legacy A/B converts on the first program edit and preserves old workouts', () => {
  const db = disk({ ...initial, [P]: '{"A":["Жим"],"B":["Тяга"]}' })
  const session = openStore(db)
  const edited = session.data.programs.map(p => p.id === 'B' ? { ...p, name: 'Спина' } : p)
  assert.deepEqual(edited, [...programs, { id: 'B', name: 'Спина', exercises: ['Тяга'] }])
  saveField(db, session, 'programs', edited)
  assert.deepEqual(db.snapshots, [{ ...initial, [P]: JSON.stringify(edited) }])
  assert.deepEqual(openStore(db).data, { ...original, programs: edited })
  assert.equal(db.snapshots.length, 1)
})

for (const [key, raw] of [[P, '{'], [P, '{}'], [P, '[null]'], [H, '[{'], [H, '[null]'], [H, 'null'],
  [C, ''], [C, '{"exercises":[{}]}'], [pending, '{}']]) {
  test('D01 blocks automatic changes to ' + key + ' containing ' + raw, () => {
    const db = disk({ ...initial, [key]: raw })
    const session = openStore(db)
    assert.ok(session.problem)
    assert.ok(!session.data)
    assert.throws(() => saveField(db, session, 'programs', []))
    assert.throws(() => finish(db, session))
    assert.equal(rawDump(db)[key], raw)
    assert.deepEqual(db.snapshots, [])
  })
}

test('D02 read failures cannot be mistaken for an empty or replaceable database', () => {
  const db = disk()
  const read = db.getItem
  db.getItem = key => { if (key === H) throw Error('denied'); return read(key) }
  const session = openStore(db)
  assert.ok(session.problem)
  db.getItem = read
  assert.throws(() => restore(db, session, backup))
  assert.deepEqual(db.snapshots, [])
})

test('normal edits persist only the edited key and are visible on restart', () => {
  const db = disk()
  const edited = { ...draft, exercises: [] }
  let session = saveField(db, openStore(db), 'currentWorkout', edited)
  assert.equal(db.values[P], initial[P])
  assert.equal(db.values[H], initial[H])
  session = saveField(db, session, 'programs', backup.programs)
  session = saveField(db, session, 'history', [])
  assert.deepEqual(openStore(db).data, { programs: backup.programs, history: [], currentWorkout: edited })
  saveField(db, session, 'currentWorkout', null)
  assert.equal(db.getItem(C), null)
})

test('D02 quota and unconfirmed writes keep the previous state', () => {
  const db = disk()
  const session = openStore(db)
  db.setItem = quota
  assert.throws(() => saveField(db, session, 'history', []), { name: 'QuotaExceededError' })
  db.setItem = () => {}
  assert.throws(() => saveField(db, session, 'currentWorkout', { ...draft, exercises: [] }))
  assert.deepEqual(session.data, original)
  assert.deepEqual(db.values, initial)
})

test('stale sessions cannot overwrite more recent data', () => {
  const db = disk()
  const stale = openStore(db)
  saveField(db, openStore(db), 'history', [])
  assert.throws(() => finish(db, stale))
  assert.throws(() => restore(db, stale, backup))
  assert.deepEqual(openStore(db).data.history, [])
})

test('D03 every finish interruption reopens as draft or exactly one saved result', () => {
  const db = disk()
  const finished = { ...original, history: [draft, ...history], currentWorkout: null }
  assert.deepEqual(finish(db, openStore(db)).data, finished)
  assert.ok(db.snapshots.length >= 2)
  for (const snapshot of db.snapshots) {
    const committed = JSON.parse(snapshot[H]).some(w => w.id === draft.id)
    if (!committed) assert.equal(snapshot[C], initial[C])
    const restart = disk(snapshot)
    const opened = openStore(restart)
    assert.deepEqual(opened.data, committed ? finished : original)
    if (snapshot[pending]) assert.equal(opened.recovered, committed ? 'finished' : 'draft')
    const reopened = openStore(restart)
    assert.deepEqual(reopened.data, committed ? finished : original)
    assert.ok(!reopened.recovered)
    assert.equal(restart.getItem(pending), null)
  }
})

test('D02 finishing checks history readback before removing the draft', () => {
  for (const fail of [quota, () => {}]) {
    const db = disk()
    const write = db.setItem
    db.setItem = (key, value) => key === H ? fail() : write(key, value)
    assert.throws(() => finish(db, openStore(db)))
    assert.equal(db.values[C], initial[C])
    assert.deepEqual(openStore(db).data, original)
  }
})

test('D03 a failed draft removal is safely completed after restart', () => {
  const db = disk()
  const remove = db.removeItem
  db.removeItem = key => key === C ? quota() : remove(key)
  assert.throws(() => finish(db, openStore(db)))
  assert.equal(db.values[C], initial[C])
  assert.ok(openStore(db).problem)
  const restart = disk(db.values)
  assert.deepEqual(openStore(restart).data.history, [draft, ...history])
  assert.equal(restart.getItem(C), null)
})

test('D04 invalid file never replaces data, even at confirmation time', () => {
  const db = disk()
  for (const bad of [{ version: 2 }, { history: [null] }, { currentWorkout: { exercises: [{}] } }]) {
    assert.throws(() => restore(db, openStore(db), { ...backup, ...bad }))
  }
  assert.deepEqual(db.snapshots, [])
})

function captureDownload(t) {
  // Capture the actual download Blob, substituting only the browser DOM and timer.
  const link = { click() { this.file = resolveObjectURL(this.href) }, remove() {} }
  globalThis.document = { createElement: () => link, body: { appendChild() {} } }
  globalThis.window = { setTimeout: fn => fn() }
  t.after(() => {
    delete globalThis.document
    delete globalThis.window
  })
  return link
}

const limit = 32 * 1024 * 1024

function boundaryBackup(extraBytes) {
  const exercises = Array(31000).fill('Ж'.repeat(536))
  const copy = makeBackup({ programs: [{ id: 'A', name: 'A', exercises }], history: [], currentWorkout: null })
  const padding = limit + extraBytes - Buffer.byteLength(JSON.stringify(copy))
  copy.programs[0].name += 'x'.repeat(padding)
  return copy
}

test('D18 a UTF-8 backup at exactly 32 MiB exports and reimports despite formatting overhead', async t => {
  const link = captureDownload(t)
  const copy = boundaryBackup(0)
  await exportFile(copy)
  assert.equal(link.file.size, limit)
  assert.deepEqual(await readBackupFile(link.file), copy)
})

test('D18 both backup exports reject one extra UTF-8 byte before download', async t => {
  const link = captureDownload(t)
  const copy = boundaryBackup(1)
  for (const prefix of ['backup', 'before-import']) {
    await assert.rejects(exportFile(copy, prefix), /32 МиБ/)
    assert.equal(link.href, undefined)
  }
})

test('D18 web download restores mixed v1 records after restart without leaking local keys', async t => {
  const link = captureDownload(t)
  const name = 'Жим "А" 🏋️\n5 × 5'
  const expected = {
    programs: [...programs, { id: 0, name, exercises: [name] }],
    history: [{ ...draft, id: '003', type: name, programId: 0, date: '2026-03-01T10:00:00Z' }, ...history],
    currentWorkout: { ...draft, exercises: [{ ...exercises[0], name, weight: 0, reps: ['', 0, '08'] }] },
  }
  const copy = makeBackup({ ...expected, 'iron-damaged': 'private recovery data' })
  await exportFile(copy)
  const { file } = link
  assert.match(link.download, /^iron-log-backup-.*\.json$/)
  assert.equal(file.type, 'application/json')
  const parsed = await readBackupFile(file)
  assert.deepEqual(parsed, { app: 'IRON LOG', version: 1, exportedAt: copy.exportedAt, ...expected })
  const db = disk()
  restore(db, openStore(db), parsed)
  assert.deepEqual(openStore(disk(db.values)).data, expected)
})

test('D03 import snapshots the last good state and is reversible via v1', () => {
  const db = disk()
  const imported = restore(db, openStore(db), backup)
  assert.deepEqual(imported.data, { programs: backup.programs, history: backup.history, currentWorkout: null })
  assert.deepEqual(openStore(db).data, imported.data)
  const previous = previousBackup(db)
  assert.equal(previous.version, 1)
  assert.deepEqual(restore(db, imported, previous).data, original)
})

test('D03 every interrupted restore rolls back all keys on restart, including absent keys', () => {
  for (const seed of [initial, {}]) {
    const db = disk(seed)
    const start = openStore(db)
    const done = restore(db, start, { ...backup, currentWorkout: { ...draft, id: 99 } })
    assert.ok(db.snapshots.length >= 4)
    for (const [index, snapshot] of db.snapshots.entries()) {
      const restart = disk(snapshot)
      const committed = index === db.snapshots.length - 1
      const opened = openStore(restart)
      assert.deepEqual(opened.data, committed ? done.data : start.data)
      if (snapshot[pending]) assert.equal(opened.recovered, 'rollback')
      assert.equal(restart.getItem(pending), null)
      if (!committed) for (const key of [P, H, C]) assert.equal(restart.values[key], seed[key])
    }
  }
})

test('D05 failure at any import write leaves the original data intact', () => {
  const success = disk()
  restore(success, openStore(success), backup)
  for (let i = 0; i < success.snapshots.length; i++) {
    const db = disk()
    let failed = false
    for (const method of ['setItem', 'removeItem']) {
      const write = db[method]
      db[method] = (...args) => {
        if (!failed && db.snapshots.length === i) { failed = true; quota() }
        write(...args)
      }
    }
    assert.throws(() => restore(db, openStore(db), backup))
    for (const key of [P, H, C]) assert.equal(db.values[key], initial[key])
    assert.equal(db.getItem(pending), null)
  }
})

test('D03 interrupted rollback stays recoverable until every original key is verified', () => {
  const db = disk()
  const write = db.setItem
  db.setItem = (key, value) => {
    if (key === H || (key === P && value === initial[P])) quota()
    write(key, value)
  }
  assert.throws(() => restore(db, openStore(db), backup))
  assert.ok(db.getItem(pending))
  const blocked = openStore(db)
  assert.ok(blocked.problem)
  assert.throws(() => restore(db, blocked, backup))
  const restart = disk(db.values)
  assert.deepEqual(openStore(restart).data, original)
  assert.equal(restart.getItem(pending), null)
})

test('explicit rescue from corrupt data archives the original strings and keeps a good snapshot', () => {
  const db = disk()
  restore(db, openStore(db), backup)
  db.setItem(H, '[{')
  const broken = openStore(db)
  assert.ok(broken.problem)
  const restored = restore(db, broken, previousBackup(db))
  assert.deepEqual(restored.data, original)
  assert.equal(JSON.parse(rawDump(db)['iron-damaged'])[H], '[{')
  assert.deepEqual(previousBackup(db).history, history)
})

test('D05 confirmation reports quota errors and permits retry only after a verified rollback', () => {
  const db = disk()
  const session = openStore(db)
  const write = db.setItem
  db.setItem = (key, value) => key === H ? quota() : write(key, value)
  const result = attempt(db, session, () => restore(db, session, backup))
  assert.equal(result.error.name, 'QuotaExceededError')
  assert.deepEqual(result.session.data, original)
  db.setItem = write
  const success = attempt(db, result.session, () => restore(db, result.session, backup))
  assert.ifError(success.error)
  assert.deepEqual(success.session.data.history, backup.history)
})

test('D02 ambiguous result blocks further writes until recovery', () => {
  const db = disk()
  const session = openStore(db)
  db.removeItem = quota
  const result = attempt(db, session, () => finish(db, session))
  assert.ok(result.error)
  assert.ok(result.session.problem)
  assert.ok(!result.session.raw)
  assert.throws(() => restore(db, result.session, backup))
})

test('a failed second import does not consume the previous recovery copy', () => {
  const db = disk()
  const session = restore(db, openStore(db), backup)
  const older = previousBackup(db)
  const write = db.setItem
  db.setItem = (key, value) => key === H ? quota() : write(key, value)
  assert.throws(() => restore(db, session, older))
  assert.deepEqual(previousBackup(db).history, original.history)
  assert.deepEqual(openStore(db).data, session.data)
})

test('an oversized import cannot fill remaining space with a redundant copy', () => {
  const db = disk()
  const session = openStore(db)
  const write = db.setItem
  db.setItem = (key, value) => {
    const total = Object.values({ ...db.values, [key]: value }).join('').length
    if (total > 1200) quota()
    write(key, value)
  }
  const large = { ...backup, programs: [{ ...programs[0], exercises: ['x'.repeat(800)] }] }
  assert.throws(() => restore(db, session, large), { name: 'QuotaExceededError' })
  assert.deepEqual(db.values, initial)
})

test('an interrupted import never rolls back from an unrelated snapshot', () => {
  const db = disk()
  restore(db, openStore(db), backup)
  const interrupted = db.snapshots.find(s => s[pending] && s[P] !== initial[P])
  const restart = disk({ ...interrupted, 'iron-before-import': JSON.stringify({ ...initial, [H]: '[]' }) })
  assert.ok(openStore(restart).problem)
  assert.deepEqual(restart.snapshots, [])
})

test('D18 matching snapshot ID cannot authorize rollback of corrupt data', () => {
  const db = disk()
  restore(db, openStore(db), backup)
  const interrupted = db.snapshots.find(s => s[pending] && s[P] !== initial[P])
  const key = 'iron-before-import'
  const before = JSON.parse(interrupted[key])
  for (const bad of [{ [H]: '[{' }, { [P]: undefined }, { [H]: JSON.stringify([draft]) }]) {
    const restart = disk({ ...interrupted, [key]: JSON.stringify({ ...before, ...bad }) })
    const blocked = openStore(restart)
    assert.ok(blocked.problem)
    assert.throws(() => previousBackup(restart))
    assert.throws(() => restore(restart, blocked, backup))
    assert.deepEqual(restart.snapshots, [])
  }
})

test('recovery cannot delete a different draft after an interrupted finish', () => {
  const db = disk()
  finish(db, openStore(db))
  const snapshot = db.snapshots.find(s => s[C] && s[H] !== initial[H])
  const restart = disk({ ...snapshot, [C]: JSON.stringify({ ...draft, exercises: [] }) })
  assert.ok(openStore(restart).problem)
  assert.deepEqual(restart.snapshots, [])
})

test('invalid edits and collisions with history never persist', () => {
  const db = disk()
  const session = openStore(db)
  for (const bad of [{ ...draft, id: 1 }, { ...draft, exercises: [null] }]) {
    assert.throws(() => saveField(db, session, 'currentWorkout', bad))
  }
  assert.deepEqual(db.snapshots, [])
})

test('a read error after writing history leaves the draft until verification on restart', () => {
  const db = disk()
  const session = openStore(db)
  const read = db.getItem
  db.getItem = key => {
    if (key === H && db.values[H] !== initial[H]) throw Error('readback denied')
    return read(key)
  }
  const result = attempt(db, session, () => finish(db, session))
  assert.ok(result.session.problem)
  assert.equal(db.values[C], initial[C])
  const restart = disk(db.values)
  assert.deepEqual(openStore(restart).data.history, [draft, ...history])
  assert.equal(restart.getItem(C), null)
})

test('interruption of explicit rescue leaves malformed original bytes recoverable', () => {
  const bad = { ...initial, [H]: '[{' }
  const db = disk(bad)
  restore(db, openStore(db), backup)
  for (const state of db.snapshots.slice(0, -1)) {
    const restart = disk(state)
    assert.ok(openStore(restart).problem)
    for (const key of [P, H, C]) assert.equal(restart.values[key], bad[key])
  }
})
