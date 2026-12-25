import { type PointerEvent, useId, useState } from 'react'
import type { GameDetail, GameTimeline } from '../../../shared/types'
import { count, Img, pct } from '../cards/CardView'
import { Icon } from '../icons'
import { Failed, useLoad } from '../ui'

interface Line { name: string; values: number[] }
const whole = (n: number) => count(Math.round(n))
const signed = (n: number) => (Math.round(n) === 0 ? '0' : `${n > 0 ? '+' : '−'}${whole(Math.abs(n))}`)
const axis = (n: number) => (Math.abs(n) >= 1000 ? `${n < 0 ? '−' : ''}${+(Math.abs(n) / 1000).toFixed(1)}k` : `${n < 0 ? '−' : ''}${Math.abs(n)}`)
/** A round number at or above n, so half of it reads well too. */
const round = (n: number) => { const p = 10 ** Math.floor(Math.log10(n)); return [1, 2, 4, 6, 8, 10].find((s) => s * p >= n)! * p }

/** Running totals by minute. The first line is solid and the second dashed. `even` centers it on zero. */
function Chart({ title, minutes, lines, show = whole, even = false, top }: { title: string; minutes: number[]; lines: Line[]; show?: (n: number) => string; even?: boolean; top?: number }) {
  const [at, setAt] = useState<number | null>(null)
  const id = useId()
  const last = minutes.length - 1, end = minutes[last] || 1, i = at ?? last
  const high = top ?? round(Math.max(1, ...lines.flatMap((l) => l.values.map(Math.abs))))
  const low = even ? -high : 0
  const x = (n: number) => (minutes[n]! / end) * 100, y = (v: number) => 100 - ((v - low) / (high - low)) * 100
  const points = (l: Line) => l.values.map((v, n) => `${x(n)},${y(v)}`).join(' ')
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), m = ((e.clientX - r.left) / r.width) * end
    setAt(minutes.reduce((best, v, n) => (Math.abs(v - m) < Math.abs(minutes[best]! - m) ? n : best), 0))
  }
  const step = end > 25 ? 10 : 5
  return (
    <figure className="chart">
      <figcaption><b>{title}</b><span className="muted">{Math.floor(minutes[i]!)} min</span></figcaption>
      <p className="chart-now">{lines.map((l, n) => <span key={n}>{lines.length > 1 && <i className={n ? 'dash' : 'solid'} />}{l.name && <span className="muted">{l.name}</span>}<b className={even ? (l.values[i]! < 0 ? 'bad' : 'good') : ''}>{show(l.values[i]!)}</b></span>)}</p>
      <div className="chart-body">
        <div className="chart-y" aria-hidden="true">{[high, (high + low) / 2, low].map((v) => <span key={v}>{top === 1 ? pct(v, 0) : axis(v)}</span>)}</div>
        <div className="chart-plot" onPointerMove={move} onPointerLeave={() => setAt(null)} role="img" aria-label={`${title}. At the end: ${lines.map((l) => `${l.name} ${show(l.values[last]!)}`).join(', ')}`}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="grid-line" d="M0 0H100M0 50H100M0 100H100" />
            {even && <><clipPath id={`${id}up`}><rect x="-5" y="-5" width="110" height="55" /></clipPath><clipPath id={`${id}down`}><rect x="-5" y="50" width="110" height="55" /></clipPath></>}
            {(even ? ['up', 'down'] : ['']).map((part) => <g key={part} className={part} clipPath={part && `url(#${id}${part})`}>{lines[0] && <polygon points={`0,${y(0)} ${points(lines[0])} 100,${y(0)}`} />}{even && <polyline points={points(lines[0]!)} />}</g>)}
            {!even && [...lines].reverse().map((l, n) => <polyline key={n} className={lines.length > 1 && n === 0 ? 'dash' : ''} points={points(l)} />)}
            {at !== null && <path className="cross" d={`M${x(i)} 0V100`} />}
          </svg>
          {at !== null && lines.map((l, n) => <i key={n} className={n ? 'dot-two' : ''} style={{ left: `${x(i)}%`, top: `${y(l.values[i]!)}%` }} />)}
        </div>
        <div className="chart-x" aria-hidden="true">{Array.from({ length: Math.floor(end / step) + 1 }, (_, n) => <span key={n} style={{ left: `${((n * step) / end) * 100}%` }}>{n * step}</span>)}</div>
      </div>
    </figure>
  )
}

