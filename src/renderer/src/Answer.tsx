import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef, useState, useId } from 'react'
import { type Attr, type Data, evaluate, fill, format, type Node, parseAnswer, type Tag, trimUnfinished, type Value } from '../../shared/answer'
import { compile } from '../../shared/jsx'
import type { Message, Pictures } from '../../shared/types'
import { CardView, count, Img, pct, SMALL_SAMPLE, WinBar } from './cards/CardView'
import { Drawn } from './jsx/Drawn'
import { Text } from './Text'
import { Segments } from './ui'

export type Entry = Record<string, unknown> & { name?: unknown; icon?: unknown }
export const isEntry = (x: unknown): x is Entry => typeof x === 'object' && x !== null && !Array.isArray(x)

let loading: Promise<Pictures> | undefined
export const Pics = createContext<Pictures | null>(null)
/** Loaded once, and only when an answer needs it. */
function usePictures(needed: boolean) {
  const [pics, setPics] = useState<Pictures | null>(null)
  useEffect(() => {
    if (!needed) return
    let current = true
    loading ??= window.companion.pictures().catch((e) => { loading = undefined; throw e })
    loading.then((p) => { if (current) setPics(p) }, () => {})
    return () => { current = false }
  }, [needed])
  return pics
}
/** A champion or item in the middle of a sentence. Falls back to the name alone. */
export type MentionKind = 'champ' | 'item' | 'ability' | 'rune' | 'spell'
const LISTS = { champ: 'champions', item: 'items', rune: 'runes', spell: 'spells' } as const
/** An ability is named by its champion and key, as in "Ahri Q". */
export function abilityOf(pics: Pictures | null, name: string) {
  const m = /^(.+?)\s+(passive|[pqwer])$/i.exec(name.trim())
  const kit = m && pics?.abilities && Object.hasOwn(pics.abilities, m[1]!.toLowerCase()) ? pics.abilities[m[1]!.toLowerCase()] : undefined
  return kit?.['PQWER'.indexOf(m![2]![0]!.toUpperCase())]
}
export function Mention({ kind, name }: { kind: MentionKind; name: string }) {
  const pics = useContext(Pics)
  const list = kind === 'ability' ? undefined : pics?.[LISTS[kind]]
  const key = name.toLowerCase()
  const icon = kind === 'ability' ? abilityOf(pics, name) : list && Object.hasOwn(list, key) ? list[key] : undefined
  return <span className="mention">{icon && <img src={icon.icon} alt="" width={20} height={20} />}{icon?.name ?? name}</span>
}

const LABEL: Record<string, string> = { winRate: 'Win rate', pickRate: 'Pick', banRate: 'Ban', versusAverage: 'vs average', games: 'Games', kda: 'KDA', csPerMinute: 'CS/min', goldPerMinute: 'Gold/min', damagePerMinute: 'Damage/min', killShare: 'Kill share', placesGained: 'Moved' }
export const label = (key: string) => (Object.hasOwn(LABEL, key) ? LABEL[key]! : key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()))

interface Shared { data: Data; vars: Data; set(name: string, value: unknown): void; live: boolean }
const text = (a: Attr | undefined, data: Data) => (a === undefined ? '' : 'text' in a ? fill(a.text, data) : format(evaluate(a.formula, data)))
const list = (a: Attr | undefined, data: Data): Entry[] => {
  const v = a && 'formula' in a ? evaluate(a.formula, data).value : undefined
  return Array.isArray(v) ? v.filter(isEntry).slice(0, 30) : []
}
const plainText = (a: Attr | undefined) => (a && 'text' in a ? a.text : '')
const named = (a: Attr | undefined) => (/^[a-z_]\w*$/i.test(plainText(a)) ? plainText(a) : '')
export const cell = (e: Entry, key: string) => format({ value: Object.hasOwn(e, key) ? e[key] : undefined, key, known: true })
export const few = (key: string | undefined, n: unknown) => key === 'games' && typeof n === 'number' && n < SMALL_SAMPLE
export const Name = ({ e, size = 24 }: { e: Entry; size?: number }) => (
  <span className="champ">{typeof e.icon === 'string' && <Img of={{ name: String(e.name ?? ''), icon: e.icon }} size={size} />}<span>{String(e.name ?? '')}</span></span>
)

