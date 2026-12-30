import { test } from 'node:test'
import assert from 'node:assert/strict'
import { act } from 'react'
import { openStore } from '../src/storage.js'
import { click, mountJournal, press } from '../test-support/journal.js'

function android(t) {
  window.IronLogDisk = {}
  const restart = mountJournal(t)
  t.after(() => {
    delete window.IronLogDisk
    assert.equal(window.ironLogBack, undefined)
  })
  return restart
}

function back(allowExit = false) {
  act(() => { assert.equal(window.ironLogBack(), allowExit) })
}

test('Android Back dismisses a dialog, then program, list and finally allows exit', t => {
  android(t)
  const handler = window.ironLogBack
  press('☷Программа')
  click(document.querySelector('.program-open'))
  press('Удалить программу')
  back()
  assert.equal(document.querySelector('[role=dialog]'), null)
  assert.ok(document.querySelector('.back-button'))
  back()
  assert.equal(document.querySelectorAll('.program-open').length, 2)
  back()
  assert.ok(document.querySelector('.workout-choice'))
  back(true)
  assert.equal(window.ironLogBack, handler)
})

test('Android Back returns from sibling tabs to workout, ignoring hidden program details', t => {
  android(t)
  press('☷Программа')
  click(document.querySelector('.program-open'))
  for (const label of ['◷История', '⌁Аналитика']) {
    press(label)
    back()
    assert.ok(document.querySelector('.workout-choice'))
    back(true)
  }
})

test('Android Back never confirms cancellation or replacement and protects a restored draft', t => {
  const restart = android(t)
  click(document.querySelectorAll('.workout-choice')[1])
  press('+ Подход', document.querySelector('.exercise-card'))
  const saved = openStore(window.localStorage).data
  press('Отменить тренировку')
  back()
  press('☷Программа')
  click(document.querySelector('.program-open'))
  press('Начать тренировку')
  back()
  back()
  back()
  back()
  restart()
  back()
  assert.ok(document.querySelector('.exercise-card'))
  assert.deepEqual(openStore(window.localStorage).data, saved)
})

test('Back dismisses input and finish dialogs, only explicit finish unlocks exit', t => {
  android(t)
  click(document.querySelectorAll('.workout-choice')[1])
  press('+ Добавить упражнение')
  assert.ok(document.querySelector('#dialog-input'))
  back()
  assert.equal(document.querySelector('#dialog-input'), null)
  press('Завершить тренировку')
  back()
  assert.equal(document.querySelector('[role=dialog]'), null)
  assert.equal(openStore(window.localStorage).data.history.length, 0)
  back()
  press('Завершить тренировку')
  press('Завершить')
  assert.equal(openStore(window.localStorage).data.history.length, 1)
  back()
  back(true)
})

test('Back cancels recovery preview without overwriting damaged records', t => {
  const restart = android(t)
  const storage = window.localStorage
  storage.setItem('iron-before-import', JSON.stringify({ id: 'snapshot', ...openStore(storage).raw }))
  storage.setItem('iron-current', '{')
  restart()
  press('Вернуть состояние до импорта')
  assert.ok(document.querySelector('.dialog-danger'))
  back()
  assert.equal(document.querySelector('.dialog-danger'), null)
  back()
  assert.equal(storage.getItem('iron-current'), '{')
})

test('Browser leaves Back and history alone', t => {
  const length = window.history.length
  mountJournal(t)
  press('☷Программа')
  click(document.querySelector('.program-open'))
  assert.equal(window.ironLogBack, undefined)
  assert.equal(window.history.length, length)
})

test('Android Back closes the exercise picker before leaving analytics with an active draft', t => {
  window.IronLogDisk = {}
  t.after(() => { delete window.IronLogDisk })
  mountJournal(t, [{
    id: 'a', type: 'A', date: new Date().toISOString(),
    exercises: [{ id: 1, name: 'Жим', weight: 10, reps: [1] }],
  }])
  click(document.querySelector('.workout-choice'))
  const saved = openStore(window.localStorage).data
  press('⌁Аналитика')
  click(document.querySelector('#analytics-exercise'))
  back()
  assert.equal(document.querySelector('[role=dialog]'), null)
  assert.equal(document.querySelector('#analytics-exercise').textContent, 'Жим')
  back()
  back()
  assert.deepEqual(openStore(window.localStorage).data, saved)
})
