const initialProgram = {
  A: [
    'Вертикальная тяга',
    'Горизонтальная тяга',
    'Жим гантелей лёжа',
    'Разведения гантелей лёжа',
    'Сгибание рук на бицепс',
    'Разгибание руки с гантелью',
    'Махи гантелями в стороны',
  ],
  B: [
    'Вертикальная тяга',
    'Горизонтальная тяга',
    'Жим гантелей на наклонной скамье',
    'Разведения гантелей лёжа',
    'Жим ногами',
    'Сгибание ног',
    'Жим гантелей сидя',
    'Разведения на заднюю дельту',
    'Махи гантелями в стороны',
  ],
}

export const maxBackupBytes = 32 * 1024 * 1024

function check(condition, field) {
  if (!condition) throw new Error('Проверьте поле «' + field + '».')
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isName(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function isDate(value) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return false
  const iso = new Date(value).toISOString()
  return iso === value || iso.replace('.000Z', 'Z') === value
}

function isId(value) {
  return isName(value) || (Number.isSafeInteger(value) && value >= 0)
}

function checkItem(item, ids, field, allowed) {
  check(isObject(item) && isId(item.id) && !ids.has(String(item.id)), field + '.id')
  check(Object.keys(item).every(key => allowed.includes(key)), field)
  ids.add(String(item.id))
}

function isResult(value, integer) {
  if (value === '') return true
  if (typeof value !== 'number' && !(typeof value === 'string' &&
    /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))) return false
  const n = Number(value)
  return n >= 0 && (integer ? Number.isSafeInteger(n) : Number.isFinite(n))
}

export function readPrograms(saved = initialProgram) {
  if (!isObject(saved)) return saved
  const keys = Object.keys(saved)
  check(keys.length > 0 && keys.every(key => key === 'A' || key === 'B'), 'iron-program')
  return ['A', 'B'].filter(id => keys.includes(id)).map(id => ({
    id, name: 'Программа ' + id, exercises: saved[id],
  }))
}

function checkWorkout(workout, ids, path) {
  checkItem(workout, ids, path, ['id', 'type', 'programId', 'date', 'exercises'])
  check(isDate(workout.date), path + '.date')
  check(isName(workout.type), path + '.type')
  const legacy = workout.programId === undefined && ['A', 'B'].includes(workout.type)
  check(legacy || isId(workout.programId), path + '.programId')
  check(Array.isArray(workout.exercises), path + '.exercises')
  const exercises = new Set()
  workout.exercises.forEach((ex, index) => {
    const field = path + '.exercises[' + index + ']'
    checkItem(ex, exercises, field, ['id', 'name', 'weight', 'reps'])
    check(isName(ex.name), field + '.name')
    check(isResult(ex.weight, false), field + '.weight')
    check(Array.isArray(ex.reps) && ex.reps.length > 0 && ex.reps.every(rep => isResult(rep, true)), field + '.reps')
  })
}

export function validateDraft(workout) {
  checkWorkout(workout, new Set(), 'currentWorkout')
}

export function validateData({ programs, history, currentWorkout }) {
  const programIds = new Set()
  check(Array.isArray(programs), 'programs')
  programs.forEach((program, index) => {
    const field = 'programs[' + index + ']'
    checkItem(program, programIds, field, ['id', 'name', 'exercises'])
    check(isName(program.name), field + '.name')
    check(Array.isArray(program.exercises) && program.exercises.every(isName), field + '.exercises')
  })
  check(Array.isArray(history), 'history')
  const workouts = new Set()
  history.forEach((item, index) => checkWorkout(item, workouts, 'history[' + index + ']'))
  if (currentWorkout !== null) checkWorkout(currentWorkout, workouts, 'currentWorkout')
  return { programs, history, currentWorkout }
}

export function makeBackup(data) {
  return { app: 'IRON LOG', version: 1, exportedAt: new Date().toISOString(), ...validateData(data) }
}

export function backupData(backup) {
  check(backup?.app === 'IRON LOG', 'app')
  if (backup.version !== 1) throw new Error('Поддерживаются только копии IRON LOG версии 1.')
  const allowed = ['app', 'version', 'exportedAt', 'programs', 'history', 'currentWorkout']
  check(Object.keys(backup).every(key => allowed.includes(key)), 'резервная копия')
  check(isDate(backup.exportedAt), 'exportedAt')
  return validateData(backup)
}

export function parseBackup(text) {
  let backup
  try {
    backup = JSON.parse(text)
  } catch {
    throw new Error('Файл не содержит корректный JSON.')
  }
  backupData(backup)
  return backup
}

export async function readBackupFile(file) {
  if (file.size > maxBackupBytes) throw new Error('Размер файла превышает 32 МиБ.')
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw new Error('Не удалось прочитать файл в кодировке UTF-8.')
  }
  return parseBackup(text)
}
