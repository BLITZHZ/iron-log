import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'

export async function exportFile(value, prefix = 'backup') {
  const name = 'iron-log-' + prefix + '-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
  const contents = JSON.stringify(value, null, 2)

  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    const result = await Filesystem.writeFile({
      path: 'IRON LOG/' + name,
      data: contents,
      directory: Directory.Documents,
      encoding: 'utf8',
      recursive: true,
    })
    return 'Файл сохранён в «Документы/IRON LOG».\n' + result.uri
  }

  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
  const link = document.createElement('a')
  try {
    link.href = url
    link.download = name
    document.body.appendChild(link)
    link.click()
    return 'Проверьте, что файл появился в загрузках.'
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export function errorMessage(error) {
  if (error?.name === 'QuotaExceededError') return 'Недостаточно места. Сохраните копию журнала и освободите место, не очищая данные IRON LOG.'
  if (error?.name === 'SecurityError') return 'Доступ к хранилищу запрещён. Проверьте настройки браузера.'
  return error?.message || 'Не удалось выполнить операцию.'
}

export function restoreMessage(backup) {
  const count = backup.history.length
  const draft = backup.currentWorkout ? 'есть' : 'нет'
  return 'Программ в копии — ' + backup.programs.length + ', тренировок — ' + count +
    ', незавершённая тренировка — ' + draft + '. Данные из файла заменят текущий журнал.'
}
