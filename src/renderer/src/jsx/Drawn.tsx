import { Component, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { type Data, format } from '../../../shared/answer'
import type { Program } from '../../../shared/jsx'
import { abilityOf, Bars, cell, Columns, type Entry, few, isEntry, label, Line, Name, Pics } from '../Answer'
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
/** One of a fixed set of words, so nothing the AI writes ever reaches a class name. */
const one = <T extends string>(x: unknown, of: readonly T[], or: T): T => (of as readonly string[]).includes(words(x).toLowerCase()) ? (words(x).toLowerCase() as T) : or
const field = (x: unknown, or: string) => (typeof x === 'string' && /^[a-z]\w*$/i.test(x) ? x : or)

/** Text that can sit in a sentence. Undefined for anything that needs its own block. */
function said(n: Out): string | undefined {
  if (typeof n === 'string') return n
  if ('n' in n) return format({ value: n.n, key: n.key, known: true })
  const inside = () => { const all = n.c.map(said); return all.includes(undefined) ? undefined : all.join('') }
  switch (n.t) {
    case 'Champ': case 'Item': case 'Rune': case 'Spell': return `<${n.t.toLowerCase()} name="${words(n.p.name).replace(/["<>]/g, '')}" />`
    case 'Ability': return `<ability name="${`${words(n.p.of)} ${words(n.p.slot)}`.replace(/["<>]/g, '')}" />`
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
    case 'Row': return <div className={one(p.justify, ['between'], '' as never) ? 'a-row-between' : 'a-row'}>{inside}</div>
    case 'Col': return <div className="a-col">{inside}</div>
    case 'Grid': return <div className={`a-grid a-grid-${Math.max(1, Math.min(4, Math.round(num(p.columns, 2))))}`}>{inside}</div>
    case 'Divider': return <hr className="a-divider" />
    case 'Title': return <div role="heading" aria-level={4} className={`a-title a-title-${one(p.size, ['md', 'lg', 'xl'], 'lg')}`}>{inside}</div>
    case 'Text': return <div className={`a-text a-text-${one(p.size, ['sm', 'md'], 'md')} ${one(p.tone, ['muted'], '' as never) && 'a-muted'} ${one(p.weight, ['medium'], '' as never) && 'a-medium'}`}>{inside}</div>
    case 'Caption': return <div className="a-caption">{inside}</div>
    case 'Note': return <div className="muted a-note">{inside}</div>
    case 'Stat': {
      const key = field(p.value$key, ''), shown = format({ value: p.value, key, known: true })
      const typed = p.value$typed === true && shown.includes('%')
      return (
        <div className="a-stat"><span className="muted">{words(p.label)}</span><strong>{shown}</strong>
          {(words(p.note) || typed || few(key, p.value)) && <span className="muted">{words(p.note)}{typed && <> <em className="small-sample flag">not from the app’s data</em></>}{few(key, p.value) && <> <em className="small-sample">small sample</em></>}</span>}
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
    case 'Area': return <Line fill rows={entries(p.of)} of={field(p.value, 'winRate')} />
    case 'Columns': return <Columns rows={entries(p.of)} of={field(p.value, 'winRate')} />
    case 'Tile': return <Tile p={p}>{inside}</Tile>
    case 'Splash': return <Splash p={p} />
    case 'Kit': return <Kit of={words(p.of)} />
    case 'Badge': return <span className={`a-badge a-badge-${one(p.tone, ['good', 'danger', 'plain'], 'plain')}`}>{plainWords(n)}</span>
    case 'Callout': return <aside className={`a-callout a-callout-${one(p.tone, ['good', 'danger', 'plain'], 'plain')}`}>{words(p.title) && <div className="a-title a-title-md">{words(p.title)}</div>}{inside}</aside>
    case 'Checklist': return <Checks items={(Array.isArray(p.items) ? p.items : []).map(words).filter(Boolean).slice(0, 8)} />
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
    case 'Button': return <button onClick={() => s.call(p.onClick)}>{plainWords(n)}</button>
  }
  return inside
}

/** What a block holds as plain words, for the places that can't show pictures. */
const plainWords = (n: El) => n.c.map((c) => (said(c) ?? '').replace(/<\w+ name="([^"]*)" \/>/g, '$1')).join('')

/** A card led by a picture: a champion's splash art, or an item's icon. */
function useArt(of: unknown) {
  const pics = useContext(Pics)
  const name = isEntry(of) ? words(of.name) : words(of), key = name.toLowerCase()
  const found = pics ? (Object.hasOwn(pics.champions, key) ? pics.champions[key] : Object.hasOwn(pics.items, key) ? pics.items[key] : undefined) : undefined
  const given = isEntry(of) && typeof of.icon === 'string' && ICON.test(of.icon) ? of.icon : undefined
  const icon = found?.icon ?? given
  const id = icon && /\/img\/champion\/(\w+)\.png$/.exec(icon)?.[1]
  return { name: found?.name || name, icon, splash: id && `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${id}_0.jpg` }
}
function Tile({ p, children }: { p: El['p']; children: ReactNode }) {
  const { name, icon, splash } = useArt(p.of)
  return (
    <section className="card a-card a-tile">
      {splash ? <img className="a-tile-art" src={splash} alt="" loading="lazy" /> : icon && <img className="a-tile-icon" src={icon} alt="" width={56} height={56} />}
      <div className="a-title a-title-lg">{words(p.title) || name}</div>
      {children}
    </section>
  )
}

/** A champion's splash art as a wide banner, with words over it when given. */
function Splash({ p }: { p: El['p'] }) {
  const { name, splash } = useArt(p.of)
  return splash ? <figure className="a-splash"><img src={splash} alt={name} loading="lazy" />{words(p.label) && <figcaption>{words(p.label)}</figcaption>}</figure> : null
}

/** A champion's passive and four abilities as pictures with their keys. */
function Kit({ of }: { of: string }) {
  const pics = useContext(Pics)
  const all = ['P', 'Q', 'W', 'E', 'R'].map((k) => [k, abilityOf(pics, `${of} ${k}`)] as const).filter((x) => x[1])
  return all.length > 0 && <div className="a-kit">{all.map(([k, a]) => <div key={k}><span className="a-kit-pic"><img src={a!.icon} alt="" width={44} height={44} /><kbd>{k}</kbd></span><span>{a!.name}</span></div>)}</div>
}

/** Steps to tick off. The ticks are the player's own and stay on the screen only. */
function Checks({ items }: { items: string[] }) {
  const [done, setDone] = useState<ReadonlySet<number>>(new Set())
  return items.length > 0 && (
    <ul className="a-checks">{items.map((item, i) => (
      <li key={i}><label className={done.has(i) ? 'on' : ''}><input type="checkbox" checked={done.has(i)} onChange={() => setDone((old) => { const next = new Set(old); if (!next.delete(i)) next.add(i); return next })} /><span>{item}</span></label></li>
    ))}</ul>
  )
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
