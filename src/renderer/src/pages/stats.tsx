import { type ReactNode, useRef, useState } from 'react'
import { type ChampionPage, type DeepStats, type Icon as Picture, type LadderGame, type Picked, type Region, REGIONS, type RuneSetup } from '../../../shared/types'
import { count, Crest, Img, Kda, pct, Rank, ROLE, RoleIcon, Runes, SMALL_SAMPLE, tone } from '../cards/CardView'
import { Icon } from '../icons'
import { Menu } from '../Menu'
import { Failed, message, Segments, useLoad, useSeen } from '../ui'

const SORTS = [{ id: 'picked', label: 'Most picked' }, { id: 'winning', label: 'Highest win' }] as const
type Sort = (typeof SORTS)[number]['id']

/** A choice with few games wins or loses mostly by luck, so it's dimmed, left uncoloured and never ranked first. */
function trusted<T extends Partial<Picked>>(rows: T[]) {
  const floor = Math.max(SMALL_SAMPLE, rows.reduce((m, r) => Math.max(m, r.games ?? 0), 0) * 0.02)
  return (r: T) => (r.games ?? 0) >= floor
}
function ordered<T extends Picked>(rows: T[], sort: Sort) {
  const solid = trusted(rows)
  return { solid, list: sort === 'picked' ? rows : [...rows.filter(solid).sort((a, b) => b.winRate - a.winRate), ...rows.filter((r) => !solid(r))] }
}
/** One or two games say nothing, so those are left out rather than dimmed. */
const FEW = 10
const total = (rows: Partial<Picked>[]) => `${count(rows.reduce((a, r) => a + (r.games ?? 0), 0))} games`
const told = (name: string, r: Picked, solid: boolean) => `${name}: ${pct(r.winRate)} over ${count(r.games)} games, taken ${pct(r.pickRate)} of the time${solid ? '' : `. Under ${SMALL_SAMPLE} games, so mostly luck.`}`

function Choices<T extends Picked>({ label, note, rows, sort, icons, size = 32 }: { label: string; note?: string; rows: T[]; sort: Sort; icons(r: T): Picture[]; size?: number }) {
  const kept = rows.filter((r, i) => i === 0 || r.games >= FEW)
  if (!kept.length) return null
  const { solid, list } = ordered(kept, sort)
  return (
    <div className="choice-row"><span className="set-label" title={note}>{label}</span>
      <ul className="choices">{list.map((r, i) => (
        <li key={i} className={solid(r) ? '' : 'thin'} title={told(icons(r).map((x) => x.name).join(', '), r, solid(r))}>
          <span className="icons">{icons(r).map((x, n) => <Img key={n} of={x} size={size} />)}</span>
          <b className={solid(r) ? tone(r.winRate) : ''}>{pct(r.winRate)}</b><span>{pct(r.pickRate)}</span><span className="muted">{count(r.games)}</span>
        </li>
      ))}</ul>
    </div>
  )
}

function Pages({ d, sort }: { d: DeepStats; sort: Sort }) {
  const { solid, list } = ordered(d.pages, sort)
  const [at, setAt] = useState(0)
  const [state, setState] = useState('')
  const shown: RuneSetup | undefined = list[at] ?? list[0]
  if (!shown) return <p className="muted">OP.GG has no rune pages here yet.</p>
  const bring = async () => {
    setState('Importing…')
    try { await window.companion.importRunes({ title: `${d.champion.name} ${ROLE[d.role]}${d.single ? ` into ${d.against[0]}` : ''}`, ...shown.ids! }); setState('Imported') } catch (e) { setState(message(e)) }
  }
  return (
    <>
      <ul className="lines">{list.slice(0, 6).map((p, i) => (
        <li key={p.names.join()}><button aria-pressed={p === shown} className={solid(p) ? '' : 'thin'} onClick={() => { setAt(i); setState('') }} title={told(p.names.join(', '), p, solid(p))}>
          {p.keystone ? <Img of={p.keystone} size={32} /> : null}
          <span className="two"><b>{p.names[0]}</b><span className="muted">{p.secondary}: {p.names.slice(4).join(' · ')}</span></span>
          <span className="end two"><b className={solid(p) ? tone(p.winRate) : ''}>{pct(p.winRate)}</b><span className="muted">{pct(p.pickRate)} · {count(p.games)}</span></span>
        </button></li>
      ))}</ul>
      {shown.page ? <Runes page={shown.page} /> : <p>{shown.names.join(' · ')}</p>}
      {shown.ids && <div className="imports"><button disabled={state === 'Importing…'} onClick={() => void bring()} title="Adds a rune page in the League client and selects it"><Icon name={state === 'Imported' ? 'check' : 'import'} />{state === 'Importing…' || state === 'Imported' ? state : 'Import this page'}</button>
        {state && !/^Import/.test(state) && <p className="error" role="alert">{state}</p>}</div>}
    </>
  )
}

