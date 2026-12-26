import { motion } from 'motion/react'
import { type ReactNode, type RefObject, useCallback, useEffect, useId, useState } from 'react'
import { ROLES, type Role } from '../../shared/types'
import { ROLE, RoleIcon } from './cards/CardView'
import { SPRING } from './motion'

export const message = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Loads data for a page and reloads when its inputs change. Old data stays up until the new data is in. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key })
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let current = true
    load().then((data) => current && setState({ key, data }), (e) => current && setState({ key, error: message(e) }))
    return () => { current = false }
    // The key names everything the load depends on.
  }, [key, tries])
  return { data: state.data, error: state.key === key ? state.error : undefined, loading: state.key !== key || (!state.data && !state.error), retry: useCallback(() => setTries((n) => n + 1), []) }
}

/** True once the element has stayed on screen for a moment, so nothing is fetched for parts of a page nobody scrolls to. */
export function useSeen(box: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (seen || !box.current) return
    let wait: ReturnType<typeof setTimeout> | undefined
    const watch = new IntersectionObserver((e) => { clearTimeout(wait); if (e.at(-1)?.isIntersecting) wait = setTimeout(() => setSeen(true), 250) }, { rootMargin: '200px' })
    watch.observe(box.current)
    return () => { clearTimeout(wait); watch.disconnect() }
  }, [seen, box])
  return seen
}

export const Failed = ({ error, retry }: { error: string; retry(): void }) => (
  <div className="notice" role="alert"><span className="error">{error}</span><button onClick={retry}>Try again</button></div>
)

/** A row of choices where one is on. */
export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; label: ReactNode; icon?: ReactNode; title?: string }[]; value: T; onChange: (v: NoInfer<T>) => void }) {
  const name = useId()
  return (
    <fieldset className="segments"><legend className="sr">{label}</legend>
      {options.map((o) => (
        <label key={o.id} className={o.id === value ? 'on' : ''} title={o.title}>
          {o.id === value && <motion.span layoutId={name} className="segment-bg" transition={SPRING} />}
          <input type="radio" className="sr" name={name} checked={o.id === value} onChange={() => onChange(o.id)} /><span className="segment-text">{o.icon}{o.label}</span>
        </label>
      ))}
    </fieldset>
  )
}
export const ROLE_OPTIONS = ROLES.map((id) => ({ id, label: ROLE[id], icon: <RoleIcon role={id} /> as ReactNode }))

/** The role you last looked at, remembered between visits. */
export function useRole(): [Role, (r: Role) => void] {
  const [role, setRole] = useState<Role>(() => ROLES.find((r) => r === localStorage.getItem('role')) ?? 'mid')
  return [role, (r) => { localStorage.setItem('role', r); setRole(r) }]
}

export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) => (
  <div className="stat"><span className="label">{label}</span><strong>{value}</strong>{note && <span className="muted">{note}</span>}</div>
)
export const Page = ({ title, side, children }: { title: ReactNode; side?: ReactNode; children: ReactNode }) => (
  <div className="page"><header className="page-head"><h1>{title}</h1>{side}</header>{children}</div>
)
export const Empty = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => <section className="empty"><h2>{title}</h2><p className="muted">{children}</p>{action}</section>
