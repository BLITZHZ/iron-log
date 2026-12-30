import { test } from 'node:test'
import assert from 'node:assert/strict'
import { act } from 'react'
import { click, mountJournal, press } from '../test-support/journal.js'

// Construct local calendar boundaries, then store the same instants in UTC as in v1.
function workout(local, ...exercises) {
  const date = new Date(local).toISOString()
  return { id: date, date, type: 'A', exercises: exercises.map((ex, index) => ({ id: index, ...ex })) }
}

const lift = (weight, reps = [''], name = 'Жим') => ({ name, weight, reps })
const texts = selector => [...document.querySelectorAll(selector)].map(el => el.textContent)
const summary = () => texts('.analytics-stat-card strong')
const best = () => texts('.analytics-result-card strong')
const latest = () => texts('.analytics-latest-values span')

function analytics(t, now, history) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(now).getTime() })
  mountJournal(t, history)
  press('⌁Аналитика')
}

test('D18 empty history has no last date or exercise series', t => {
  analytics(t, '2024-01-01T12:00', [])
  assert.deepEqual(summary(), ['0', '0', '0', '0', '—'])
  assert.equal(document.querySelector('#analytics-exercise'), null)
})

test('D18 Monday and month boundaries refresh across New Year without reopening', t => {
  let refresh
  t.mock.method(window, 'setInterval', fn => { refresh = fn })
  analytics(t, '2023-12-31T23:59:30', [
    workout('2023-12-24T23:59:59'), workout('2023-12-25T00:00'), workout('2023-12-31T23:59:30'),
  ])
  assert.deepEqual(summary().slice(1, 3), ['2', '3'])
  t.mock.timers.tick(60000)
  act(() => refresh())
  assert.deepEqual(summary().slice(1, 3), ['0', '0'])
})

test('D18 week can include leap day when the current month starts on Friday', t => {
  analytics(t, '2024-03-01T12:00', [
    workout('2024-03-01T00:00'), workout('2024-02-29T23:59:59'), workout('2024-02-25T23:59:59'),
  ])
  assert.deepEqual(summary().slice(0, 3), ['3', '2', '1'])
  assert.match(summary()[4], /1 марта 2024/)
})

test('D18 weekly average uses the observed interval, including both endpoints', t => {
  analytics(t, '2024-01-31T12:00', [
    workout('2024-01-14T12:00'), workout('2024-01-01T12:00'), workout('2024-01-07T12:00'),
  ])
  assert.equal(summary()[3], '1,5')
  assert.match(summary()[4], /14 января 2024/)
})

test('D18 rolling month windows include their exact start, clamping to the last available day', t => {
  analytics(t, '2024-03-31T12:00', [
    workout('2023-09-30T11:59:59', lift(60)), workout('2023-09-30T12:00', lift(50)),
    workout('2023-12-31T11:59:59', lift(40)), workout('2023-12-31T12:00', lift(30)),
    workout('2024-02-29T11:59:59', lift(20)), workout('2024-02-29T12:00', lift(10)),
  ])
  assert.equal(best()[0], '30 кг')
  for (const [period, value] of [['Месяц', 10], ['6 месяцев', 50], ['Всё время', 60], ['3 месяца', 30]]) {
    press(period)
    assert.equal(best()[0], value + ' кг')
  }
})

test('D18 repeated lifts use maximum weight and summed reps per session, independent of history order', t => {
  analytics(t, '2024-03-31T12:00', [
    workout('2024-03-31T12:00', lift('20.5', ['5', '', 3]), lift(15, [6]), lift(100, [55], 'Тяга')),
    workout('2024-03-15T12:00', lift(30, ['10'])),
  ])
  assert.deepEqual(best(), ['30 кг', '14 раз'])
  assert.deepEqual(texts('.analytics-result-card small'), ['15.03.2024', '31.03.2024'])
  assert.deepEqual(latest(), ['20,5 кг', '14 повт.'])
  assert.deepEqual(texts('.chart-date-label'), ['15.03', '31.03', '15.03', '31.03'])
})

test('D18 missing measurements are excluded independently, numeric zeros remain chart points', t => {
  analytics(t, '2024-03-31T12:00', [
    workout('2024-03-01T12:00', lift(0)), workout('2024-03-02T12:00', lift('', [0])),
    workout('2024-03-03T12:00', lift('')),
  ])
  assert.deepEqual(best(), ['0 кг', '0 раз'])
  assert.deepEqual(latest(), ['Вес —', 'Повторения —'])
  assert.deepEqual(texts('.chart-date-label'), ['01.03', '02.03'])
})

test('D18 renamed exercises retain separate historical results and an empty period has no records', t => {
  analytics(t, '2024-03-31T12:00', [
    workout('2023-11-15T12:00', lift(70, [10])), workout('2024-03-01T12:00', lift(40, [5], 'Жим лёжа')),
  ])
  const select = document.querySelector('#analytics-exercise')
  assert.equal(select.textContent, 'Жим лёжа')
  assert.deepEqual(best(), ['40 кг', '5 раз'])
  click(select)
  press('Жим', document.querySelector('[role=dialog]'))
  assert.deepEqual(best(), ['—', '—'])
  assert.equal(document.querySelectorAll('.chart-point').length, 0)
  press('Всё время')
  assert.deepEqual(best(), ['70 кг', '10 раз'])
})