/** Sliders and picks work anywhere in the answer, so their values are gathered before anything is drawn. */
function withControls(nodes: Node[], data: Data, vars: Data): Data {
  const all = { ...data }
  const visit = (ns: Node[]) => ns.forEach((n) => {
    if (typeof n === 'string') return
    if (n.tag === 'slider') { const s = slider(n); if (s.name) all[s.name] = typeof vars[s.name] === 'number' ? vars[s.name] : s.start }
    if (n.tag === 'pick') { const as = named(n.attrs.as), l = list(n.attrs.of, all); if (as && l.length) all[as] = l[typeof vars[as] === 'number' ? (vars[as] as number) : 0] ?? l[0] }
    visit(n.children)
  })
  visit(nodes)
  return all
}
function slider(n: Tag) {
  const num = (k: string, or: number) => { const a = n.attrs[k]; const v = a === undefined ? NaN : Number('text' in a ? a.text : a.formula); return Number.isFinite(v) && (a && ('text' in a ? a.text : a.formula).trim()) ? v : or }
  const min = num('min', 0), max = Math.max(min + 1e-6, num('max', 10)), step = num('step', 1)
  return { name: named(n.attrs.name), min, max, step: step > 0 ? step : 1, start: Math.min(max, Math.max(min, num('start', num('value', (min + max) / 2)))) }
}

function StatBlock({ n, data }: { n: Tag; data: Data }) {
  const a = n.attrs.value
  const v: Value = !a ? { value: undefined, known: false } : 'formula' in a ? evaluate(a.formula, data) : { value: fill(a.text, data), known: /\{/.test(a.text) }
  const shown = format(v)
  // A percentage the AI typed itself didn't come from the app's data, so it says so.
  const typed = !v.known && shown.includes('%')
  return (
    <div className="a-stat">
      <span className="muted">{text(n.attrs.label, data)}</span><strong>{shown}</strong>
      {(n.attrs.note || typed || few(v.key, v.value)) && <span className="muted">{text(n.attrs.note, data)}{typed && <em className="small-sample">not from the app’s data</em>}{few(v.key, v.value) && <em className="small-sample">small sample</em>}</span>}
    </div>
  )
}

export function Bars({ rows, of }: { rows: Entry[]; of: string }) {
  const numbers = rows.map((r) => (typeof r[of] === 'number' ? r[of] : 0))
  const top = Math.max(...numbers.map(Math.abs), 1e-9)
  return (
    <div className="a-bars">{rows.map((r, i) => (
      <div key={i}><Name e={r} /><b>{cell(r, of)}</b>
        {of === 'winRate' ? <WinBar rate={{ winRate: numbers[i]!, ...(typeof r.games === 'number' && { games: r.games }) }} label={String(r.name ?? '')} />
          : <span className="a-bar"><i style={{ width: `${(Math.abs(numbers[i]!) / top) * 100}%` }} /></span>}
      </div>
    ))}</div>
  )
}

/** Upright bars. Rates start from a floor near the lowest one, and the scale at the side says so. */
export function Columns({ rows, of }: { rows: Entry[]; of: string }) {
  const points = rows.filter((r) => typeof r[of] === 'number').slice(0, 8)
  if (!points.length) return null
  const values = points.map((r) => r[of] as number), rate = /rate$/i.test(of)
  const floor = rate ? Math.max(0, Math.floor((Math.min(...values) - 0.01) * 50) / 50) : Math.min(0, ...values)
  const top = rate ? Math.ceil((Math.max(...values) + 0.002) * 50) / 50 : Math.max(...values) || 1
  const shown = (value: number) => format({ value, key: of, known: true })
  return (
    <div className="a-columns" role="img" aria-label={`${label(of)}: ${points.map((p) => `${String(p.name ?? '')} ${cell(p, of)}`).join(', ')}`}>
      <div className="a-columns-scale muted" aria-hidden="true"><span>{shown(top)}</span><span>{shown(floor)}</span></div>
      {points.map((r, i) => (
        <div key={i} className="a-column" aria-hidden="true"><b>{cell(r, of)}</b>
          <span className="a-column-bar"><i style={{ height: `${Math.max(2, ((values[i]! - floor) / (top - floor || 1)) * 100)}%` }} /></span>
          <Name e={r} size={20} />
        </div>
      ))}
    </div>
  )
}

export function Line({ rows, of, fill = false }: { rows: Entry[]; of: string; /** Shades the space under the line. */ fill?: boolean }) {
  const [at, setAt] = useState<number | null>(null)
  const shade = useId()
  const points = rows.filter((r) => typeof r[of] === 'number')
  if (points.length < 2) return null
  const last = points.length - 1, now = Math.min(at ?? last, last)
  const values = points.map((r) => r[of] as number)
  const low = Math.min(...values), high = Math.max(...values), room = (/rate$/i.test(of) ? Math.max(0, 0.03 - (high - low)) / 2 : 0) + (high - low || Math.abs(high) || 1) * 0.06
  const x = (i: number) => (i / last) * 100, y = (v: number) => 100 - ((v - low + room) / (high - low + room * 2)) * 100
  const when = (r: Entry) => String(r.date ?? r.name ?? '')
  return (
    <div className="trend">
      <span><strong>{cell(points[now]!, of)}</strong> <span className="muted">{points[now]!.date !== undefined && `${String(points[now]!.name ?? '')} · `}{when(points[now]!)}</span></span>
      <div className="plot" role="img" aria-label={`${label(of)}: ${points.map((p) => `${when(p)} ${cell(p, of)}`).join(', ')}`} onPointerLeave={() => setAt(null)}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last)))) }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{fill && <><defs><linearGradient id={shade} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".22" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs><polygon fill={`url(#${CSS.escape(shade)})`} points={`0,100 ${values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} 100,100`} /></>}<polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} /></svg>
        <i style={{ left: `${x(now)}%`, top: `${y(values[now]!)}%` }} />
      </div>
      <span className="muted trend-ends"><span>{when(points[0]!)}</span><span>{when(points[last]!)}</span></span>
    </div>
  )
}

