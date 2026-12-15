
import { useEffect, useState } from 'react'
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
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID()
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function createWorkout(type, program) {
  return {
    id: Date.now(),
    type,
    date: new Date().toISOString(),
    exercises: program[type].map((name) => ({
      id: createId(),
      name,
      weight: '',
      reps: ['', '', ''],
    })),
  }
}

function App() {
  const [program, setProgram] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('iron-program')) || initialProgram
    } catch {
      return initialProgram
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
  const [selectedType, setSelectedType] = useState('A')

  useEffect(() => {
    localStorage.setItem('iron-program', JSON.stringify(program))
  }, [program])

  useEffect(() => {
    localStorage.setItem('iron-history', JSON.stringify(history))
  }, [history])

  useEffect(() => {
    if (workout) {
      localStorage.setItem('iron-current', JSON.stringify(workout))
    } else {
      localStorage.removeItem('iron-current')
    }
  }, [workout])

  function startWorkout(type) {
    setWorkout(createWorkout(type, program))
    setSelectedType(type)
  }

  function updateExercise(id, field, value) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.id === id ? { ...ex, [field]: value } : ex
      ),
    }))
  }

  function renameExercise(id) {
    const exercise = workout.exercises.find((ex) => ex.id === id)
    if (!exercise) return

    const name = prompt('Новое название упражнения:', exercise.name)
    if (!name?.trim()) return

    updateExercise(id, 'name', name.trim())
  }

  function moveExercise(id, direction) {
    setWorkout((prev) => {
      const currentIndex = prev.exercises.findIndex((ex) => ex.id === id)
      const nextIndex = currentIndex + direction

      if (currentIndex === -1 || nextIndex < 0 || nextIndex >= prev.exercises.length) {
        return prev
      }

      const exercises = [...prev.exercises]
      ;[exercises[currentIndex], exercises[nextIndex]] = [
        exercises[nextIndex],
        exercises[currentIndex],
      ]

      return { ...prev, exercises }
    })
  }

  function updateReps(id, index, value) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.id === id
          ? {
              ...ex,
              reps: ex.reps.map((rep, i) => i === index ? value : rep),
            }
          : ex
      ),
    }))
  }

  function addSet(id) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.id === id ? { ...ex, reps: [...ex.reps, ''] } : ex
      ),
    }))
  }

  function removeSet(id) {
    setWorkout((prev) => ({
      ...prev,
      exercises: prev.exercises.map((ex) =>
        ex.id === id && ex.reps.length > 1
          ? { ...ex, reps: ex.reps.slice(0, -1) }
          : ex
      ),
    }))
  }

  function addExercise() {
    const name = prompt('Название упражнения:')
    if (!name?.trim()) return

    setWorkout((prev) => ({
      ...prev,
      exercises: [
        ...prev.exercises,
        {
          id: createId(),
          name: name.trim(),
          weight: '',
          reps: ['', '', ''],
        },
      ],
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

  function editProgram(type) {
    const name = prompt('Название нового упражнения:')
    if (!name?.trim()) return

    setProgram((prev) => ({
      ...prev,
      [type]: [...prev[type], name.trim()],
    }))
  }

  function removeProgramExercise(type, index) {
    if (!confirm('Удалить упражнение из программы?')) return

    setProgram((prev) => ({
      ...prev,
      [type]: prev[type].filter((_, i) => i !== index),
    }))
  }

  // Находим последнее сохранённое выполнение этого упражнения.
  // История хранится от новых тренировок к старым.
  function previousResult(name) {
    for (const item of history) {
      const found = item.exercises.find((ex) => ex.name === name)
      if (found) return found
    }
    return null
  }

  // Показываем изменение повторений отдельно для каждого подхода.
  function compareSet(previousRep, currentRep) {
    if (currentRep === '') return 'ещё не заполнен'
    if (previousRep === undefined || previousRep === '') return 'нет прошлого результата'

    const difference = Number(currentRep) - Number(previousRep)
    if (difference > 0) return `+${difference}`
    if (difference < 0) return `${difference}`
    return 'без изменений'
  }

  // Сравниваем общее количество повторений во всех заполненных подходах.
  function compareResults(current, previous) {
    const currentReps = current.reps.reduce(
      (sum, rep) => sum + (rep === '' ? 0 : Number(rep)),
      0
    )
    const previousReps = previous.reps.reduce(
      (sum, rep) => sum + (rep === '' ? 0 : Number(rep)),
      0
    )
    const hasCurrentReps = current.reps.some((rep) => rep !== '')

    if (!hasCurrentReps) return 'Заполни повторения, чтобы увидеть сравнение.'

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

  const totalSets = workout
    ? workout.exercises.reduce((sum, ex) => sum + ex.reps.length, 0)
    : 0

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <span className="brand-icon">I</span>
          <div>
            <h1>IRON LOG</h1>
            <p>ТВОЙ ТРЕНИРОВОЧНЫЙ ЖУРНАЛ</p>
          </div>
        </div>
        <span className="offline">● Локально</span>
      </header>

      <main>
        {tab === 'workout' && (
          <>
            <section className="welcome">
              <p className="eyebrow">ТРЕНИРОВОЧНЫЙ ДНЕВНИК</p>
              <h2>{workout ? 'Твоя тренировка' : 'Готов к работе?'}</h2>
              <p className="muted">
                {workout
                  ? 'Записывай результаты по мере выполнения.'
                  : 'Выбери программу и начинай тренировку.'}
              </p>
            </section>

            {!workout ? (
              <div className="choice-grid">
                {['A', 'B'].map((type) => (
                  <button
                    className="workout-choice"
                    key={type}
                    onClick={() => startWorkout(type)}
                  >
                    <span className="choice-letter">{type}</span>
                    <strong>Тренировка {type}</strong>
                    <span>{program[type].length} упражнений</span>
                    <span className="choice-arrow">Начать →</span>
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="session-info">
                  <div>
                    <span className="eyebrow">ТЕКУЩАЯ ТРЕНИРОВКА</span>
                    <h2>Тренировка {workout.type}</h2>
                  </div>
                  <span className="active-badge">● В процессе</span>
                </div>

                <div className="stats">
                  <div className="stat-card">
                    <strong>{workout.exercises.length}</strong>
                    <span>Упражнений</span>
                  </div>
                  <div className="stat-card">
                    <strong>{totalSets}</strong>
                    <span>Подходов</span>
                  </div>
                </div>

                <div className="exercise-list">
                  {workout.exercises.map((ex, index) => (
                    <article className="exercise-card" key={ex.id}>
                      <div className="exercise-heading">
                        <span className="exercise-number">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <h3>{ex.name}</h3>
                      </div>

                      <div className="set-actions">
                        <button onClick={() => renameExercise(ex.id)}>
                          Изменить название
                        </button>
                        <button
                          onClick={() => moveExercise(ex.id, -1)}
                          disabled={index === 0}
                          aria-label={`Переместить ${ex.name} выше`}
                        >
                          ↑ Выше
                        </button>
                        <button
                          onClick={() => moveExercise(ex.id, 1)}
                          disabled={index === workout.exercises.length - 1}
                          aria-label={`Переместить ${ex.name} ниже`}
                        >
                          ↓ Ниже
                        </button>
                      </div>

                      <label className="weight-label">
                        Рабочий вес
                        <div className="weight-input">
                          <input
                            type="number"
                            inputMode="decimal"
                            placeholder="0"
                            value={ex.weight}
                            onChange={(e) =>
                              updateExercise(ex.id, 'weight', e.target.value)
                            }
                          />
                          <span>кг</span>
                        </div>
                      </label>

                      <div className="sets-title">
                        <span>ПОДХОДЫ</span>
                        <span>ПОВТОРЕНИЯ</span>
                      </div>

                      <div className="sets-list">
                        {ex.reps.map((rep, i) => (
                          <div className="set-row" key={i}>
                            <span className="set-number">{i + 1}</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              placeholder="Повторения"
                              value={rep}
                              onChange={(e) =>
                                updateReps(ex.id, i, e.target.value)
                              }
                            />
                            <span className="reps-label">раз</span>
                          </div>
                        ))}
                      </div>

                      <div className="set-actions">
                        <button onClick={() => addSet(ex.id)}>
                          + Подход
                        </button>
                        <button
                          className="remove-button"
                          onClick={() => removeSet(ex.id)}
                        >
                          − Убрать
                        </button>
                      </div>

                      {previousResult(ex.name) && (
                        <div className="previous">
                          <span>ПРЕДЫДУЩИЙ РЕЗУЛЬТАТ</span>
                          <strong>
                            {previousResult(ex.name).weight || '—'} кг ·{' '}
                            {previousResult(ex.name).reps.join(' / ')}
                          </strong>
                          <span>Текущий результат</span>
                          <strong>
                            {ex.weight || '—'} кг · {ex.reps.join(' / ')}
                          </strong>
                          <span>{compareResults(ex, previousResult(ex.name))}</span>
                          <span>СРАВНЕНИЕ ПО ПОДХОДАМ</span>
                          {Array.from(
                            { length: Math.max(ex.reps.length, previousResult(ex.name).reps.length) },
                            (_, i) => {
                              const oldRep = previousResult(ex.name).reps[i]
                              const newRep = ex.reps[i] ?? ''
                              return (
                                <span key={i}>
                                  Подход {i + 1}: {oldRep || '—'} → {newRep || '—'}
                                  {' '}({compareSet(oldRep, newRep)})
                                </span>
                              )
                            }
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>

                <button className="secondary-button" onClick={addExercise}>
                  + Добавить упражнение
                </button>

                <button className="finish-button" onClick={finishWorkout}>
                  Завершить тренировку
                </button>
                <button className="cancel-button" onClick={cancelWorkout}>
                  Отменить тренировку
                </button>
              </>
            )}
          </>
        )}

        {tab === 'program' && (
          <>
            <section className="welcome">
              <p className="eyebrow">НАСТРОЙКА ПРОГРАММЫ</p>
              <h2>Мои тренировки</h2>
              <p className="muted">Управляй списком упражнений.</p>
            </section>

            <div className="type-switch">
              {['A', 'B'].map((type) => (
                <button
                  className={selectedType === type ? 'selected' : ''}
                  key={type}
                  onClick={() => setSelectedType(type)}
                >
                  Тренировка {type}
                </button>
              ))}
            </div>

            <div className="exercise-card">
              {program[selectedType].map((name, i) => (
                <div className="program-row" key={`${name}-${i}`}>
                  <span className="exercise-number">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span>{name}</span>
                  <button
                    className="delete-icon"
                    onClick={() => removeProgramExercise(selectedType, i)}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                className="secondary-button"
                onClick={() => editProgram(selectedType)}
              >
                + Добавить упражнение
              </button>
            </div>
            <p className="muted small">
              Изменения программы применяются к новым тренировкам.
            </p>
          </>
        )}

        {tab === 'history' && (
          <>
            <section className="welcome">
              <p className="eyebrow">ТВОИ РЕЗУЛЬТАТЫ</p>
              <h2>История</h2>
              <p className="muted">Все завершённые тренировки.</p>
            </section>

            {history.length === 0 ? (
              <div className="empty-state">
                <span>▤</span>
                <h3>Пока нет тренировок</h3>
                <p>Завершённые тренировки появятся здесь.</p>
              </div>
            ) : (
              history.map((item) => (
                <article className="exercise-card history-card" key={item.id}>
                  <div className="session-info">
                    <div>
                      <h3>Тренировка {item.type}</h3>
                      <span className="muted">
                        {new Date(item.date).toLocaleDateString('ru-RU')}
                      </span>
                    </div>
                    <button
                      className="delete-icon"
                      type="button"
                      title="Удалить тренировку"
                      aria-label={`Удалить тренировку ${item.type} от ${new Date(item.date).toLocaleDateString('ru-RU')}`}
                      onClick={() => deleteWorkout(item)}
                    >
                      ×
                    </button>
                  </div>
                  {item.exercises.map((ex) => (
                    <div className="history-row" key={ex.id}>
                      <span>{ex.name}</span>
                      <strong>
                        {ex.weight || '—'} кг · {ex.reps.join(' / ')}
                      </strong>
                    </div>
                  ))}
                </article>
              ))
            )}
          </>
        )}
      </main>

      <nav className="bottom-nav">
        <button
          className={tab === 'workout' ? 'nav-active' : ''}
          onClick={() => setTab('workout')}
        >
          <span>▣</span>Тренировка
        </button>
        <button
          className={tab === 'program' ? 'nav-active' : ''}
          onClick={() => setTab('program')}
        >
          <span>☷</span>Программа
        </button>
        <button
          className={tab === 'history' ? 'nav-active' : ''}
          onClick={() => setTab('history')}
        >
          <span>◷</span>История
        </button>
      </nav>
    </div>
  )
}

export default App
