import { type PointerEvent, useState } from 'react'
import type { ChampionPage } from '../../../shared/types'
import { pct, WinBar } from '../cards/CardView'

/** Win rate by how long games last. */
export function Lengths({ c }: { c: ChampionPage }) {
  if (c.lengths.length < 2) return null
  const best = c.lengths.reduce((a, b) => (b.winRate > a.winRate ? b : a)), worst = c.lengths.reduce((a, b) => (b.winRate < a.winRate ? b : a))
  const name = (l: ChampionPage['lengths'][number]) => (l.from === 0 ? `Under ${l.to} min` : l.to ? `${l.from}–${l.to} min` : `${l.from}+ min`)
  const flat = best.winRate - worst.winRate < 0.01
  return (
    <section className="card">
      <header><h3>Game length</h3></header>
      <p className="muted">{flat ? 'About the same however long the game goes.' : `Strongest in games of ${name(best).toLowerCase()}, weakest in ${name(worst).toLowerCase()}.`}</p>
      <div className="lengths">{c.lengths.map((l) => <div key={l.from}><span>{name(l)}</span><b>{pct(l.winRate)}</b><WinBar rate={{ winRate: l.winRate }} label={name(l)} /></div>)}</div>
      <footer className="note">Emerald and above. The line is 50%.</footer>
    </section>
  )
}

type Point = ChampionPage['trends'][number]
function Trend({ label, list, of }: { label: string; list: Point[]; of: 'win' | 'pick' | 'ban' }) {
  const [at, setAt] = useState<number | null>(null)
  const last = list.length - 1
  const shown = list[at ?? last]!
  const values = list.map((p) => p[of])
  // Never zoomed in past 3 points, so small wobbles don't look like big swings.
  const low = Math.min(...values), high = Math.max(...values), room = Math.max(0, 0.03 - (high - low)) / 2 + 0.002
  const bottom = Math.max(0, low - room), top = high + room
  const x = (i: number) => (i / last) * 100, y = (v: number) => 100 - ((v - bottom) / (top - bottom)) * 100
  const move = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last)))) }
  return (
    <div className="trend">
      <span className="label">{label}</span>
      <span><strong>{pct(shown[of])}</strong> <span className="muted">patch {shown.patch}</span></span>
      <div className="plot" onPointerMove={move} onPointerLeave={() => setAt(null)} role="img" aria-label={`${label} by patch: ${list.map((p) => `${p.patch} ${pct(p[of])}`).join(', ')}`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={list.map((p, i) => `${x(i)},${y(p[of])}`).join(' ')} /></svg>
        <i style={{ left: `${x(at ?? last)}%`, top: `${y(shown[of])}%` }} />
      </div>
      <span className="muted trend-ends"><span>{list[0]!.patch}</span><span>{list[last]!.patch}</span></span>
    </div>
  )
}

export const Trends = ({ list, name }: { list: Point[]; name: string }) => (list.length > 1 ? (
  <section className="card"><header><h3>Over the last {list.length} patches</h3></header>
    <div className="trends"><Trend label="Win rate" list={list} of="win" /><Trend label="Pick rate" list={list} of="pick" /><Trend label="Ban rate" list={list} of="ban" /></div>
    <footer className="note">How {name} has done, Emerald and above. Each chart has its own scale. Point at a line to see a patch.</footer></section>
) : null)
