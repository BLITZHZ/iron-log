import { after } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { createServer } from 'vite'
import { openStore } from '../src/storage.js'

// Install the DOM before ReactDOM detects which input events the browser supports.
const { window } = new JSDOM('<div id="root"></div>', { url: 'https://iron.test', pretendToBeVisual: true })
const { document, localStorage: storage } = window
Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true })
const { createRoot } = await import('react-dom/client')
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
after(async () => {
  await vite.close()
  window.close()
})
const { default: App } = await vite.ssrLoadModule('/src/App.jsx')

export const programs = [
  { id: 'a', name: 'Первая', exercises: [] },
  { id: 'b', name: 'Силовая', exercises: ['Жим', 'Тяга'] },
]
export const click = element => act(() => { element.click() })
export function press(label, scope = document) {
  const button = [...scope.querySelectorAll('button')].find(el => el.textContent === label)
  assert.ok(button, label)
  click(button)
}

export function mountJournal(t, history = []) {
  storage.clear()
  storage.setItem('iron-program', JSON.stringify(programs))
  storage.setItem('iron-history', JSON.stringify(history))
  let root
  function mount() {
    if (root) act(() => root.unmount())
    root = createRoot(document.getElementById('root'))
    act(() => root.render(createElement(App, { storage, initialSession: openStore(storage) })))
  }
  t.after(() => act(() => root.unmount()))
  mount()
  return mount
}
