import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { type Data, format } from '../../../shared/answer'
import type { Program } from '../../../shared/jsx'
import { Bars, cell, type Entry, few, isEntry, label, Line, Name } from '../Answer'
import { count } from '../cards/CardView'
import { MiniMap } from '../map/MiniMap'
import { Text } from '../Text'
import { Segments } from '../ui'
import { type El, type Out, type Reply, Sandbox } from './sandbox'

type Call = (fn: unknown, ...args: unknown[]) => void
interface Shared { call: Call; live: boolean }

/** Pictures only ever come from the two places the app already uses, with nothing added to the address. */
const ICON = /^https:\/\/(?:ddragon\.leagueoflegends\.com|raw\.communitydragon\.org)\/[\w./%'-]+$/
const entries = (x: unknown): Entry[] => (Array.isArray(x) ? x.filter(isEntry).slice(0, 30) : []).map(({ icon, ...e }) => ({ ...e, ...(typeof icon === 'string' && ICON.test(icon) && { icon }) }))
const words = (x: unknown) => (typeof x === 'string' ? x : typeof x === 'number' ? format({ value: x, known: true }) : '')
const num = (x: unknown, or: number) => { const n = typeof x === 'string' && x.trim() ? Number(x) : x; return typeof n === 'number' && Number.isFinite(n) ? n : or }
const field = (x: unknown, or: string) => (typeof x === 'string' && /^[a-z]\w*$/i.test(x) ? x : or)

/** Text that can sit in a sentence. Undefined for anything that needs its own block. */
function said(n: Out): string | undefined {
  if (typeof n === 'string') return n
  if ('n' in n) return format({ value: n.n, key: n.key, known: true })
  const inside = () => { const all = n.c.map(said); return all.includes(undefined) ? undefined : all.join('') }
  switch (n.t) {
    case 'Champ': case 'Item': return `<${n.t.toLowerCase()} name="${words(n.p.name).replace(/["<>]/g, '')}" />`
    case 'b': case 'strong': { const s = inside(); return s && `**${s}**` }
    case 'br': return '\n'
    case 'p': case 'li': { const s = inside(); return s === undefined ? s : n.t === 'li' ? `\n- ${s.trim()}\n` : `\n${s}\n` }
    case 'span': case 'em': case 'i': case 'ul': case 'ol': return inside()
  }
  return undefined
}

function Flow({ nodes, s }: { nodes: Out[]; s: Shared }) {
  const out: ReactNode[] = []
  let run = ''
  const flush = (last: boolean) => { if (run.trim()) out.push(<Text key={`t${out.length}`} text={run} live={last && s.live} />); run = '' }
  nodes.forEach((n, i) => {
    const t = said(n)
    if (t !== undefined) { run += t; return }
    flush(false)
    out.push(<Guard key={(n as El).k}><Block n={n as El} s={{ ...s, live: s.live && i === nodes.length - 1 }} /></Guard>)
  })
  flush(true)
  return out
}

/** A block that can't be drawn is left out, and the rest of the chat stays up. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  override render() { return this.state.failed ? null : this.props.children }
}

function Block({ n, s }: { n: El; s: Shared }): ReactNode {
  const { p } = n
  const inside = n.c.length > 0 && <Flow nodes={n.c} s={s} />
  switch (n.t) {
    case 'Card': return <section className="card a-card">{words(p.title) && <header><h3>{words(p.title)}</h3></header>}{inside}</section>
    case 'Row': return <div className="a-row">{inside}</div>
    case 'Note': return <div className="muted a-note">{inside}</div>
    case 'Stat': {
      const key = field(p.value$key, ''), shown = format({ value: p.value, key, known: true })
      const typed = p.value$typed === true && shown.includes('%')
      return (
        <div className="a-stat"><span className="muted">{words(p.label)}</span><strong>{shown}</strong>
          {(words(p.note) || typed || few(key, p.value)) && <span className="muted">{words(p.note)}{typed && <> <em className="small-sample">not from the app’s data</em></>}{few(key, p.value) && <> <em className="small-sample">small sample</em></>}</span>}
        </div>
      )
    }
    case 'ChampionPicker': {
      // No win rates on the tiles: nothing there would say whose they are.
      const rows = entries(p.of).slice(0, 8), on = isEntry(p.value) ? p.value.name : p.value
      return <div className="a-choices">{rows.map((r, i) => <button key={i} aria-pressed={r.name === on} onClick={() => s.call(p.onChange, (p.of as unknown[]).filter(isEntry)[i])}><Name e={r} size={36} /></button>)}</div>
    }
    case 'Bars': return <Bars rows={entries(p.of)} of={field(p.value, 'winRate')} />
    case 'Line': return <Line rows={entries(p.of)} of={field(p.value, 'winRate')} />
    case 'Table': {
      const rows = entries(p.of), wanted = Array.isArray(p.columns) ? p.columns : words(p.columns || 'winRate,games').split(',')
      const columns = wanted.map((c) => field(typeof c === 'string' ? c.trim() : '', '')).filter((c) => c && c !== 'name' && c !== 'icon').slice(0, 5)
      return rows.length > 0 && <div className="scroll-x"><table className="a-table"><thead><tr><th>Name</th>{columns.map((c) => <th key={c}>{label(c)}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td><Name e={r} /></td>{columns.map((c) => <td key={c}>{cell(r, c)}</td>)}</tr>)}</tbody></table></div>
    }
    case 'MiniMap': {
      const all = n.c.filter((c): c is El => typeof c !== 'string' && 't' in c)
      const of = (t: string, most: number) => all.filter((c) => c.t === t).slice(0, most)
      return <MiniMap start={p.area} close={/close/i.test(words(p.zoom))} ranges={words(p.ranges)}
        pins={of('Pin', 14).map((c) => ({ key: c.k, of: words(c.p.of), at: c.p.at, side: words(c.p.side), label: words(c.p.label) }))}
        paths={of('Path', 6).map((c) => ({ key: c.k, via: c.p.via, side: words(c.p.side), label: words(c.p.label) }))}
        zones={of('Zone', 6).map((c) => ({ key: c.k, at: c.p.at, tone: words(c.p.tone), label: words(c.p.label) }))} />
    }
    case 'Pin': case 'Path': case 'Zone': return null // Only mean something on a map.
    case 'Slider': return <Slide p={p} call={s.call} />
    case 'Choice': {
      const options = (Array.isArray(p.options) ? p.options : []).map(words).filter(Boolean).slice(0, 6)
      return options.length > 0 && <div className="a-tabs"><Segments label={words(p.label) || 'Choose'} options={options.map((o) => ({ id: o, label: o }))} value={words(p.value)} onChange={(v) => s.call(p.onChange, v)} /></div>
    }
    case 'Button': return <button onClick={() => s.call(p.onClick)}>{n.c.map((c) => (said(c) ?? '').replace(/<\w+ name="([^"]*)" \/>/g, '$1')).join('')}</button>
  }
  return inside
}

/** Moves at once, and the numbers that depend on it follow. */
function Slide({ p, call }: { p: El['p']; call: Call }) {
  const min = num(p.min, 0), max = Math.max(min + 1e-6, num(p.max, 10)), step = num(p.step, 1), from = num(p.value, min)
  const [at, setAt] = useState(from)
  useEffect(() => setAt(from), [from])
  return <label className="a-slider"><span>{words(p.label)}<b>{count(at)}</b></span><input type="range" min={min} max={max} step={step > 0 ? step : 1} value={at} onChange={(e) => { const v = Number(e.target.value); setAt(v); call(p.onChange, v) }} /></label>
}

export function Drawn({ program, data, live }: { program: Program; data: Data; live: boolean }) {
  const [reply, setReply] = useState<Reply>({})
  const [stuck, setStuck] = useState(false)
  const box = useRef<Sandbox | null>(null)
  const sent = useRef<Data | null>(null)
  useEffect(() => {
    // The last good picture stays up when a new one can't be made.
    const made = new Sandbox((r) => setReply((old) => (r.tree?.length || !old.tree ? r : { ...old, errors: r.errors, error: r.error })), () => setStuck(true))
    box.current = made
    return () => { made.close(); box.current = null; sent.current = null }
  }, [])
  useEffect(() => {
    box.current?.run(program.pieces, sent.current === data ? undefined : data)
    sent.current = data
  }, [program, data])
  const call = useMemo<Call>(() => (fn, ...args) => { if (typeof fn === 'object' && fn && '$fn' in fn) box.current?.call(String(fn.$fn), ...args) }, [])
  const wrong = !live && (stuck || !!reply.error || !!reply.errors?.length)
  useEffect(() => { if (wrong) console.warn('Answer layout:', stuck ? 'stopped responding' : (reply.error ?? reply.errors)) }, [wrong, stuck, reply])
  return <>{reply.tree && <Flow nodes={reply.tree} s={{ call: stuck ? () => {} : call, live }} />}{wrong && <p className="muted a-note">{stuck ? 'This layout stopped responding, so it was shut down.' : 'Part of this answer couldn’t be drawn.'}</p>}</>
}
