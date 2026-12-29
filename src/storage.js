import { backupData, makeBackup, readPrograms, validateData, validateDraft } from './dataFormat.js'

const keys = { programs: 'iron-program', history: 'iron-history', currentWorkout: 'iron-current' }
const primary = Object.values(keys)
const transaction = 'iron-transaction'
const previous = 'iron-before-import'
const damaged = 'iron-damaged'
export const storageKeys = Object.freeze([...primary, transaction, previous, damaged])

function read(storage, names = primary) {
  return Object.fromEntries(names.map(name => [name, storage.getItem(name)]))
}

export function rawDump(storage) {
  return read(storage, storageKeys)
}

function decode(raw) {
  function parse(key, fallback) {
    if (raw[key] === null) return fallback
    try {
      return JSON.parse(raw[key])
    } catch {
      throw new Error('Повреждён JSON в «' + key + '».')
    }
  }
  return validateData({
    programs: readPrograms(parse(keys.programs)),
    history: parse(keys.history, []),
    currentWorkout: parse(keys.currentWorkout, null),
  })
}

function encode(field, value) {
  return field === 'currentWorkout' && value === null ? null : JSON.stringify(value)
}

function write(storage, name, value) {
  if (value === null) storage.removeItem(name)
  else storage.setItem(name, value)
  if (storage.getItem(name) !== value) throw new Error('Запись «' + name + '» не подтверждена.')
}

function readSnapshot(storage, name) {
  const snapshot = JSON.parse(storage.getItem(name))
  if (!snapshot?.id || !primary.every(key => snapshot[key] === null || typeof snapshot[key] === 'string')) {
    throw new Error('Не удалось проверить сохранённый снимок.')
  }
  return snapshot
}

export function previousBackup(storage) {
  return makeBackup(decode(readSnapshot(storage, previous)))
}

// Shrink first so that rolling back a partially written import does not need
// more space than was available when the transaction started.
function rollback(storage, name, id) {
  const before = readSnapshot(storage, name)
  if (before.id !== id) throw new Error('Снимок не соответствует прерванному импорту.')
  if (name === previous) decode(before)
  const now = read(storage)
  const delta = key => (before[key]?.length ?? 0) - (now[key]?.length ?? 0)
  const changed = primary.filter(key => before[key] !== now[key])
  for (const key of changed.sort((a, b) => delta(a) - delta(b))) write(storage, key, before[key])
  write(storage, transaction, null)
}

// The verified history write is the commit point. A crash before it leaves
// the draft in place. Afterwards only an identical draft may be removed.
function recoverFinish(storage, draft) {
  const raw = read(storage)
  const { history } = decode({ ...raw, [keys.currentWorkout]: null })
  validateDraft(draft)
  const current = raw[keys.currentWorkout]
  const same = item => JSON.stringify(item) === JSON.stringify(draft)
  const saved = history.find(item => String(item.id) === String(draft.id))
  if ((current !== null && !same(JSON.parse(current))) || (saved && !same(saved)) || (!saved && current === null)) {
    throw new Error('Не удалось сопоставить тренировку с историей.')
  }
  if (saved && current !== null) write(storage, keys.currentWorkout, null)
  write(storage, transaction, null)
  return saved ? 'finished' : 'draft'
}

function recover(storage) {
  const marker = storage.getItem(transaction)
  if (marker === null) return false
  const operation = JSON.parse(marker)
  if (operation?.type === 'finish' && operation.draft) return recoverFinish(storage, operation.draft)
  if (operation?.type === 'import') rollback(storage, previous, operation.id)
  else if (operation?.type === 'rescue') rollback(storage, damaged, operation.id)
  else throw new Error('Повреждён журнал восстановления.')
  return 'rollback'
}

export function openStore(storage) {
  try {
    const recovered = recover(storage)
    const raw = read(storage)
    const hasPrevious = storage.getItem(previous) !== null
    try {
      return { raw, data: decode(raw), hasPrevious, recovered }
    } catch (problem) {
      // Only a complete read permits explicit rescue. Never default bad JSON.
      return { raw, problem, hasPrevious }
    }
  } catch (problem) {
    return { problem }
  }
}

function ensureCurrent(storage, session) {
  if (!session.raw || storage.getItem(transaction) !== null ||
    primary.some(key => storage.getItem(key) !== session.raw[key])) {
    throw new Error('Данные изменились или ожидают восстановления. Перезагрузите приложение.')
  }
}

// Run in the event handler (including the confirmation callback), never
// in a React state updater. An ambiguous disk state requires a fresh open.
export function attempt(storage, session, action) {
  try {
    return { session: action() }
  } catch (error) {
    try {
      ensureCurrent(storage, session)
      return { session, error }
    } catch {
      return { session: { problem: error }, error }
    }
  }
}

export function saveField(storage, session, field, value) {
  if (!session.data || !Object.hasOwn(keys, field)) throw new Error('Запись заблокирована.')
  ensureCurrent(storage, session)
  const data = { ...session.data, [field]: value }
  // Keystrokes in an existing draft cannot introduce a new history ID.
  if (field === 'currentWorkout' && value && value.id === session.data.currentWorkout?.id) validateDraft(value)
  else validateData(data)
  const encoded = encode(field, value)
  const key = keys[field]
  write(storage, key, encoded)
  return { ...session, data, raw: { ...session.raw, [key]: encoded } }
}

export function finish(storage, session) {
  ensureCurrent(storage, session)
  const draft = session.data?.currentWorkout
  if (!draft) throw new Error('Нет текущей тренировки.')
  const data = { ...session.data, currentWorkout: null, history: [draft, ...session.data.history] }
  const history = JSON.stringify(data.history)
  write(storage, transaction, JSON.stringify({ type: 'finish', draft }))
  try {
    write(storage, keys.history, history)
    write(storage, keys.currentWorkout, null)
    write(storage, transaction, null)
  } catch (error) {
    // When history is unchanged the operation can be abandoned immediately.
    // Otherwise keep the intent for recoverFinish on the next open.
    if (storage.getItem(keys.history) === session.raw[keys.history]) write(storage, transaction, null)
    throw error
  }
  return { ...session, data, raw: { ...session.raw, [keys.history]: history, [keys.currentWorkout]: null } }
}

export function restore(storage, session, backup) {
  const data = backupData(backup)
  const raw = Object.fromEntries(Object.entries(keys).map(([field, key]) => [key, encode(field, data[field])]))
  ensureCurrent(storage, session)
  const snapshot = session.data ? previous : damaged
  const type = session.data ? 'import' : 'rescue'
  const id = globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random()
  const marker = JSON.stringify({ type, id })
  const oldSnapshot = storage.getItem(snapshot)
  const before = JSON.stringify({ id, ...session.raw })
  write(storage, snapshot, before)
  try {
    write(storage, transaction, marker)
    for (const key of primary) write(storage, key, raw[key])
    // Clearing the marker commits the import. Leave the snapshot available.
    write(storage, transaction, null)
  } catch (error) {
    if (storage.getItem(transaction) === marker) rollback(storage, snapshot, id)
    // Keep the new snapshot if rollback itself failed or the commit is
    // uncertain. Otherwise release the duplicate and reinstate the old copy.
    ensureCurrent(storage, session)
    if (storage.getItem(snapshot) === before) write(storage, snapshot, oldSnapshot)
    throw error
  }
  return { data, raw, hasPrevious: Boolean(session.data || session.hasPrevious) }
}