function Damage({ d }: { d: GameDetail }) {
  const all = d.teams.flatMap((t) => t.players.map((p) => ({ ...p, yours: t.yours })))
  const top = Math.max(1, ...all.map((p) => p.damage))
  return (
    <figure className="chart">
      <figcaption><b>Damage to champions</b></figcaption>
      <p className="chart-now"><span><i className="block" /><span className="muted">Your team</span></span><span><i className="block theirs" /><span className="muted">Enemy team</span></span></p>
      <ul className="bars">{all.map((p, i) => <li key={i} title={`${p.champion.name}: ${count(p.damage)}`}><span className="sr">{p.champion.name}</span><Img of={p.champion} size={20} /><span className="bar-line"><i className={p.yours ? '' : 'theirs'} style={{ width: `${(p.damage / top) * 100}%` }} /></span><span className={p.you ? 'on' : ''}>{count(p.damage)}</span></li>)}</ul>
    </figure>
  )
}

function Minutes({ d, t }: { d: GameDetail; t: GameTimeline }) {
  const [rival, setRival] = useState(t.rival)
  const all = d.teams.flatMap((x) => x.players.map((p) => ({ ...p, yours: x.yours })))
  const me = Math.max(0, all.findIndex((p) => p.you))
  const lead = t.minutes.map((_, m) => t.players.reduce((a, p, i) => a + (all[i]?.yours ? 1 : -1) * p.gold[m]!, 0))
  const pair = (k: keyof GameTimeline['players'][number]) => [me, rival].map((i) => ({ name: all[i]!.champion.name, values: t.players[i]![k] }))
  return (
    <>
      <div className="charts"><Chart title="Team gold lead" minutes={t.minutes} lines={[{ name: '', values: lead }]} show={signed} even /><Damage d={d} /></div>
      <p className="pickers"><b>{all[me]!.champion.name} vs</b>{all.map((p, i) => !p.yours && <button key={i} className={i === rival ? 'on' : ''} aria-pressed={i === rival} aria-label={p.champion.name} title={p.champion.name} onClick={() => setRival(i)}><Img of={p.champion} size={24} /></button>)}</p>
      <div className="charts">
        <Chart title="Gold" minutes={t.minutes} lines={pair('gold')} />
        <Chart title="CS" minutes={t.minutes} lines={pair('cs')} />
        <Chart title="Kills and assists" minutes={t.minutes} lines={pair('takedowns')} />
        <Chart title="Deaths" minutes={t.minutes} lines={pair('deaths')} />
        <Chart title="Kill participation" minutes={t.minutes} lines={pair('share')} show={(n) => pct(n, 0)} top={1} />
        <Chart title="Level" minutes={t.minutes} lines={pair('level')} top={18} />
      </div>
    </>
  )
}

function Graphs({ d }: { d: GameDetail }) {
  const { data, error, loading, retry } = useLoad(async () => ({ line: await window.companion.gameTimeline(d.id) }), String(d.id))
  if (error) return <Failed error={error} retry={retry} />
  if (loading) return <p className="muted">Loading the graphs…</p>
  if (data?.line) return <Minutes d={d} t={data.line} />
  return (
    <>
      <div className="charts"><Damage d={d} /></div>
      {d.id > 0 ? <div className="notice"><span>Open the League client to load the minute-by-minute graphs.</span><button onClick={retry}>Try again</button></div> : <p className="muted">OP.GG doesn’t share minute-by-minute data for this game.</p>}
    </>
  )
}

/** Closed until someone opens it, and nothing is loaded before that. */
export function Analytics({ d }: { d: GameDetail }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="analytics">
      <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>Advanced analytics<span className="chevron"><Icon name="down" /></span></button>
      {open && <Graphs d={d} />}
    </section>
  )
}
