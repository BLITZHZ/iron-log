import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { LaunchReady } from './LaunchReady.jsx'
import App from './App.jsx'
import { RecoveryBoundary } from './Recovery.jsx'
import { openStore } from './storage.js'
import { Capacitor } from '@capacitor/core'
import { androidStorage, waitForJournal } from './androidStorage.js'

// Resolve interrupted operations once, outside React's render lifecycle.
async function start() {
  let storage
  let initialSession
  try {
    storage = Capacitor.getPlatform() === 'android' || window.IronLogDisk
      ? androidStorage(await waitForJournal(), () => window.localStorage)
      : window.localStorage
    initialSession = openStore(storage)
  } catch (problem) {
    initialSession = { problem }
  }

  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <RecoveryBoundary storage={storage}>
        <App storage={storage} initialSession={initialSession} />
      </RecoveryBoundary>
      <LaunchReady />
    </StrictMode>,
  )
}

start()
