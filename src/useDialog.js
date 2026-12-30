import { useLayoutEffect, useRef, useState } from 'react'

export function useDialog(initial = null) {
  const [dialog, setDialog] = useState(initial)
  const opener = useRef(null)
  const pending = useRef(false)
  const closing = useRef(false)

  function open(next) {
    if (!dialog) opener.current = document.activeElement
    setDialog(next)
  }

  useLayoutEffect(() => {
    closing.current = false
    if (!dialog && opener.current) {
      if (opener.current.isConnected) opener.current.focus({ preventScroll: true })
      opener.current = null
    }
  }, [dialog])

  async function runOnce(action) {
    if (pending.current) return
    pending.current = true
    try {
      await action()
    } finally {
      pending.current = false
    }
  }

  function close() {
    if (closing.current) return false
    closing.current = true
    // Batch removal with the action. A subsequent notice can replace this dialog.
    setDialog(null)
    return true
  }

  return { dialog, open, close, runOnce }
}
