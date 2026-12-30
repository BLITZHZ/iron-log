import { useEffect } from 'react'

// A sibling of the boundary also commits when the journal renders its recovery UI.
export function LaunchReady() {
  useEffect(() => {
    document.documentElement.classList.add('app-ready')
    if (window.IronLogSplash) {
      document.getElementById('app-splash')?.remove()
      window.IronLogSplash.ready()
    }
  }, [])
  return null
}