function Tabs({ n, path, s }: { n: Tag; path: string; s: Shared }) {
  const [on, setOn] = useState('0')
  const tabs = n.children.filter((c): c is Tag => typeof c !== 'string' && c.tag === 'tab')
  const shown = tabs[Number(on)] ?? tabs[0]
  if (!shown) return null
  return <div className="a-tabs"><Segments label="Choose" options={tabs.map((t, i) => ({ id: String(i), label: text(t.attrs.title, s.data) || `Option ${i + 1}` }))} value={on} onChange={setOn} /><Nodes nodes={shown.children} path={`${path}.${on}`} s={{ ...s, live: s.live && shown === tabs.at(-1) }} /></div>
}

function Blocked({ n, path, s }: { n: Tag; path: string; s: Shared }): ReactNode {
  const { data } = s
  const inside = n.children.length > 0 && <Nodes nodes={n.children} path={path} s={s} />
  const of = plainText(n.attrs.value) || 'winRate'
  switch (n.tag) {
    case 'row': return <div className="a-row">{inside}</div>
    case 'card': return <section className="card a-card">{n.attrs.title && <header><h3>{text(n.attrs.title, data)}</h3></header>}{inside}</section>
    case 'note': return <div className="muted a-note">{inside}</div>
    case 'tab': return inside
    case 'tabs': return <Tabs n={n} path={path} s={s} />
    case 'stat': return <StatBlock n={n} data={data} />
    case 'bars': return <Bars rows={list(n.attrs.of, data)} of={of} />
    case 'line': return <Line rows={list(n.attrs.of, data)} of={of} />
    case 'table': {
      const columns = (plainText(n.attrs.columns) || 'winRate,games').split(',').map((c) => c.trim()).filter((c) => /^[a-z]\w*$/i.test(c) && c !== 'name' && c !== 'icon').slice(0, 5)
      const rows = list(n.attrs.of, data)
      return rows.length > 0 && <div className="scroll-x"><table className="a-table"><thead><tr><th>Name</th>{columns.map((c) => <th key={c}>{label(c)}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td><Name e={r} /></td>{columns.map((c) => <td key={c}>{cell(r, c)}{few(c, r[c]) && <> <em className="small-sample">small sample</em></>}</td>)}</tr>)}</tbody></table></div>
    }
    case 'pick': {
      const as = named(n.attrs.as), rows = list(n.attrs.of, data).slice(0, 8), at = typeof s.vars[as] === 'number' ? (s.vars[as] as number) : 0
      return <div className="a-pick"><div className="a-choices">{rows.map((r, i) => <button key={i} aria-pressed={i === at} onClick={() => s.set(as, i)}><Name e={r} size={36} />{typeof r.winRate === 'number' && <span className="muted">{pct(r.winRate)}</span>}</button>)}</div>{inside}</div>
    }
    case 'slider': {
      const r = slider(n)
      if (!r.name) return null
      const value = typeof s.vars[r.name] === 'number' ? (s.vars[r.name] as number) : r.start
      return <label className="a-slider"><span>{text(n.attrs.label, data) || r.name}<b>{count(value)}</b></span><input type="range" min={r.min} max={r.max} step={r.step} value={value} onChange={(e) => s.set(r.name, Number(e.target.value))} /></label>
    }
  }
}