const SIDES = [{ id: 'primary', label: 'As main tree' }, { id: 'secondary', label: 'As second tree' }] as const
function RuneGrid({ grid }: { grid: NonNullable<DeepStats['grid']> }) {
  const [side, setSide] = useState<(typeof SIDES)[number]['id']>('primary')
  const trees = grid[side]
  const solid = trusted(trees.flatMap((t) => t.rows.flat()))
  const firm = trusted(grid.shards.flat())
  const cell = (r: Picture & Partial<Picked>, ok: boolean, key: number, size: number) => (
    <span key={key} className={(r.games ?? 0) >= FEW ? (ok ? '' : 'thin') : 'none'} title={r.games ? told(r.name, r as Picture & Picked, ok) : `${r.name}: no games`}>
      <img src={r.icon} alt={r.name} width={size} height={size} />
      {(r.games ?? 0) >= FEW ? <><b className={ok ? tone(r.winRate!) : ''}>{pct(r.winRate!)}</b><span className="muted">{pct(r.pickRate!, 0)}</span></> : <span className="muted">–</span>}
    </span>
  )
  return (
    <section className="card">
      <header><h3>Every rune</h3><span className="side">{total(grid.primary.flatMap((t) => t.rows[0] ?? []))}</span><Segments label="Tree" options={SIDES} value={side} onChange={setSide} /></header>
      <div className="rune-grid">
        {trees.map((t) => <div key={t.name}><b className="champ"><img className="art" src={t.icon} alt="" width={20} height={20} />{t.name}</b>
          {t.rows.map((row, i) => <div key={i} className="rune-cells">{row.map((r, n) => cell(r, solid(r), n, 30))}</div>)}</div>)}
        <div><b className="champ">Stat bonuses</b>{grid.shards.map((row, i) => <div key={i} className="rune-cells">{row.map((r, n) => cell(r, firm(r), n, 24))}</div>)}</div>
      </div>
      <p className="muted">Win rate, then how often it’s taken. Dimmed runes have under {SMALL_SAMPLE} games.</p>
    </section>
  )
}

const SLOT = ['1st item', '2nd item', '3rd item', '4th item', '5th item']
/** Every option for spells, skills, items and runes. With an enemy picked, only games against them count. */
export function Deep({ c, enemy, sort, onSort }: { c: ChampionPage; enemy: string; sort: Sort; onSort(s: Sort): void }) {
  const box = useRef<HTMLDivElement>(null)
  const seen = useSeen(box)
  const { data: d, error, loading, retry } = useLoad(() => (seen ? window.companion.deepStats(c.champion.name, c.role, enemy || undefined) : Promise.resolve(null)), `${c.champion.name}|${c.role}|${enemy}|${seen}`)
  const ability = (k: string): Picture => c.abilities.find((a) => a.key === k) ?? { name: k, icon: '' }
  const head = (note: ReactNode) => <div className="deep-head" ref={box}><h2>Every option</h2><span className="muted">{note}</span><Segments label="Order" options={SORTS} value={sort} onChange={onSort} /></div>
  if (error) return <section className="stack">{head('')}<Failed error={error} retry={retry} /></section>
  if (!d) return <section className="stack">{head(`Adding up ${c.champion.name}’s most common lanes…`)}</section>
  const skills = ordered(d.skills.filter((s, i) => i === 0 || s.games >= FEW), sort)
  return (
    <section className={`stack ${loading ? 'old' : ''}`}>
      {head(<>{d.single ? `Only games into ${d.against[0]}` : <span title={`Added up from games into ${d.against.join(', ')}`}>Games into {c.champion.name}’s {d.against.length} most common lanes</span>} · <Rank group="emerald_plus" /></>)}
      <section className="card">
        <header><h3>Items</h3><span className="side" title="Later items look stronger because only games that last, often won ones, reach them.">{count(d.games)} games</span></header>
        <Choices label="Start" rows={d.starters} sort={sort} icons={(r) => r.items} size={26} />
        <Choices label="Boots" rows={d.boots} sort={sort} icons={(r) => r.items} />
        {d.slots.map((rows, i) => <Choices key={i} label={SLOT[i]!} rows={rows} sort={sort} icons={(r) => r.items} />)}
        {d.paths.map((rows, i) => <Choices key={i} label={i ? 'First three' : 'First two'} note="Bought in this order" rows={rows} sort={sort} icons={(r) => r.items} size={26} />)}
        {!d.slots.length && <p className="muted">OP.GG has no item data here yet.</p>}
      </section>
      <div className="columns two-up">
        <section className="card">
          <header><h3>Spells and skills</h3><span className="side">{total(d.spells)}</span></header>
          <Choices label="Spells" rows={d.spells} sort={sort} icons={(r) => r.icons} />
          {skills.list.length > 0 && <table className="skill-table"><thead><tr><th>Max order</th><th>Win rate</th><th>Picked</th><th>Games</th></tr></thead>
            <tbody>{skills.list.map((s) => (
              <tr key={s.order.join()} className={skills.solid(s) ? '' : 'thin'}>
                <td><span className="max-order">{s.order.map((k, i) => <span key={k}>{i > 0 && <span className="muted">›</span>}{ability(k).icon && <Img of={ability(k)} size={26} />}<b>{k}</b></span>)}</span></td>
                <td><b className={skills.solid(s) ? tone(s.winRate) : ''}>{pct(s.winRate)}</b></td><td>{pct(s.pickRate)}</td><td className="muted">{count(s.games)}</td>
              </tr>
            ))}</tbody></table>}
        </section>
        <section className="card"><header><h3>Rune pages</h3><span className="side">{d.pages[0] && d.pages[0].pickRate > 0 ? `${count(Math.round(d.pages[0].games / d.pages[0].pickRate))} games` : ''}</span></header><Pages key={sort} d={d} sort={sort} /></section>
      </div>
      {d.grid && <RuneGrid grid={d.grid} />}
    </section>
  )
}

