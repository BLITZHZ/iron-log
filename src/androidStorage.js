import { rawDump, storageKeys } from './storage.js'

const failure = () => new Error('Не удалось подтвердить запись в хранилище Android. Перезапустите приложение и проверьте журнал.')

// The Android bridge is installed on the trusted main page at page load.
// Do not start a second, localStorage-backed journal if it is unavailable.
export function waitForJournal() {
  if (window.ironJournal) return Promise.resolve(window.ironJournal)
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      window.removeEventListener('iron-journal-ready', ready)
      reject(new Error('Хранилище Android недоступно. Повторите запуск.'))
    }, 10000)
    function ready() {
      clearTimeout(timeout)
      resolve(window.ironJournal)
    }
    window.addEventListener('iron-journal-ready', ready, { once: true })
  })
}

export function androidStorage(native, getLegacy) {
  let snapshot = native.load()
  let original
  if (snapshot === 'new') {
    // Capture all six keys, including interrupted operations and damaged JSON.
    // Never edit or remove the WebView copy during migration.
    original = rawDump(getLegacy())
    if (native.migrate(JSON.stringify(original)) !== true) throw failure()
    snapshot = native.load()
  }
  const { revision: initial, values } = JSON.parse(snapshot) ?? {}
  if (!Number.isSafeInteger(initial) || initial < 1 || !values) throw failure()
  for (const key of storageKeys) {
    if (values[key] !== null && typeof values[key] !== 'string') throw failure()
    if (original && original[key] !== values[key]) throw failure()
  }

  // Only successful commits advance the mirror. The revision is checked by
  // SQLite within each write transaction, including recovery and import.
  let revision = initial
  function getItem(key) {
    if (!revision || !storageKeys.includes(key)) throw failure()
    return values[key]
  }
  function change(key, value) {
    getItem(key)
    const expected = revision
    revision = null
    if (native.put(expected, key, JSON.stringify(value)) !== true) throw failure()
    values[key] = value
    revision = expected + 1
  }
  return {
    getItem,
    setItem: (key, value) => change(key, String(value)),
    removeItem: key => change(key, null),
  }
}
