import { useLayoutEffect, useRef, useState } from 'react'

export function Dialog({ dialog, close }) {
  const [value, setValue] = useState(dialog.value ?? '')
  const input = dialog.type === 'input'
  const choice = dialog.type === 'choice'
  const search = choice && dialog.search
  const searchField = useRef(null)
  const query = search && value.trim().toLowerCase()
  const items = query ? dialog.items.filter(name => name.toLowerCase().includes(query)) : dialog.items
  const tabStop = choice && (items.includes(dialog.selected) ? dialog.selected : items[0])
  const warning = dialog.danger || dialog.type === 'error'
  const panel = useRef(null)

  useLayoutEffect(() => {
    const node = panel.current
    const target = node.querySelector('#dialog-input, .dialog-option[tabindex="0"]') || node.querySelector('button')
    target.focus({ preventScroll: true })
    target.scrollIntoView?.({ block: 'nearest' })
  }, [dialog])

  useLayoutEffect(() => {
    // Some mobile browsers resize only the visual viewport when the keyboard opens.
    const viewport = window.visualViewport
    if (!search || !viewport) return
    const layer = panel.current.parentElement
    function resize() {
      layer.style.height = viewport.height + 'px'
      layer.style.top = viewport.offsetTop + 'px'
    }
    resize()
    viewport.addEventListener('resize', resize)
    viewport.addEventListener('scroll', resize)
    return () => {
      viewport.removeEventListener('resize', resize)
      viewport.removeEventListener('scroll', resize)
    }
  }, [search])

  function accept(result) {
    if (close()) dialog.onConfirm?.(result)
  }

  function keyDown(event) {
    if (event.nativeEvent.isComposing) return
    if (event.repeat && event.target.matches('button') && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Tab') {
      const controls = panel.current.querySelectorAll('button:enabled:not([tabindex="-1"]), input:enabled')
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.target === panel.current || event.target === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const destination = event.shiftKey ? last : first
        destination.focus()
      }
    } else if (event.target === searchField.current && event.key === 'ArrowDown') {
      event.preventDefault()
      panel.current.querySelector('.dialog-option[tabindex="0"]')?.focus()
    } else if (event.target.matches('.dialog-option')) {
      const items = [...event.target.parentElement.children]
      const index = items.indexOf(event.target)
      const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[event.key]
      if (next !== undefined) {
        event.preventDefault()
        if (items[next]) {
          event.target.tabIndex = -1
          items[next].tabIndex = 0
          items[next].focus()
        }
      }
    }
  }

  return (
    <div className="dialog-backdrop" onClick={event => {
      if (event.target === event.currentTarget) close()
    }}>
      <section ref={panel} tabIndex={-1} className="iron-dialog" role="dialog" aria-modal="true"
        aria-labelledby="dialog-title" aria-describedby={dialog.message ? 'dialog-message' : undefined}
        onKeyDown={keyDown}>
        <div aria-hidden="true" className={warning ? 'dialog-mark dialog-mark-danger' : 'dialog-mark'}>
          {warning ? '!' : 'IL'}
        </div>
        <h2 id="dialog-title">{dialog.title}</h2>
        {dialog.message && <p id="dialog-message">{dialog.message}</p>}
        {search && <div className="dialog-search">
          <input ref={searchField} type="text" inputMode="search" autoComplete="off"
            aria-label={search.placeholder} placeholder={search.placeholder} value={value}
            onChange={event => setValue(event.target.value)} />
          {value && <button type="button" aria-label="Очистить поиск" onClick={() => {
            setValue('')
            searchField.current.focus({ preventScroll: true })
          }}>×</button>}
        </div>}
        {choice && <div className="dialog-options" key={query || ''}
          style={{ '--option-count': dialog.items.length }}>
          {items.map(name => <button key={name} type="button" className="dialog-option"
            tabIndex={name === tabStop ? 0 : -1} aria-pressed={name === dialog.selected} onClick={() => accept(name)}>{name}</button>)}
          {search && !items.length && <p role="status">{search.empty}</p>}
        </div>}
        {input && <form id="dialog-form" className="dialog-form" onSubmit={event => {
          event.preventDefault()
          if (value.trim()) accept(value.trim())
        }}>
          <label htmlFor="dialog-input">{dialog.fieldLabel}</label>
          <input id="dialog-input" type="text" inputMode="text" enterKeyHint="done"
            autoComplete="off" autoCapitalize="sentences" value={value}
            onChange={event => setValue(event.target.value)} />
        </form>}
        <div className="dialog-actions">
          {(input || choice || dialog.type === 'confirm') &&
            <button type="button" className="dialog-button dialog-cancel" onClick={close}>{dialog.cancelText || 'Отмена'}</button>}
          {input ? <button type="submit" form="dialog-form" disabled={!value.trim()} className="dialog-button dialog-primary">
            {dialog.confirmText}
          </button> : !choice && <button type="button"
            className={dialog.danger ? 'dialog-button dialog-danger' : 'dialog-button dialog-primary'}
            onClick={() => accept()}>{dialog.confirmText || 'Понятно'}</button>}
        </div>
      </section>
    </div>
  )
}
