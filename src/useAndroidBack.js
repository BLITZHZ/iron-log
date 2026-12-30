import { useEffectEvent, useLayoutEffect } from 'react'

// MainActivity calls this synchronously in the WebView. Only true allows exit.
export function useAndroidBack(handleBack) {
  const onBack = useEffectEvent(handleBack)
  useLayoutEffect(() => {
    if (!window.IronLogDisk) return
    window.ironLogBack = () => onBack()
    return () => { delete window.ironLogBack }
  }, [])
}
