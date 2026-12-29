import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeBackup, parseBackup, readBackupFile } from '../src/dataFormat.js'

const date = '2026-04-04T11:00:00.000Z'
const exercise = { id: 'ex', name: 'Жим', weight: '22.5', reps: ['8', '0', ''] }
const currentWorkout = { id: 2, date, programId: 'A', type: 'Программа A', exercises: [exercise] }
const legacy = { id: 1, date, type: 'B', exercises: [exercise] }
const programs = [{ id: 'A', name: 'Программа A', exercises: ['Жим'] }]
const data = { programs, history: [legacy], currentWorkout }
const v1 = { app: 'IRON LOG', version: 1, exportedAt: date, ...data }
const parse = (object) => parseBackup(JSON.stringify(object))

test('v1 round trip retains legacy history without programId, draft, blanks and zeroes', async () => {
  const copy = makeBackup(data)
  assert.deepEqual({ ...copy, exportedAt: date }, v1)
  assert.equal(new Date(copy.exportedAt).toISOString(), copy.exportedAt)
  const file = new Blob([JSON.stringify(copy, null, 2)])
  assert.deepEqual(await readBackupFile(file), copy)
  assert.deepEqual(parse(v1), v1)
})

test('v1 supports empty lists, numeric results, a deleted program and no draft', () => {
  const old = { ...currentWorkout, exercises: [{ ...exercise, weight: 0, reps: [1, 0] }] }
  const copy = { ...v1, programs: [], currentWorkout: null, history: [old] }
  assert.deepEqual(parse(copy), copy)
  assert.deepEqual(parse({ ...copy, history: [] }).history, [])
})

test('broken JSON, invalid UTF-8 and unavailable files fail before confirmation', async () => {
  assert.throws(() => parseBackup('{"app":'))
  const [start, ...rest] = JSON.stringify(v1).split('Жим')
  await assert.rejects(readBackupFile(new Blob([start, new Uint8Array([255]), rest.join('Жим')])))
  await assert.rejects(readBackupFile({ size: 2, arrayBuffer: async () => { throw Error('read') } }))
})

test('D18 checks the 32 MiB limit before reading file contents', async () => {
  const limit = 32 * 1024 * 1024
  let reads = 0
  const file = {
    size: limit,
    arrayBuffer() {
      reads++
      return new Blob([JSON.stringify(v1)]).arrayBuffer()
    },
  }
  assert.deepEqual(await readBackupFile(file), v1)
  file.size++
  await assert.rejects(readBackupFile(file), /32/)
  assert.equal(reads, 1)
})

test('D18 numeric and equivalent string IDs collide on both export and import', () => {
  const program = programs[0]
  for (const change of [
    { programs: [{ ...program, id: 0 }, { ...program, id: '0' }] },
    { history: [legacy, { ...legacy, id: '1' }] },
    { currentWorkout: { ...currentWorkout, id: '1' } },
    { currentWorkout: { ...currentWorkout, exercises: [{ ...exercise, id: 3 }, { ...exercise, id: '3' }] } },
  ]) {
    assert.throws(() => makeBackup({ ...data, ...change }), /\.id/)
    assert.throws(() => parse({ ...v1, ...change }), /\.id/)
  }
})

for (const [label, change] of Object.entries({
  'local A/B map instead of v1 programs': { programs: { A: ['Жим'], B: [] } },
  'string version': { version: '1' },
  'unexpected top-level metadata': { 'iron-transaction': { type: 'finish' } },
  'named workout without programId': { currentWorkout: { ...currentWorkout, programId: undefined } },
  'unsafe numeric workout id': { history: [{ ...legacy, id: Number.MAX_SAFE_INTEGER + 1 }] },
  'wrong app': { app: 'other' },
  'future version': { version: 777 },
  'missing version': { version: undefined },
  'invalid export time': { exportedAt: '2026-02-30T00:00:00.000Z' },
  'missing currentWorkout': { currentWorkout: undefined },
  'missing programs': { programs: undefined },
  'unsupported nested data': { history: [{ ...legacy, extra: { deep: [] } }] },
  'unsupported program fields': { programs: [{ ...programs[0], records: [] }] },
  'null program': { programs: [null] },
  'program missing id': { programs: [{ name: 'A', exercises: [] }] },
  'invalid program name': { programs: [{ ...programs[0], name: {} }] },
  'empty exercise name': { programs: [{ ...programs[0], exercises: [' '] }] },
  'duplicate program': { programs: [...programs, ...programs] },
  'history object': { history: {} },
  'null history item': { history: [null] },
  'duplicate workout': { history: [legacy, legacy] },
  'same workout in history and draft': { history: [currentWorkout] },
  'incomplete draft': { currentWorkout: { exercises: [{ name: 'Жим' }] } },
  'wrong date': { history: [{ ...legacy, date: 'yesterday' }] },
  'missing id': { history: [{ ...legacy, id: undefined }] },
  'bad identifier type': { currentWorkout: { ...currentWorkout, programId: [] } },
  'missing type': { history: [{ ...legacy, type: undefined }] },
  'broken exercise list': { history: [{ ...legacy, exercises: null }] },
  'duplicate exercise': { currentWorkout: { ...currentWorkout, exercises: [exercise, exercise] } },
})) {
  test('rejects ' + label, () => assert.throws(() => parse({ ...v1, ...change })))
}

for (const change of [
  { reps: ['9007199254740992'] },
  { id: '' }, { name: null }, { reps: null }, { reps: [] }, { reps: ['2.5'] },
  { reps: [-1] }, { reps: ['NaN'] }, { reps: [null] }, { weight: '1e9999' },
  { weight: -10 }, { weight: '0x10' }, { weight: {} }, { weight: undefined }, { sets: [{}] },
]) {
  test('rejects invalid exercise ' + JSON.stringify(change), () => {
    const exercises = [{ ...exercise, ...change }]
    assert.throws(() => parse({ ...v1, currentWorkout: { ...currentWorkout, exercises } }))
    assert.throws(() => parse({ ...v1, history: [{ ...legacy, exercises }] }))
  })
}
