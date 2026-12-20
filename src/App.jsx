import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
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

function parseRecordedNumber(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  if (typeof value === 'string' && value.trim() === '') return null
  const parsed = Number(String(value).trim().replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function subtractMonths(date, months) {
  const result = new Date(date)
  const day = result.getDate()
  result.setDate(1)
  result.setMonth(result.getMonth() - months)
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()
  result.setDate(Math.min(day, lastDay))
  return result
}

function formatMetric(value) {
  return Number.isInteger(value) ? String(value) : value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
}

function ProgressChart({ title, unit, points }) {
  const validPoints = points.filter((point) => Number.isFinite(point.value))
  const width = 360
  const left = 37
  const right = 349
  const top = 17
  const bottom = 132
  const values = validPoints.map((point) => point.value)
  const min = values.reduce((current, value) => Math.min(current, value), Infinity)
  const max = values.reduce((current, value) => Math.max(current, value), -Infinity)
  const padding = max === min ? Math.max(Math.abs(max) * 0.12, 1) : (max - min) * 0.12
  const low = min - padding
  const high = max + padding
  const chartPoints = validPoints.map((point, index) => {
    const x = validPoints.length === 1
      ? (left + right) / 2
      : left + (index / (validPoints.length - 1)) * (right - left)
    const y = bottom - ((point.value - low) / (high - low)) * (bottom - top)
    return { ...point, x, y }
  })
  const labels = new Set([0, validPoints.length - 1])
  const labelStep = Math.max(1, Math.ceil((validPoints.length - 1) / 4))
  for (let index = labelStep; index < validPoints.length - 1; index += labelStep) labels.add(index)
  const path = chartPoints.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')

  return (
    <article className="analytics-chart-card">
      <div className="analytics-chart-heading">
        <h4>{title}</h4>
        <span>{unit}</span>
      </div>
      {chartPoints.length === 0 ? (
        <p className="analytics-chart-empty">Нет заполненных результатов за этот период.</p>
      ) : (
        <svg className="progress-chart" viewBox={`0 0 ${width} 174`} role="img" aria-label={`${title}: ${chartPoints.length} тренировок`}>
          {[0, 1, 2].map((line) => {
            const y = top + (line / 2) * (bottom - top)
            const value = high - (line / 2) * (high - low)
            return (
              <g key={line}>
                <line x1={left} x2={right} y1={y} y2={y} className="chart-grid-line" />
                <text x="0" y={y + 4} className="chart-axis-label">{formatMetric(value)}</text>
              </g>
            )
          })}
          {chartPoints.length > 1 && <path d={path} className="chart-line" />}
          {chartPoints.map((point, index) => (
            <g key={`${point.date.toISOString()}-${index}`}>
              <circle cx={point.x} cy={point.y} r="3.5" className="chart-point" />
              {labels.has(index) && (
                <text x={point.x} y="158" textAnchor={index === 0 ? 'start' : index === chartPoints.length - 1 ? 'end' : 'middle'} className="chart-date-label">
                  {point.date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })}
                </text>
              )}
            </g>
          ))}
        </svg>
      )}
    </article>
  )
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
  const [selectedExerciseName, setSelectedExerciseName] = useState('')
  const [analyticsPeriod, setAnalyticsPeriod] = useState('3m')
  const [now, setNow] = useState(() => new Date())
  const importFileRef = useRef(null)
  const dialogReturnFocusRef = useRef(null)
  const [dialog, setDialog] = useState(null)

  useEffect(() => {
    const startedAt = Number(window.IRON_SPLASH_STARTED_AT) || window.performance.now()
    const remainingTime = Math.max(0, 1000 - (window.performance.now() - startedAt))
    let frame = 0
    const timer = window.setTimeout(() => {
      frame = window.requestAnimationFrame(() => {
        document.documentElement.classList.add('app-ready')
      })
    }, remainingTime)

    return () => {
      window.clearTimeout(timer)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000)
    return () => window.clearInterval(timer)
  }, [])


  function showNotice(title, message) {
    rememberDialogFocus()
    setDialog({ type: 'notice', title, message, confirmText: 'Понятно' })
  }

  function showConfirm(title, message, onConfirm, options = {}) {
    rememberDialogFocus()
    setDialog({
      type: 'confirm',
      title,
      message,
      onConfirm,
      confirmText: options.confirmText || 'Подтвердить',
      danger: Boolean(options.danger),
    })
  }

  function showInput(title, message, initialValue, onConfirm, options = {}) {
    rememberDialogFocus()
    setDialog({
      type: 'input',
      title,
      message,
      value: String(initialValue ?? ''),
      fieldLabel: options.fieldLabel || 'Название',
      onConfirm,
      confirmText: options.confirmText || 'Сохранить',
    })
  }

  function rememberDialogFocus() {
    if (!document.activeElement?.closest?.('[role="dialog"]')) {
      dialogReturnFocusRef.current = document.activeElement
    }
  }

  function closeDialog() {
    setDialog(null)
    window.requestAnimationFrame(() => {
      if (dialogReturnFocusRef.current?.isConnected) dialogReturnFocusRef.current.focus()
    })
  }

  useEffect(() => {
    if (!dialog) return undefined
    function handleDialogKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeDialog()
      }
    }
    document.addEventListener('keydown', handleDialogKeyDown)
    return () => document.removeEventListener('keydown', handleDialogKeyDown)
  }, [dialog])



  async function exportBackup() {
    const backup = {
      app: 'IRON LOG',
      version: 1,
      exportedAt: new Date().toISOString(),
      programs,
      history,
      currentWorkout: workout,
    }

    const fileName = `iron-log-backup-${new Date().toISOString().slice(0, 10)}.json`
    const contents = JSON.stringify(backup, null, 2)

    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      try {
        const androidFileName = `iron-log-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
        const result = await Filesystem.writeFile({
          path: `IRON LOG/${androidFileName}`,
          data: contents,
          directory: Directory.Documents,
          encoding: 'utf8',
          recursive: true,
        })
        showNotice('Резервная копия готова', `Файл сохранён в «Документы/IRON LOG».\n${result.uri}`)
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error || 'Неизвестная ошибка')
        showNotice('Не удалось сохранить копию', `Android не сохранил файл. ${reason}`)
      }
      return
    }

    const file = new Blob([contents], { type: 'application/json' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    showNotice('Резервная копия готова', 'Файл создан, проверь загрузки.')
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
          showNotice('Не удалось импортировать', 'Этот файл не похож на резервную копию IRON LOG. Данные не изменены.')
          return
        }

        showConfirm(
          'Восстановить данные?',
          'Импорт заменит текущие программы, историю и незавершённую тренировку данными из файла.',
          () => {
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
            showNotice('Данные восстановлены', 'Программы, история и текущая тренировка успешно загружены.')
          },
          { confirmText: 'Импортировать', danger: true }
        )
      } catch {
        showNotice('Ошибка файла', 'Не удалось прочитать файл. Данные не изменены.')
      } finally {
        event.target.value = ''
      }
    }
    reader.readAsText(file)
  }

  const selectedProgram = programs.find((item) => item.id === selectedProgramId) || null

  function startWorkout(program) {
    if (!program) return
    const begin = () => {
      setWorkout(createWorkout(program))
      setTab('workout')
    }
    if (workout) {
      showConfirm('Заменить тренировку?', 'Уже есть незавершённая тренировка. Она будет заменена новой.', begin, { confirmText: 'Заменить', danger: true })
      return
    }
    begin()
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
    showInput('Переименовать упражнение', 'Измени название упражнения.', exercise.name, (name) => {
      updateExercise(id, 'name', name)
    })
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
    showInput('Добавить упражнение', 'Введи название нового упражнения.', '', (name) => {
      setWorkout((prev) => ({
        ...prev,
        exercises: [...prev.exercises, { id: createId(), name, weight: '', reps: ['', '', ''] }],
      }))
    }, { confirmText: 'Добавить' })
  }

  function finishWorkout() {
    showConfirm('Завершить тренировку?', 'Сохранить результат в историю тренировок?', () => {
      setHistory((prev) => [workout, ...prev])
      setWorkout(null)
      setTab('history')
    }, { confirmText: 'Завершить' })
  }

  function cancelWorkout() {
    showConfirm('Отменить тренировку?', 'Текущая тренировка и незаписанные результаты будут удалены.', () => {
      setWorkout(null)
    }, { confirmText: 'Отменить тренировку', danger: true })
  }

  function deleteWorkout(item) {
    const date = new Date(item.date).toLocaleString('ru-RU')
    showConfirm('Удалить тренировку?', `Тренировка «${item.type}» от ${date} будет удалена. Это действие нельзя отменить.`, () => {
      setHistory((prev) => prev.filter((saved) => saved !== item))
    }, { confirmText: 'Удалить', danger: true })
  }

  function createProgram() {
    showInput('Новая программа', 'Введи название программы.', '', (name) => {
      const newProgram = { id: createId(), name, exercises: [] }
      setPrograms((prev) => [...prev, newProgram])
      setSelectedProgramId(newProgram.id)
    }, { confirmText: 'Создать' })
  }

  function renameProgram(program) {
    showInput('Переименовать программу', 'Измени название программы.', program.name, (name) => {
      setPrograms((prev) => prev.map((item) => item.id === program.id ? { ...item, name } : item))
    })
  }

  function deleteProgram(program) {
    if (programs.length <= 1) {
      showNotice('Нельзя удалить программу', 'Сначала создай другую программу. Последнюю программу удалить нельзя.')
      return
    }
    showConfirm('Удалить программу?', `Программа «${program.name}» будет удалена. История тренировок останется без изменений.`, () => {
      setPrograms((prev) => prev.filter((item) => item.id !== program.id))
      if (selectedProgramId === program.id) setSelectedProgramId(null)
    }, { confirmText: 'Удалить', danger: true })
  }

  function addProgramExercise(programId) {
    showInput('Добавить упражнение', 'Введи название нового упражнения.', '', (name) => {
      setPrograms((prev) => prev.map((item) => item.id === programId
        ? { ...item, exercises: [...item.exercises, name] }
        : item))
    }, { confirmText: 'Добавить' })
  }

  function renameProgramExercise(programId, index) {
    const program = programs.find((item) => item.id === programId)
    if (!program) return
    showInput('Переименовать упражнение', 'Измени название упражнения.', program.exercises[index], (name) => {
      setPrograms((prev) => prev.map((item) => item.id === programId
        ? { ...item, exercises: item.exercises.map((exercise, i) => i === index ? name : exercise) }
        : item))
    })
  }

  function removeProgramExercise(programId, index) {
    showConfirm('Удалить упражнение?', 'Упражнение будет удалено из этой программы. Уже сохранённая история не изменится.', () => {
      setPrograms((prev) => prev.map((item) => item.id === programId
        ? { ...item, exercises: item.exercises.filter((_, i) => i !== index) }
        : item))
    }, { confirmText: 'Удалить', danger: true })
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
  const historyEntries = Array.isArray(history)
    ? history.filter((item) => item && typeof item === 'object')
    : []
  const datedHistory = historyEntries
    .map((item) => ({ item, date: new Date(item.date) }))
    .filter(({ item, date }) => Array.isArray(item.exercises) && Number.isFinite(date.getTime()))
  const today = startOfLocalDay(now)
  const weekday = today.getDay() || 7
  const weekStart = new Date(today)
  weekStart.setDate(today.getDate() - weekday + 1)
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
  const workoutsThisWeek = datedHistory.filter(({ date }) => date >= weekStart && date <= now).length
  const workoutsThisMonth = datedHistory.filter(({ date }) => date >= monthStart && date <= now).length
  const sortedWorkoutDates = datedHistory
    .map(({ date }) => date.getTime())
    .filter((timestamp) => timestamp <= now.getTime())
    .sort((a, b) => a - b)
  const observedDays = sortedWorkoutDates.length > 0
    ? Math.max(1, Math.ceil((sortedWorkoutDates[sortedWorkoutDates.length - 1] - sortedWorkoutDates[0]) / 86400000) + 1)
    : 0
  const averagePerWeek = observedDays > 0 ? datedHistory.length / (Math.max(7, observedDays) / 7) : 0
  const lastWorkoutDate = sortedWorkoutDates.length > 0
    ? new Date(sortedWorkoutDates[sortedWorkoutDates.length - 1])
    : null

  const exerciseLastSeen = new Map()
  datedHistory.forEach(({ item, date }) => {
    item.exercises.forEach((exercise) => {
      if (!exercise || typeof exercise.name !== 'string' || !exercise.name.trim()) return
      const current = exerciseLastSeen.get(exercise.name)
      if (!current || date > current) exerciseLastSeen.set(exercise.name, date)
    })
  })
  const exerciseNames = [...exerciseLastSeen.keys()].sort((a, b) => exerciseLastSeen.get(b) - exerciseLastSeen.get(a))
  const activeExerciseName = exerciseNames.includes(selectedExerciseName) ? selectedExerciseName : exerciseNames[0] || ''
  const periodStart = analyticsPeriod === 'all'
    ? null
    : subtractMonths(now, analyticsPeriod === '1m' ? 1 : analyticsPeriod === '6m' ? 6 : 3)
  const exerciseSessions = activeExerciseName
    ? datedHistory
      .filter(({ date }) => (!periodStart || date >= periodStart) && date <= now)
      .map(({ item, date }) => {
        const matching = item.exercises.filter((exercise) => exercise?.name === activeExerciseName)
        if (matching.length === 0) return null
        const weights = matching.map((exercise) => parseRecordedNumber(exercise.weight)).filter((value) => value !== null)
        const reps = matching.flatMap((exercise) => Array.isArray(exercise.reps) ? exercise.reps : [])
          .map(parseRecordedNumber)
          .filter((value) => value !== null)
        return {
          date,
          weight: weights.length > 0 ? weights.reduce((best, value) => Math.max(best, value), -Infinity) : null,
          reps: reps.length > 0 ? reps.reduce((sum, value) => sum + value, 0) : null,
        }
      })
      .filter(Boolean)
      .sort((a, b) => a.date - b.date)
    : []
  const weightPoints = exerciseSessions
    .filter((session) => session.weight !== null)
    .map((session) => ({ date: session.date, value: session.weight }))
  const repsPoints = exerciseSessions
    .filter((session) => session.reps !== null)
    .map((session) => ({ date: session.date, value: session.reps }))
  const bestWeight = weightPoints.reduce((best, point) => !best || point.value > best.value ? point : best, null)
  const bestReps = repsPoints.reduce((best, point) => !best || point.value > best.value ? point : best, null)
  const latestExerciseSession = exerciseSessions[exerciseSessions.length - 1] || null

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

        {tab === 'analytics' && <>
          <section className="welcome">
            <p className="eyebrow">ПРОГРЕСС И РЕЗУЛЬТАТЫ</p>
            <h2>Аналитика</h2>
            <p className="muted">Статистика рассчитана по завершённым тренировкам из истории.</p>
          </section>

          <section className="analytics-section">
            <div className="analytics-section-heading">
              <h3>Общая статистика</h3>
              <span>за всё время</span>
            </div>
            <div className="analytics-summary-grid">
              <article className="analytics-stat-card analytics-stat-featured">
                <strong>{historyEntries.length}</strong>
                <span>Завершённых тренировок</span>
              </article>
              <article className="analytics-stat-card">
                <strong>{workoutsThisWeek}</strong>
                <span>За эту неделю</span>
              </article>
              <article className="analytics-stat-card">
                <strong>{workoutsThisMonth}</strong>
                <span>За этот месяц</span>
              </article>
              <article className="analytics-stat-card">
                <strong>{formatMetric(averagePerWeek)}</strong>
                <span>В среднем в неделю</span>
              </article>
              <article className="analytics-stat-card analytics-stat-date">
                <strong>{lastWorkoutDate ? lastWorkoutDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</strong>
                <span>Последняя тренировка</span>
              </article>
            </div>
          </section>

          <section className="analytics-section">
            <div className="analytics-section-heading">
              <div><h3>Прогресс упражнений</h3><span>Вес и повторения по тренировкам</span></div>
            </div>

            {exerciseNames.length === 0 ? (
              <div className="analytics-empty">
                <span className="analytics-empty-mark">↗</span>
                <h4>Пока нет данных для анализа</h4>
                <p>Заверши тренировку, чтобы здесь появились графики прогресса.</p>
              </div>
            ) : <>
              <label className="analytics-select-label" htmlFor="analytics-exercise">Упражнение</label>
              <select
                id="analytics-exercise"
                className="analytics-select"
                value={activeExerciseName}
                onChange={(event) => setSelectedExerciseName(event.target.value)}
              >
                {exerciseNames.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>

              <div className="analytics-period" role="group" aria-label="Период графиков">
                {[
                  ['1m', 'Месяц'],
                  ['3m', '3 месяца'],
                  ['6m', '6 месяцев'],
                  ['all', 'Всё время'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={analyticsPeriod === value ? 'period-active' : ''}
                    aria-pressed={analyticsPeriod === value}
                    onClick={() => setAnalyticsPeriod(value)}
                  >{label}</button>
                ))}
              </div>

              <div className="analytics-chart-list">
                <ProgressChart title="Рабочий вес" unit="кг" points={weightPoints} />
                <ProgressChart title="Повторения за тренировку" unit="раз" points={repsPoints} />
              </div>

              <div className="analytics-results-grid">
                <article className="analytics-result-card">
                  <span className="analytics-result-label">Лучший вес</span>
                  <strong>{bestWeight ? `${formatMetric(bestWeight.value)} кг` : '—'}</strong>
                  <small>{bestWeight ? bestWeight.date.toLocaleDateString('ru-RU') : 'Нет заполненного веса'}</small>
                </article>
                <article className="analytics-result-card">
                  <span className="analytics-result-label">Максимум повторений</span>
                  <strong>{bestReps ? `${formatMetric(bestReps.value)} раз` : '—'}</strong>
                  <small>{bestReps ? bestReps.date.toLocaleDateString('ru-RU') : 'Нет заполненных повторений'}</small>
                </article>
              </div>

              <article className="analytics-latest-card">
                <div><span className="analytics-result-label">Последний результат</span><strong>{latestExerciseSession ? latestExerciseSession.date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : 'За период записей нет'}</strong></div>
                <div className="analytics-latest-values">
                  <span>{latestExerciseSession?.weight !== null && latestExerciseSession ? `${formatMetric(latestExerciseSession.weight)} кг` : 'Вес —'}</span>
                  <span>{latestExerciseSession?.reps !== null && latestExerciseSession ? `${formatMetric(latestExerciseSession.reps)} повт.` : 'Повторения —'}</span>
                </div>
              </article>
            </>}
          </section>
        </>}
      </main>

      <nav className="bottom-nav">
        <button className={tab === 'workout' ? 'nav-active' : ''} onClick={() => setTab('workout')}><span>▣</span>Тренировка</button>
        <button className={tab === 'program' ? 'nav-active' : ''} onClick={() => { setTab('program'); setSelectedProgramId(null) }}><span>☷</span>Программа</button>
        <button className={tab === 'history' ? 'nav-active' : ''} onClick={() => setTab('history')}><span>◷</span>История</button>
        <button className={tab === 'analytics' ? 'nav-active' : ''} onClick={() => setTab('analytics')}><span>⌁</span>Аналитика</button>
      </nav>

      {dialog && (
        <div className="dialog-backdrop" onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog()
        }}>
          <section
            className="iron-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
            aria-describedby="dialog-message"
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return
              const focusable = [...event.currentTarget.querySelectorAll('button:not(:disabled), input:not(:disabled)')]
              const first = focusable[0]
              const last = focusable[focusable.length - 1]
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault()
                last?.focus()
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first?.focus()
              }
            }}
          >
            <div className={`dialog-mark ${dialog.danger ? 'dialog-mark-danger' : ''}`}>
              {dialog.danger ? '!' : 'IL'}
            </div>
            <h2 id="dialog-title">{dialog.title}</h2>
            <p id="dialog-message">{dialog.message}</p>
            {dialog.type === 'input' ? (
              <form className="dialog-form" onSubmit={(event) => {
                event.preventDefault()
                const value = dialog.value.trim()
                if (!value) return
                const action = dialog.onConfirm
                setDialog(null)
                if (action) action(value)
              }}>
                <label htmlFor="dialog-input">{dialog.fieldLabel}</label>
                <input
                  id="dialog-input"
                  type="text"
                  inputMode="text"
                  enterKeyHint="done"
                  autoComplete="off"
                  autoCapitalize="sentences"
                  autoFocus
                  value={dialog.value}
                  onChange={(event) => {
                    const value = event.target.value
                    setDialog((current) => current ? { ...current, value } : current)
                  }}
                />
                <div className="dialog-actions">
                  <button type="button" className="dialog-button dialog-cancel" onClick={closeDialog}>Отмена</button>
                  <button type="submit" disabled={!dialog.value.trim()} className="dialog-button dialog-primary">
                    {dialog.confirmText}
                  </button>
                </div>
              </form>
            ) : (
              <div className="dialog-actions">
                {dialog.type === 'confirm' && (
                  <button type="button" className="dialog-button dialog-cancel" onClick={closeDialog}>Отмена</button>
                )}
                <button
                  type="button"
                  autoFocus
                  className={`dialog-button ${dialog.danger ? 'dialog-danger' : 'dialog-primary'}`}
                  onClick={() => {
                    const action = dialog.onConfirm
                    if (action) {
                      setDialog(null)
                      action()
                    } else {
                      closeDialog()
                    }
                  }}
                >
                  {dialog.confirmText || 'Понятно'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default App
