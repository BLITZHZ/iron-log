import { Dialog } from './Dialog.jsx'
import { useDialog } from './useDialog.js'
import { Component, useRef } from 'react'
import { readBackupFile } from './dataFormat.js'
import { errorMessage, exportFile, restoreMessage } from './backupFiles.js'
import { attempt, previousBackup, rawDump, restore } from './storage.js'
import { useAndroidBack } from './useAndroidBack.js'

export function Recovery({ storage, session, onSession }) {
  const input = useRef(null)
  const { dialog, open, close, runOnce } = useDialog()

  useAndroidBack(() => {
    if (dialog) close()
    return false
  })

  async function download() {
    try {
      open({ type: 'notice', title: 'Экспорт данных', message: await exportFile(rawDump(storage), 'raw') })
    } catch (error) {
      open({ type: 'error', title: 'Ошибка', message: errorMessage(error) })
    }
  }

  async function preview(file) {
    try {
      const backup = file ? await readBackupFile(file) : previousBackup(storage)
      open({
        type: 'confirm', title: 'Восстановить данные?', danger: true, confirmText: 'Заменить данные',
        message: restoreMessage(backup) + ' Повреждённые записи останутся в отдельном снимке.',
        onConfirm: () => replaceData(backup),
      })
    } catch (error) {
      open({ type: 'error', title: 'Ошибка', message: errorMessage(error) })
    }
  }

  function replaceData(backup) {
    const result = attempt(storage, session, () => restore(storage, session, backup))
    if (result.error) open({ type: 'error', title: 'Ошибка восстановления', message: errorMessage(result.error) })
    onSession(result.session)
  }

  return (
    <>
      <main className="dialog-backdrop" inert={Boolean(dialog)}>
        <section className="iron-dialog" aria-labelledby="recovery-title">
          <h2 id="recovery-title">Восстановление IRON LOG</h2>
          <p role="alert">{errorMessage(session.problem)}</p>
          <p>Запись остановлена. Повторите запуск. Перед заменой данных сохраните исходные записи для разбора. Этот файл нельзя импортировать как обычную копию.</p>
          <button className="secondary-button" onClick={() => window.location.reload()}>Повторить запуск</button>
          {storage && <button className="secondary-button" onClick={() => runOnce(download)}>Сохранить исходные записи</button>}
          {session.raw && <>
            {session.hasPrevious && <button className="secondary-button" onClick={() => runOnce(() => preview())}>Вернуть состояние до импорта</button>}
            <button className="secondary-button" onClick={() => input.current.click()}>Восстановить из копии</button>
            <input ref={input} type="file" className="backup-file-input" accept=".json,application/json"
              onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) runOnce(() => preview(file))
              }} />
          </>}
        </section>
      </main>
      {dialog && <Dialog key={dialog.type} dialog={dialog} close={close} />}
    </>
  )
}

export class RecoveryBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return <Recovery storage={this.props.storage} session={{ problem: new Error('Не удалось открыть журнал.') }} />
    }
    return this.props.children
  }
}