/** Keys follow each block's place in the answer, so a slider you've moved stays put while the rest streams in. */
function Nodes({ nodes, path, s }: { nodes: Node[]; path: string; s: Shared }) {
  return nodes.map((n, i) => {
    const key = `${path}.${i}`, live = s.live && i === nodes.length - 1
    return typeof n === 'string' ? <Text key={key} text={n} live={live} data={s.data} /> : <Blocked key={key} n={n} path={key} s={{ ...s, live }} />
  })
}

const credit = (d: unknown) => (isEntry(d) && typeof d.source === 'string' ? [`${typeof d.patch === 'string' ? `Patch ${d.patch} · ` : ''}${d.source}`] : [])
/** The looked-up facts that an answer's own code mentions. */
const mentioned = (said: string, data: Data) => [...new Set((said.match(/[a-z_]\w*/gi) ?? []).flatMap((w) => (Object.hasOwn(data, w) ? credit(data[w]) : [])))]
const sources = (nodes: Node[], data: Data) => {
  const used = new Set<string>()
  const read = (f: string) => { for (const w of f.match(/[a-z_]\w*/gi) ?? []) if (Object.hasOwn(data, w)) used.add(w) }
  const visit = (n: Node) => {
    if (typeof n === 'string') { for (const m of n.matchAll(/\{([^{}\n]+)\}/g)) read(m[1]!); return }
    Object.values(n.attrs).forEach((a) => { if ('formula' in a) read(a.formula); else for (const m of a.text.matchAll(/\{([^{}\n]+)\}/g)) read(m[1]!) })
    n.children.forEach(visit)
  }
  nodes.forEach(visit)
  return [...new Set([...used].flatMap((k) => credit(data[k])))]
}

function Written({ said, data, live }: { said: string; data: Data; live: boolean }) {
  const [vars, setVars] = useState<Data>({})
  const program = useMemo(() => compile(said, live), [said, live])
  const nodes = useMemo(() => (program ? parseAnswer(program.lead) : parseAnswer(live ? trimUnfinished(said) : said)), [program, said, live])
  const all = useMemo(() => withControls(nodes, data, vars), [nodes, data, vars])
  const from = live ? [] : program ? mentioned(said, data) : sources(nodes, data)
  return <><Nodes nodes={nodes} path="" s={{ data: all, vars, set: (k, v) => setVars((o) => ({ ...o, [k]: v })), live: live && !program }} />{program && <Drawn program={program} data={data} live={live} />}{from.length > 0 && <p className="muted a-source">{from.join(', ')}</p>}</>
}

/** One message: ready-made cards, and text with whatever layout the AI wrote. `before` is the chat up to here, whose facts still count. */
export function Parts({ m, before, live }: { m: Message; before: Message[]; live: boolean }) {
  const facts = [...before, m].flatMap((x) => x.parts.filter((p) => p.kind === 'data'))
  // The list only grows, so its length says when it changed. Rebuilding it would redraw everything on every word.
  const kept = useRef<{ n: number; data: Data }>({ n: -1, data: {} })
  if (kept.current.n !== facts.length) kept.current = { n: facts.length, data: Object.fromEntries(facts.map((f) => [f.name, f.data])) }
  const pics = usePictures(m.parts.some((p) => p.kind === 'text' && /<(champ|item|pin|tile|ability|rune|spell|splash|kit)\s/i.test(p.text)))
  return (
    <Pics value={pics}>{m.parts.map((p, i) => (p.kind === 'card' ? <CardView key={i} card={p.card} />
      : p.kind === 'text' ? (m.role === 'user' ? <Text key={i} text={p.text} rich={false} /> : <Written key={i} said={p.text} data={kept.current.data} live={live && i === m.parts.length - 1} />) : null))}</Pics>
  )
}
