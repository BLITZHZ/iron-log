import { test } from 'node:test'
import assert from 'node:assert/strict'
import { act } from 'react'
import { openStore } from '../src/storage.js'
import { click, mountJournal, press, programs } from '../test-support/journal.js'

const storage = window.localStorage
const data = () => openStore(storage).data
const draft = () => data().currentWorkout
const card = index => document.querySelectorAll('.exercise-card')[index]
const rep = index => card(0).querySelectorAll('input[placeholder="Повторения"]')[index]
const weight = () => card(0).querySelector('input[placeholder="0"]')

function enter(input, value) {
  // Use the native setter so React observes a change from the last rendered value.
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  act(() => {
    setter.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

function journal(t, history = []) {
  const restart = mountJournal(t, history)
  click(document.querySelectorAll('.workout-choice')[1])
  return restart
}

test('set labels follow the exercise and its position after adding and moving', t => {
  journal(t)
  press('+ Подход', card(0))
  assert.equal(rep(3).getAttribute('aria-label'), 'Упражнение 1, Жим, подход 4, повторения')
  press('↓ Ниже', card(0))
  assert.equal(rep(0).getAttribute('aria-label'), 'Упражнение 1, Тяга, подход 1, повторения')
  assert.equal(card(1).querySelectorAll('.set-row input')[3].getAttribute('aria-label'),
    'Упражнение 2, Жим, подход 4, повторения')
})

test('only the visible section is current and navigation symbols are decorative', t => {
  mountJournal(t)
  for (const button of document.querySelectorAll('nav button')) {
    click(button)
    assert.equal(document.querySelectorAll('nav [aria-current="page"]').length, 1)
    assert.equal(button.getAttribute('aria-current'), 'page')
    assert.equal(button.querySelector('span').getAttribute('aria-hidden'), 'true')
  }
})

test('history delete labels distinguish same-day sessions and cancel restores focus', t => {
  mountJournal(t, [11, 9].map(hour => ({
    id: hour, type: 'Силовая', programId: 'b', exercises: [],
    date: new Date(2026, 3, 10, hour).toISOString(),
  })))
  press('◷История')
  const [first, second] = document.querySelectorAll('.history-card button')
  assert.match(first.getAttribute('aria-label'), /Силовая.*10\.04\.2026.*11:00/)
  assert.notEqual(first.getAttribute('aria-label'), second.getAttribute('aria-label'))
  first.focus()
  click(first)
  press('Отмена')
  assert.equal(document.activeElement, first)
  assert.equal(data().history.length, 2)
})

test('D18 starts the chosen program with distinct exercise IDs and empty sets', t => {
  journal(t)
  const workout = draft()
  assert.equal(workout.programId, 'b')
  assert.equal(workout.type, 'Силовая')
  assert.equal(new Set(workout.exercises.map(ex => ex.id)).size, 2)
  assert.deepEqual(workout.exercises.map(({ name, weight, reps }) => ({ name, weight, reps })),
    programs[1].exercises.map(name => ({ name, weight: '', reps: ['', '', ''] })))
})

test('D18 changing and removing sets affects only the target and keeps the last set', t => {
  journal(t)
  const other = draft().exercises[1]
  enter(rep(0), '8')
  enter(rep(0), '0')
  press('+ Подход', card(0))
  enter(rep(3), '12')
  assert.deepEqual(draft().exercises[0].reps, ['0', '', '', '12'])
  press('− Убрать', card(0))
  assert.deepEqual(draft().exercises[0].reps, ['0', '', ''])
  for (let i = 0; i < 3; i++) press('− Убрать', card(0))
  assert.deepEqual(draft().exercises[0].reps, ['0'])
  assert.deepEqual(draft().exercises[1], other)
})

test('D18 adding a namesake and reordering keeps results with their IDs across restart', t => {
  const restart = journal(t)
  enter(weight(), '22.5')
  enter(rep(1), '6')
  const [first, second] = draft().exercises
  press('+ Добавить упражнение')
  enter(document.querySelector('#dialog-input'), '   ')
  assert.ok(document.querySelector('button[type=submit]').disabled)
  enter(document.querySelector('#dialog-input'), ' Жим ')
  press('Добавить')
  const added = draft().exercises[2]
  assert.equal(added.name, 'Жим')
  assert.notEqual(added.id, first.id)
  assert.deepEqual(added.reps, ['', '', ''])
  press('↑ Выше', card(2))
  press('↓ Ниже', card(0))
  restart()
  assert.deepEqual(draft().exercises, [added, first, second])
  assert.equal(card(1).querySelector('input').value, '22.5')
  assert.equal(rep(1).value, '')
  assert.ok(card(0).querySelector('button:disabled'))
  assert.ok(card(2).querySelector('button:disabled'))
  assert.deepEqual(data().programs, programs)
})

test('D18 invalid weight and reps leave the last valid draft editable', t => {
  journal(t)
  enter(weight(), '12.5')
  enter(rep(0), '7')
  const saved = draft()
  for (const [input, value] of [[weight(), '-1'], [rep(0), '1.5'], [rep(0), '-2']]) {
    enter(input, value)
    assert.equal(document.querySelector('#dialog-title').textContent, 'Изменения не сохранены')
    assert.deepEqual(draft(), saved)
    press('Понятно')
  }
  enter(rep(0), '9')
  assert.equal(draft().exercises[0].reps[0], '9')
})

function past(id, reps, weight = '20', name = 'Жим') {
  return { id, type: 'A', date: '2026-03-01T10:00:00.000Z', exercises: [{ id: 'x', name, reps, weight }] }
}

test('D18 deleting a program exercise during training leaves the active workout intact', t => {
  journal(t)
  enter(rep(0), '6')
  const before = draft()
  press('☷Программа')
  click(document.querySelectorAll('.program-open')[1])
  click(document.querySelector('.program-row [aria-label="Удалить"]'))
  press('Удалить', document.querySelector('[role=dialog]'))
  assert.deepEqual(data().programs[1].exercises, ['Тяга'])
  press('▣Тренировка')
  assert.deepEqual(draft(), before)
  assert.equal(rep(0).value, '6')
})

test('D18 replacing a session requires confirmation and can start an empty program', t => {
  journal(t)
  const before = draft()
  press('☷Программа')
  click(document.querySelector('.program-open'))
  press('Начать тренировку')
  press('Отмена')
  assert.deepEqual(draft(), before)
  press('Начать тренировку')
  press('Заменить')
  assert.equal(draft().programId, 'a')
  assert.deepEqual(draft().exercises, [])
  assert.deepEqual(data().history, [])
})

test('D18 cancelling finish keeps edits, confirming saves the reordered result first', t => {
  const older = past(1, ['6'])
  const restart = journal(t, [older])
  enter(rep(0), '10')
  press('↓ Ниже', card(0))
  const saved = draft()
  press('Завершить тренировку')
  press('Отмена')
  assert.deepEqual(draft(), saved)
  assert.deepEqual(data().history, [older])
  press('Завершить тренировку')
  press('Завершить')
  assert.equal(document.querySelectorAll('.history-card').length, 2)
  restart()
  assert.equal(draft(), null)
  assert.deepEqual(data().history, [saved, older])
})

test('D18 comparison skips blank and unrelated records and handles unequal set counts', t => {
  journal(t, [past(4, ['9'], '50', 'Присед'), past(3, ['', '']), past(2, ['6', '', '0', '2']), past(1, ['20'])])
  const comparison = () => card(0).querySelector('.previous').textContent
  assert.equal(card(1).querySelector('.previous'), null)
  assert.match(comparison(), /Заполни повторения/)
  enter(rep(0), '7')
  enter(rep(1), '3')
  enter(rep(2), '0')
  enter(weight(), '22.5')
  assert.match(comparison(), /▲ \+2 повторений · вес \+2,5 кг/)
  assert.match(comparison(), /6 → 7 \(\+1\)/)
  assert.match(comparison(), /— → 3 \(нет прошлого результата\)/)
  assert.match(comparison(), /0 → 0 \(без изменений\)/)
  assert.match(comparison(), /2 → — \(ещё не заполнен\)/)
})

test('D18 comparison distinguishes a decrease, an equal total and a blank weight', t => {
  journal(t, [past(1, ['10'])])
  enter(rep(0), '8')
  enter(weight(), '19.5')
  const comparison = () => card(0).querySelector('.previous').textContent
  assert.match(comparison(), /▼ -2 повторений · вес -0,5 кг/)
  assert.match(comparison(), /10 → 8 \(-2\)/)
  enter(weight(), '')
  enter(rep(1), '2')
  assert.match(comparison(), /Повторения: без изменений/)
  assert.doesNotMatch(comparison(), /· вес/)
  assert.match(comparison(), /— → 2 \(нет прошлого результата\)/)
})

test('D18 comparison displays numeric zero from v1 as a recorded result', t => {
  journal(t, [past(1, [0], 0)])
  enter(rep(0), '0')
  const previous = card(0).querySelector('.previous')
  assert.deepEqual([previous.querySelector('strong').textContent, previous.textContent.includes('0 → 0')],
    ['0 кг · 0', true])
  assert.match(previous.querySelectorAll('strong')[1].textContent, /^— кг · 0/)
  press('◷История')
  assert.equal(document.querySelector('.history-row strong').textContent, '0 кг · 0')
})

test('D18 comparison shows the decimal weight difference without floating-point noise', t => {
  journal(t, [past(1, ['6'], '20.1')])
  enter(rep(0), '6')
  enter(weight(), '20.2')
  const comparison = () => card(0).querySelector('.previous').textContent
  assert.match(comparison(), /вес \+0,1 кг/)
  enter(weight(), '20')
  assert.match(comparison(), /вес -0,1 кг/)
  enter(weight(), '20.1')
  assert.doesNotMatch(comparison(), /· вес/)
  enter(weight(), '20.375')
  assert.match(comparison(), /вес \+0,3 кг/)
  assert.equal(draft().exercises[0].weight, '20.375')
  enter(weight(), '20.09')
  assert.match(comparison(), /вес снизился менее чем на 0,1 кг/)
})

test('Finish and cancel focus the safe action and backdrop dismissal preserves the draft', t => {
  journal(t)
  const saved = data()
  for (const selector of ['.finish-button', '.cancel-button']) {
    const opener = document.querySelector(selector)
    opener.focus()
    click(opener)
    assert.equal(document.activeElement, document.querySelector('.dialog-cancel'))
    click(document.querySelector('.dialog-backdrop'))
    assert.equal(document.activeElement, opener)
    assert.deepEqual(data(), saved)
  }
})

test('Repeated confirmation within one render saves exactly once', t => {
  journal(t)
  press('Завершить тренировку')
  // Simulate a WebView with animations available but no completed exit frame.
  const layer = document.querySelector('.dialog-backdrop')
  layer.animate = () => ({ finished: new Promise(() => {}) })
  t.mock.property(window, 'matchMedia', () => ({ matches: false }))
  const confirm = document.querySelector('.dialog-primary')
  const writes = t.mock.method(window.Storage.prototype, 'setItem')
  act(() => {
    confirm.click()
    confirm.click()
  })
  assert.equal(writes.mock.calls.filter(call => call.arguments[0] === 'iron-history').length, 1)
  assert.equal(layer.isConnected, false)
  assert.equal(data().history.length, 1)
  assert.equal(draft(), null)
  assert.equal(document.querySelector('[role=dialog]'), null)
})