test('D18 future workouts cannot raise the weekly average', t => {
  const history = [
    workout('2024-01-03T12:00', lift(10)), workout('2024-01-03T12:00:01', lift(90)),
    workout('2024-02-01T12:00', lift(100)),
  ]
  analytics(t, '2024-01-03T12:00', history)
  assert.deepEqual(summary().slice(1, 3), ['1', '1'])
  assert.equal(best()[0], '10 кг')
  assert.equal(summary()[3], '1')
  assert.equal(window.localStorage.getItem('iron-history'), JSON.stringify(history))
})

test('D18 changing the time of day within a seven-day interval does not add an eighth day', t => {
  analytics(t, '2024-01-07T20:00', [workout('2024-01-01T08:00'), workout('2024-01-07T19:00')])
  assert.equal(summary()[3], '2')
})

test('D18 eight local dates include both endpoints across the November DST change in New York', t => {
  analytics(t, '2024-11-08T23:59', [workout('2024-11-01T00:00'), workout('2024-11-08T00:00')])
  assert.equal(summary()[3], '1,8')
})

test('Exercise picker keeps one keyboard stop and restores focus without changing selection', t => {
  const exercises = Array.from({ length: 150 }, (_, i) => lift(i, [5], 'Тяга ' + i))
  analytics(t, '2024-03-31T12:00', [workout('2024-03-31T12:00', ...exercises)])
  const trigger = document.querySelector('#analytics-exercise')
  trigger.focus()
  click(trigger)
  const key = (key, shiftKey = false) => act(() => {
    document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key, shiftKey, bubbles: true }))
  })
  assert.equal(document.activeElement.getAttribute('aria-pressed'), 'true')
  assert.ok(document.querySelector('.app[inert]'))
  key('End')
  assert.equal(document.activeElement.textContent, 'Тяга 149')
  assert.equal(document.querySelectorAll('.dialog-option[tabindex="0"]').length, 1)
  document.querySelector('.dialog-search input').focus()
  key('Tab', true)
  assert.equal(document.activeElement.textContent, 'Отмена')
  key('Tab')
  assert.equal(document.activeElement.placeholder, 'Поиск упражнения')
  key('ArrowDown')
  assert.equal(document.activeElement.textContent, 'Тяга 149')
  key('Escape')
  assert.equal(document.activeElement, trigger)
  assert.equal(trigger.textContent, 'Тяга 0')
  assert.equal(document.querySelector('.app[inert]'), null)
  click(trigger)
  key('ArrowDown')
  click(document.activeElement)
  assert.equal(trigger.textContent, 'Тяга 1')
  click(trigger)
  assert.equal(document.activeElement.textContent, 'Тяга 1')
})

function searchFor(value) {
  const field = document.querySelector('.dialog-search input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  act(() => {
    field.focus()
    setter.call(field, value)
    field.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
  return texts('.dialog-option')
}

test('Exercise search matches full names and Cyrillic fragments without changing the selection', t => {
  analytics(t, '2024-03-31T12:00', [workout('2024-03-31T12:00',
    lift(50, [2], 'Жим лёжа'), lift(30, [8], 'Жим сидя'), lift(70, [3], 'Тяга'))])
  const trigger = document.querySelector('#analytics-exercise')
  click(trigger)
  assert.equal(document.activeElement.textContent, 'Жим лёжа')
  assert.deepEqual(searchFor('  жИМ ЛЁЖА '), ['Жим лёжа'])
  assert.deepEqual(searchFor('ИМ'), ['Жим лёжа', 'Жим сидя'])
  assert.deepEqual(texts('[aria-pressed=true].dialog-option'), ['Жим лёжа'])
  assert.deepEqual(searchFor('яГ'), ['Тяга'])
  assert.equal(document.querySelector('.dialog-option').tabIndex, 0)
  assert.equal(document.querySelector('.dialog-option').getAttribute('aria-pressed'), 'false')
  assert.equal(trigger.textContent, 'Жим лёжа')
  press('Тяга')
  assert.equal(trigger.textContent, 'Тяга')
  assert.equal(best()[0], '70 кг')
  click(trigger)
  assert.equal(document.querySelector('.dialog-search input').value, '')
  assert.equal(document.activeElement.textContent, 'Тяга')
})

test('Empty results, clearing and cancelling search preserve all 101 choices', t => {
  const names = Array.from({ length: 101 }, (_, i) => 'Тяга ' + i)
  analytics(t, '2024-03-31T12:00', [workout('2024-03-31T12:00', ...names.map(name => lift(5, [3], name)))])
  const trigger = document.querySelector('#analytics-exercise')
  click(trigger)
  assert.deepEqual(searchFor('   '), names)
  assert.deepEqual(searchFor('нет'), [])
  assert.deepEqual(texts('.dialog-options [role=status]'), ['Упражнения не найдены'])
  click(document.querySelector('[aria-label="Очистить поиск"]'))
  assert.equal(document.activeElement.placeholder, 'Поиск упражнения')
  assert.deepEqual(texts('.dialog-option'), names)
  assert.deepEqual(searchFor('100'), ['Тяга 100'])
  assert.deepEqual(searchFor(''), names)
  searchFor('100')
  press('Отмена')
  click(trigger)
  assert.deepEqual(texts('.dialog-option'), names)
  assert.equal(document.activeElement.textContent, names[0])
})