const day = (at: number) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
/** What the players with the most games on this champion built lately. */
export function Ladder({ c, home }: { c: ChampionPage; home: Region | null }) {
  const [region, setRegion] = useState<Region>(() => REGIONS.find((r) => r === localStorage.getItem('ladder')) ?? home ?? 'NA')
  const box = useRef<HTMLElement>(null)
  const seen = useSeen(box)
  const { data, error, loading, retry } = useLoad(() => (seen ? window.companion.ladderGames(c.champion.name, region) : Promise.resolve(null)), `${c.champion.name}|${region}|${seen}`)
  const games: LadderGame[] = data ?? []
  const wins = games.filter((g) => g.won).length
  const tally = new Map<string, { item: Picture; games: number }>()
  for (const g of games) for (const item of new Map(g.items.map((i) => [i.name, i])).values()) tally.set(item.name, { item, games: (tally.get(item.name)?.games ?? 0) + 1 })
  const usual = [...tally.values()].sort((a, b) => b.games - a.games).slice(0, 8)
  return (
    <section className="card" ref={box}>
      <header><h3 title={`Recent ranked games by the players with the most ${c.champion.name} games on this server. OP.GG publishes the list.`}>One-trick builds</h3>
        <Menu label="Server" value={region} onChange={(r) => { localStorage.setItem('ladder', r); setRegion(r) }} options={REGIONS.map((r) => ({ id: r, label: r }))} /></header>
      {error ? <Failed error={error} retry={retry} /> : !data ? <p className="muted">Loading the top {c.champion.name} players’ games…</p> : !games.length ? <p className="muted">None of the top {c.champion.name} players on {region} has a recent ranked game on them.</p> : (
        <div className={`stack ${loading ? 'old' : ''}`}>
          <div className="choice-row"><span className="set-label">{games.length} games<br />{wins}W {games.length - wins}L</span>
            <ul className="choices">{usual.map((u) => <li key={u.item.name} title={`${u.item.name}: in ${u.games} of ${games.length} games`}><span className="icons"><Img of={u.item} /></span><b>{pct(u.games / games.length, 0)}</b></li>)}</ul></div>
          <div className="scroll-x"><table className="ladder">
            <tbody>{games.map((g, i) => (
              <tr key={i} className={g.won ? 'won' : 'lost'}>
                <td className="muted">{day(g.playedAt)}</td>
                <td><span className="champ"><Crest tier={g.tier} size={22} /><span className="two"><b>{g.player}</b><span className="muted">{g.tier ? `${g.tier[0]}${g.tier.slice(1).toLowerCase()} · ${count(g.lp)} LP` : 'Unranked'}</span></span></span></td>
                <td><span className={g.won ? 'good' : 'bad'}>{g.won ? 'Won' : 'Lost'}</span></td>
                <td>{g.role && <RoleIcon role={g.role} />}</td>
                <td><Kda of={g} /></td>
                <td><span className="icons">{g.keystone && <img className="art" src={g.keystone.icon} alt={g.keystone.name} title={g.keystone.name} width={28} height={28} />}{g.spells.map((s) => <Img key={s.name} of={s} size={28} />)}</span></td>
                <td><span className="icons">{g.items.map((x, n) => <Img key={n} of={x} size={28} />)}</span></td>
              </tr>
            ))}</tbody></table></div>
        </div>
      )}
    </section>
  )
}
