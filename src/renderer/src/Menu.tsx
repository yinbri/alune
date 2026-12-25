import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons'

export interface Option<T extends string> { id: T; label: string; icon?: ReactNode }

/**
 * A dropdown drawn by the app, in place of the system's own. It opens above everything else on the page,
 * so a card that clips its contents can't cut it off, and works with the arrow keys or by typing a name.
 */
export function Menu<T extends string>({ label, options, value, onChange, placeholder = 'Choose', className = '' }: {
  label: string; options: readonly Option<T>[]; value: T | ''; onChange: (v: NoInfer<T>) => void; placeholder?: string; className?: string
}) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const button = useRef<HTMLButtonElement>(null), list = useRef<HTMLUListElement>(null)
  const typed = useRef({ text: '', when: 0 })
  const id = useId()
  const chosen = options.find((o) => o.id === value)

  const show = () => { setAt(Math.max(0, options.findIndex((o) => o.id === value))); setOpen(true) }
  const pick = (o: Option<T>) => { setOpen(false); button.current?.focus(); if (o.id !== value) onChange(o.id) }

  // Under the button, or above it when there is more room there. Never past the window's edges.
  useLayoutEffect(() => {
    const box = list.current, from = button.current?.getBoundingClientRect()
    if (!open || !box || !from) return
    box.showPopover()
    const gap = 6, edge = 8, below = innerHeight - from.bottom - gap - edge, above = from.top - gap - edge
    const up = below < Math.min(box.scrollHeight, 220) && above > below
    box.style.maxHeight = `${Math.min(320, up ? above : below)}px`
    box.style.minWidth = `${from.width}px`
    const { width, height } = box.getBoundingClientRect()
    box.style.left = `${Math.max(edge, Math.min(from.right - width, innerWidth - width - edge))}px`
    box.style.top = `${up ? from.top - gap - height : from.bottom + gap}px`
    return () => { if (box.isConnected && box.matches(':popover-open')) box.hidePopover() }
  }, [open, options.length])

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (e.target instanceof Node && (list.current?.contains(e.target) || button.current?.contains(e.target))) return; setOpen(false) }
    const gone = () => setOpen(false)
    document.addEventListener('pointerdown', close)
    // A scroll inside the list is fine; one of the page behind it would leave the list hanging in the air.
    document.addEventListener('scroll', close, true)
    addEventListener('resize', gone); addEventListener('blur', gone)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('scroll', close, true); removeEventListener('resize', gone); removeEventListener('blur', gone) }
  }, [open])

  useEffect(() => { if (open) list.current?.children[at]?.scrollIntoView({ block: 'nearest' }) }, [open, at])

  const onKey = (e: KeyboardEvent) => {
    const move = (to: number) => { e.preventDefault(); if (open) setAt(Math.max(0, Math.min(options.length - 1, to))); else show() }
    if (e.key === 'ArrowDown') move(at + 1)
    else if (e.key === 'ArrowUp') move(at - 1)
    else if (e.key === 'Home' && open) move(0)
    else if (e.key === 'End' && open) move(options.length - 1)
    else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
    else if (e.key === 'Tab') setOpen(false)
    else if ((e.key === 'Enter' || e.key === ' ') && open && !(e.key === ' ' && typed.current.text)) { e.preventDefault(); const o = options[at]; if (o) pick(o) }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key !== ' ' || typed.current.text)) {
      // Typing jumps to the first name that starts with the letters so far.
      const t = typed.current, now = Date.now()
      t.text = (now - t.when > 700 ? '' : t.text) + e.key.toLowerCase(); t.when = now
      const found = options.findIndex((o) => o.label.toLowerCase().startsWith(t.text))
      if (found >= 0) { e.preventDefault(); if (open) setAt(found); else onChange(options[found]!.id) }
    }
  }

  return (
    <>
      <button ref={button} type="button" className={`menu ${open ? 'open' : ''} ${className}`} role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={id}
        aria-activedescendant={open ? `${id}-${at}` : undefined} onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKey}>
        <span className={chosen ? 'menu-value' : 'menu-value muted'}>{chosen?.icon}{chosen?.label ?? placeholder}</span><Icon name="down" size={14} />
      </button>
      {/* Drawn at the end of the page, not beside the button, so it can't change the layout around the button while open. */}
      {open && createPortal(
        <ul ref={list} id={id} className="menu-list" role="listbox" aria-label={label} popover="manual">
          {options.map((o, i) => (
            <li key={o.id} id={`${id}-${i}`} role="option" aria-selected={o.id === value} className={i === at ? 'at' : ''} onPointerMove={() => setAt(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
              <span className="menu-value">{o.icon}{o.label}</span>{o.id === value && <Icon name="check" size={14} />}
            </li>
          ))}
        </ul>, document.body,
      )}
    </>
  )
}
