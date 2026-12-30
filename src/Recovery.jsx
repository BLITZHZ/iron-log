import { Component, useRef, useState } from 'react'
import { readBackupFile } from './dataFormat.js'
import { errorMessage, exportFile, restoreMessage } from './backupFiles.js'
import { attempt, previousBackup, rawDump, restore } from './storage.js'
import { useAndroidBack } from './useAndroidBack.js'

export function Recovery({ storage, session, onSession }) {
  const input = useRef(null)
  const [backup, setBackup] = useState(null)
  const [message, setMessage] = useState('')

  useAndroidBack(() => {
    if (backup) setBackup(null)
    return false
  })

  async function download() {
    try {
      setMessage(await exportFile(rawDump(storage), 'raw'))
    } catch (error) {
      setMessage(errorMessage(error))
    }
  }

  async function preview(file) {
    setMessage('')
    try {
      setBackup(file ? await readBackupFile(file) : previousBackup(storage))
    } catch (error) {
      setMessage(errorMessage(error))
    }
  }

  function confirm() {
    const result = attempt(storage, session, () => restore(storage, session, backup))
    setBackup(null)
    if (result.error) setMessage(errorMessage(result.error))
    onSession(result.session)
  }

  return (
    <main className="dialog-backdrop">
      <section className="iron-dialog" aria-labelledby="recovery-title">
        <h2 id="recovery-title">Восстановление IRON LOG</h2>
        <p role="alert">{errorMessage(session.problem)}</p>
        <p>Запись остановлена. Повторите запуск. Перед заменой данных сохраните исходные записи для разбора. Этот файл нельзя импортировать как обычную копию.</p>
        {message && <p role="status">{message}</p>}
        {backup ? <>
          <p>{restoreMessage(backup)} Повреждённые записи останутся в отдельном снимке.</p>
          <div className="dialog-actions">
            <button className="dialog-button dialog-cancel" onClick={() => setBackup(null)}>Отмена</button>
            <button className="dialog-button dialog-danger" onClick={confirm}>Заменить данные</button>
          </div>
        </> : <>
          <button className="secondary-button" onClick={() => window.location.reload()}>Повторить запуск</button>
          {storage && <button className="secondary-button" onClick={download}>Сохранить исходные записи</button>}
          {session.raw && <>
            {session.hasPrevious && <button className="secondary-button" onClick={() => preview()}>Вернуть состояние до импорта</button>}
            <button className="secondary-button" onClick={() => input.current.click()}>Восстановить из копии</button>
            <input ref={input} type="file" className="backup-file-input" accept=".json,application/json"
              onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) preview(file)
              }} />
          </>}
        </>}
      </section>
    </main>
  )
}

export class RecoveryBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    document.documentElement.classList.add('app-ready')
  }

  render() {
    if (this.state.failed) {
      return <Recovery storage={this.props.storage} session={{ problem: new Error('Не удалось открыть журнал.') }} />
    }
    return this.props.children
  }
}
