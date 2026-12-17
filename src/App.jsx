import { useEffect, useRef, useState } from 'react'
import './App.css'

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

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function migratePrograms(saved) {
  if (Array.isArray(saved)) {
    return saved
      .filter((item) => item && typeof item === 'object' && Array.isArray(item.exercises))
      .map((item) => ({
        id: item.id || createId(),
        name: item.name || 'Моя программа',
        exercises: item.exercises.map((name) => String(name)),
      }))
  }

  if (saved && typeof saved === 'object') {
    return ['A', 'B']
      .filter((type) => Array.isArray(saved[type]))
      .map((type) => ({
        id: type,
        name: `Программа ${type}`,
        exercises: saved[type].map((name) => String(name)),
      }))
  }

  return ['A', 'B'].map((type) => ({
    id: type,
    name: `Программа ${type}`,
    exercises: [...initialProgram[type]],
  }))
}

function createWorkout(program) {
  return {
    id: Date.now(),
    type: program.name,
    programId: program.id,
    date: new Date().toISOString(),
    exercises: program.exercises.map((name) => ({
      id: createId(),
      name,
      weight: '',
      reps: ['', '', ''],
    })),
  }
}

function App() {
  const [programs, setPrograms] = useState(() => {
    try {
      return migratePrograms(JSON.parse(localStorage.getItem('iron-program')))
    } catch {
      return migratePrograms(null)
    }
  })

  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('iron-history')) || []
    } catch {
      return []
    }
  })

  const [workout, setWorkout] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('iron-current')) || null
    } catch {
      return null
    }
  })

  const [tab, setTab] = useState('workout')
  const [selectedProgramId, setSelectedProgramId] = useState(null)
  const importFileRef = useRef(null)

  useEffect(() => {
    localStorage.setItem('iron-program', JSON.stringify(programs))
  }, [programs])

  useEffect(() => {
    localStorage.setItem('iron-history', JSON.stringify(history))
  }, [history])

  useEffect(() => {
    if (workout) localStorage.setItem('iron-current', JSON.stringify(workout))
    else localStorage.removeItem('iron-current')
  }, [workout])


  function exportBackup() {
    const backup = {
      app: 'IRON LOG',
      version: 1,
      exportedAt: new Date().toISOString(),
      programs,
      history,
      currentWorkout: workout,
    }

    const file = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = `iron-log-backup-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    alert('Резервная копия создана. Проверь папку «Загрузки».')
  }

  function importBackup(event) {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = () => {
      try {
        const backup = JSON.parse(String(reader.result))
        const valid =
          backup?.app === 'IRON LOG' &&
          Array.isArray(backup.programs) &&
          Array.isArray(backup.history) &&
          (backup.currentWorkout === null ||
            (backup.currentWorkout && typeof backup.currentWorkout === 'object' &&
              Array.isArray(backup.currentWorkout.exercises)))

        if (!valid) {
          alert('Этот файл не похож на резервную копию IRON LOG. Данные не изменены.')
          return
        }

        if (!confirm('Импорт заменит текущие программы, историю и незавершённую тренировку данными из файла. Продолжить?')) return

        const restoredPrograms = migratePrograms(backup.programs)
        const restoredHistory = backup.history
        const restoredWorkout = backup.currentWorkout ?? null

        localStorage.setItem('iron-program', JSON.stringify(restoredPrograms))
        localStorage.setItem('iron-history', JSON.stringify(restoredHistory))
        if (restoredWorkout) {
          localStorage.setItem('iron-current', JSON.stringify(restoredWorkout))
        } else {
          localStorage.removeItem('iron-current')
        }

        setPrograms(restoredPrograms)
        setHistory(restoredHistory)
        setWorkout(restoredWorkout)
        setSelectedProgramId(null)
        setTab('workout')
        alert('Данные успешно восстановлены.')
      } catch {
        alert('Не удалось прочитать файл. Данные не изменены.')
      } finally {
        event.target.value = ''
      }
    }
    reader.readAsText(file)
  }

  const selectedProgram = programs.find((item) => item.id === selectedProgramId) || null

  function startWorkout(program) {
    if (!program) return
    if (workout && !confirm('Уже есть незавершённая тренировка. Заменить её новой?')) return
    setWorkout(createWorkout(program))
    setTab('workout')
  }

  function updateExercise(id, field, value) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => ex.id === id ? { ...ex, [field]: value } : ex),
    }))
  }

  function renameWorkoutExercise(id) {
    const exercise = workout.exercises.find((ex) => ex.id === id)
    if (!exercise) return
    const name = prompt('Новое название упражнения:', exercise.name)
    if (!name?.trim()) return
    updateExercise(id, 'name', name.trim())
  }

  function moveWorkoutExercise(id, direction) {
    setWorkout((prev) => {
      const currentIndex = prev.exercises.findIndex((ex) => ex.id === id)
      const nextIndex = currentIndex + direction
      if (currentIndex < 0 || nextIndex < 0 || nextIndex >= prev.exercises.length) return prev
      const exercises = [...prev.exercises]
      ;[exercises[currentIndex], exercises[nextIndex]] = [exercises[nextIndex], exercises[currentIndex]]
      return { ...prev, exercises }
    })
  }

  function updateReps(id, index, value) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => ex.id === id
        ? { ...ex, reps: ex.reps.map((rep, i) => i === index ? value : rep) }
        : ex),
    }))
  }

  function addSet(id) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => ex.id === id ? { ...ex, reps: [...ex.reps, ''] } : ex),
    }))
  }

  function removeSet(id) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) => ex.id === id && ex.reps.length > 1
        ? { ...ex, reps: ex.reps.slice(0, -1) }
        : ex),
    }))
  }

  function addWorkoutExercise() {
    const name = prompt('Название упражнения:')
    if (!name?.trim()) return
    setWorkout((prev) => ({
      ...prev,
      exercises: [...prev.exercises, { id: createId(), name: name.trim(), weight: '', reps: ['', '', ''] }],
    }))
  }

  function finishWorkout() {
    if (!confirm('Завершить тренировку и сохранить результат?')) return
    setHistory((prev) => [workout, ...prev])
    setWorkout(null)
    setTab('history')
  }

  function cancelWorkout() {
    if (!confirm('Отменить текущую тренировку?')) return
    setWorkout(null)
  }

  function deleteWorkout(item) {
    const date = new Date(item.date).toLocaleString('ru-RU')
    if (!confirm(`Удалить тренировку ${item.type} от ${date}? Это действие нельзя отменить.`)) return
    setHistory((prev) => prev.filter((saved) => saved !== item))
  }

  function createProgram() {
    const name = prompt('Название новой программы:')
    if (!name?.trim()) return
    const newProgram = { id: createId(), name: name.trim(), exercises: [] }
    setPrograms((prev) => [...prev, newProgram])
    setSelectedProgramId(newProgram.id)
  }

  function renameProgram(program) {
    const name = prompt('Новое название программы:', program.name)
    if (!name?.trim()) return
    setPrograms((prev) => prev.map((item) => item.id === program.id ? { ...item, name: name.trim() } : item))
  }

  function deleteProgram(program) {
    if (programs.length <= 1) {
      alert('Нельзя удалить последнюю программу. Сначала создай другую.')
      return
    }
    if (!confirm(`Удалить программу «${program.name}»? История тренировок останется без изменений.`)) return
    setPrograms((prev) => prev.filter((item) => item.id !== program.id))
    if (selectedProgramId === program.id) setSelectedProgramId(null)
  }

  function addProgramExercise(programId) {
    const name = prompt('Название упражнения:')
    if (!name?.trim()) return
    setPrograms((prev) => prev.map((item) => item.id === programId
      ? { ...item, exercises: [...item.exercises, name.trim()] }
      : item))
  }

  function renameProgramExercise(programId, index) {
    const program = programs.find((item) => item.id === programId)
    if (!program) return
    const name = prompt('Новое название упражнения:', program.exercises[index])
    if (!name?.trim()) return
    setPrograms((prev) => prev.map((item) => item.id === programId
      ? { ...item, exercises: item.exercises.map((exercise, i) => i === index ? name.trim() : exercise) }
      : item))
  }

  function removeProgramExercise(programId, index) {
    if (!confirm('Удалить упражнение из программы?')) return
    setPrograms((prev) => prev.map((item) => item.id === programId
      ? { ...item, exercises: item.exercises.filter((_, i) => i !== index) }
      : item))
  }

  function moveProgramExercise(programId, index, direction) {
    setPrograms((prev) => prev.map((item) => {
      if (item.id !== programId) return item
      const nextIndex = index + direction
      if (nextIndex < 0 || nextIndex >= item.exercises.length) return item
      const exercises = [...item.exercises]
      ;[exercises[index], exercises[nextIndex]] = [exercises[nextIndex], exercises[index]]
      return { ...item, exercises }
    }))
  }

  function previousResult(name) {
    for (const item of history) {
      const found = item.exercises.find((ex) =>
        ex.name === name &&
        Array.isArray(ex.reps) &&
        ex.reps.some((rep) => rep !== '' && rep !== null && rep !== undefined)
      )
      if (found) return found
    }
    return null
  }

  function compareSet(previousRep, currentRep) {
    if (currentRep === '') return 'ещё не заполнен'
    if (previousRep === undefined || previousRep === '') return 'нет прошлого результата'
    const difference = Number(currentRep) - Number(previousRep)
    if (difference > 0) return `+${difference}`
    if (difference < 0) return `${difference}`
    return 'без изменений'
  }

  function compareResults(current, previous) {
    const currentReps = current.reps.reduce((sum, rep) => sum + (rep === '' ? 0 : Number(rep)), 0)
    const previousReps = previous.reps.reduce((sum, rep) => sum + (rep === '' ? 0 : Number(rep)), 0)
    if (!current.reps.some((rep) => rep !== '')) return 'Заполни повторения, чтобы увидеть сравнение.'
    const difference = currentReps - previousReps
    let result = 'Повторения: без изменений'
    if (difference > 0) result = `▲ +${difference} повторений`
    if (difference < 0) result = `▼ ${difference} повторений`
    if (current.weight !== '' && previous.weight !== '') {
      const weightDifference = Number(current.weight) - Number(previous.weight)
      if (weightDifference > 0) result += ` · вес +${weightDifference} кг`
      if (weightDifference < 0) result += ` · вес ${weightDifference} кг`
    }
    return result
  }

  const totalSets = workout ? workout.exercises.reduce((sum, ex) => sum + ex.reps.length, 0) : 0

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <span className="brand-icon">I</span>
          <div><h1>IRON LOG</h1><p>ТВОЙ ТРЕНИРОВОЧНЫЙ ЖУРНАЛ</p></div>
        </div>
        <span className="offline">● Локально</span>
      </header>

      <main>
        {tab === 'workout' && <>
          <section className="welcome">
            <p className="eyebrow">ТРЕНИРОВОЧНЫЙ ДНЕВНИК</p>
            <h2>{workout ? 'Твоя тренировка' : 'Готов к работе?'}</h2>
            <p className="muted">{workout ? 'Записывай результаты по мере выполнения.' : 'Выбери программу и начинай тренировку.'}</p>
          </section>

          {!workout ? <div className="program-cards">
            {programs.map((program, index) => <button className="workout-choice" key={program.id} onClick={() => startWorkout(program)}>
              <span className="choice-letter">{index + 1}</span>
              <strong>{program.name}</strong>
              <span>{program.exercises.length} упражнений</span>
              <span className="choice-arrow">Начать →</span>
            </button>)}
            {programs.length === 0 && <p className="muted">Сначала создай программу в разделе «Программа».</p>}
          </div> : <>
            <div className="session-info">
              <div><span className="eyebrow">ТЕКУЩАЯ ТРЕНИРОВКА</span><h2>{workout.type}</h2></div>
              <span className="active-badge">● В процессе</span>
            </div>
            <div className="stats">
              <div className="stat-card"><strong>{workout.exercises.length}</strong><span>Упражнений</span></div>
              <div className="stat-card"><strong>{totalSets}</strong><span>Подходов</span></div>
            </div>
            <div className="exercise-list">
              {workout.exercises.map((ex, index) => <article className="exercise-card" key={ex.id}>
                <div className="exercise-heading"><span className="exercise-number">{String(index + 1).padStart(2, '0')}</span><h3>{ex.name}</h3></div>
                <div className="set-actions exercise-tools">
                  <button onClick={() => renameWorkoutExercise(ex.id)}>Изменить название</button>
                  <button onClick={() => moveWorkoutExercise(ex.id, -1)} disabled={index === 0}>↑ Выше</button>
                  <button onClick={() => moveWorkoutExercise(ex.id, 1)} disabled={index === workout.exercises.length - 1}>↓ Ниже</button>
                </div>
                <label className="weight-label">Рабочий вес<div className="weight-input"><input type="number" inputMode="decimal" placeholder="0" value={ex.weight} onChange={(e) => updateExercise(ex.id, 'weight', e.target.value)} /><span>кг</span></div></label>
                <div className="sets-title"><span>ПОДХОДЫ</span><span>ПОВТОРЕНИЯ</span></div>
                <div className="sets-list">{ex.reps.map((rep, i) => <div className="set-row" key={i}><span className="set-number">{i + 1}</span><input type="number" inputMode="numeric" placeholder="Повторения" value={rep} onChange={(e) => updateReps(ex.id, i, e.target.value)} /><span className="reps-label">раз</span></div>)}</div>
                <div className="set-actions"><button onClick={() => addSet(ex.id)}>+ Подход</button><button className="remove-button" onClick={() => removeSet(ex.id)}>− Убрать</button></div>
                {previousResult(ex.name) && <div className="previous">
                  <span>ПРЕДЫДУЩИЙ РЕЗУЛЬТАТ</span><strong>{previousResult(ex.name).weight || '—'} кг · {previousResult(ex.name).reps.join(' / ')}</strong>
                  <span>Текущий результат</span><strong>{ex.weight || '—'} кг · {ex.reps.join(' / ')}</strong>
                  <span>{compareResults(ex, previousResult(ex.name))}</span><span>СРАВНЕНИЕ ПО ПОДХОДАМ</span>
                  {Array.from({ length: Math.max(ex.reps.length, previousResult(ex.name).reps.length) }, (_, i) => {
                    const oldRep = previousResult(ex.name).reps[i]
                    const newRep = ex.reps[i] ?? ''
                    return <span key={i}>Подход {i + 1}: {oldRep || '—'} → {newRep || '—'} ({compareSet(oldRep, newRep)})</span>
                  })}
                </div>}
              </article>)}
            </div>
            <button className="secondary-button" onClick={addWorkoutExercise}>+ Добавить упражнение</button>
            <button className="finish-button" onClick={finishWorkout}>Завершить тренировку</button>
            <button className="cancel-button" onClick={cancelWorkout}>Отменить тренировку</button>
          </>}
        </>}

        {tab === 'program' && <>
          <section className="welcome">
            <p className="eyebrow">НАСТРОЙКА ПРОГРАММ</p>
            <h2>{selectedProgram ? selectedProgram.name : 'Мои программы'}</h2>
            <p className="muted">{selectedProgram ? 'Управляй упражнениями в этой программе.' : 'Создавай отдельные программы и настраивай каждую.'}</p>
          </section>

          {!selectedProgram ? <>
            <div className="program-list">
              {programs.map((program, index) => <article className="program-item" key={program.id}>
                <button className="program-open" onClick={() => setSelectedProgramId(program.id)}>
                  <span className="program-index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="program-open-text"><strong>{program.name}</strong><small>{program.exercises.length} упражнений</small></span>
                  <span className="program-chevron">›</span>
                </button>
                <div className="program-item-actions">
                  <button onClick={() => renameProgram(program)}>Переименовать</button>
                  <button className="remove-button" onClick={() => deleteProgram(program)}>Удалить</button>
                </div>
              </article>)}
            </div>
            <button className="secondary-button" onClick={createProgram}>+ Создать программу</button>
          </> : <>
            <button className="back-button" onClick={() => setSelectedProgramId(null)}>← Все программы</button>
            <div className="program-detail-actions">
              <button onClick={() => renameProgram(selectedProgram)}>Переименовать программу</button>
              <button className="remove-button" onClick={() => deleteProgram(selectedProgram)}>Удалить программу</button>
            </div>
            <div className="exercise-card program-exercise-card">
              {selectedProgram.exercises.length === 0 ? <div className="empty-program"><p>В этой программе пока нет упражнений.</p><span>Добавь упражнения, чтобы начать тренировку.</span></div> : selectedProgram.exercises.map((name, index) => <div className="program-row" key={`${selectedProgram.id}-${index}`}>
                <span className="exercise-number">{String(index + 1).padStart(2, '0')}</span>
                <span className="program-exercise-name">{name}</span>
                <div className="program-exercise-actions">
                  <button title="Переместить выше" aria-label="Переместить выше" disabled={index === 0} onClick={() => moveProgramExercise(selectedProgram.id, index, -1)}>↑</button>
                  <button title="Переместить ниже" aria-label="Переместить ниже" disabled={index === selectedProgram.exercises.length - 1} onClick={() => moveProgramExercise(selectedProgram.id, index, 1)}>↓</button>
                  <button title="Переименовать" aria-label="Переименовать" onClick={() => renameProgramExercise(selectedProgram.id, index)}>✎</button>
                  <button className="delete-icon" title="Удалить" aria-label="Удалить" onClick={() => removeProgramExercise(selectedProgram.id, index)}>×</button>
                </div>
              </div>)}
              <button className="secondary-button" onClick={() => addProgramExercise(selectedProgram.id)}>+ Добавить упражнение</button>
            </div>
            <button className="finish-button" onClick={() => startWorkout(selectedProgram)}>Начать тренировку</button>
            <p className="muted small">Изменения программы применяются к новым тренировкам. Уже сохранённая история не меняется.</p>
          </>}
        </>}

        {tab === 'history' && <>
          <section className="welcome"><p className="eyebrow">ТВОИ РЕЗУЛЬТАТЫ</p><h2>История</h2><p className="muted">Все завершённые тренировки.</p></section>
          {history.length === 0 ? <div className="empty-state"><span>▤</span><h3>Пока нет тренировок</h3><p>Завершённые тренировки появятся здесь.</p></div> : history.map((item) => <article className="exercise-card history-card" key={item.id}>
            <div className="session-info"><div><h3>{item.type === 'A' || item.type === 'B' ? `Тренировка ${item.type}` : item.type}</h3><span className="muted">{new Date(item.date).toLocaleDateString('ru-RU')}</span></div>
              <button className="delete-icon" type="button" title="Удалить тренировку" aria-label={`Удалить тренировку ${item.type}`} onClick={() => deleteWorkout(item)}>×</button>
            </div>
            {item.exercises.map((ex) => <div className="history-row" key={ex.id}><span>{ex.name}</span><strong>{ex.weight || '—'} кг · {ex.reps.join(' / ')}</strong></div>)}
          </article>)}
          <section className="backup-card">
            <h3>Резервная копия</h3>
            <p className="muted">Сохрани программы, историю и текущую тренировку в файл или восстанови их из ранее созданной копии.</p>
            <button className="secondary-button" type="button" onClick={exportBackup}>Экспортировать данные</button>
            <button className="secondary-button" type="button" onClick={() => importFileRef.current?.click()}>Импортировать данные</button>
            <input
              ref={importFileRef}
              className="backup-file-input"
              type="file"
              accept=".json,application/json"
              onChange={importBackup}
            />
          </section>
        </>}
      </main>

      <nav className="bottom-nav">
        <button className={tab === 'workout' ? 'nav-active' : ''} onClick={() => setTab('workout')}><span>▣</span>Тренировка</button>
        <button className={tab === 'program' ? 'nav-active' : ''} onClick={() => { setTab('program'); setSelectedProgramId(null) }}><span>☷</span>Программа</button>
        <button className={tab === 'history' ? 'nav-active' : ''} onClick={() => setTab('history')}><span>◷</span>История</button>
      </nav>
    </div>
  )
}

export default App
