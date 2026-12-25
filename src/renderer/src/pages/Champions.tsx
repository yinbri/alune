import { useEffect, useRef, useState } from 'react'
import { type Ability, type ChampionPage, type ChampionRow, type Icon as Picture, type Profile, type RankGroup, RANKS, type Rate, type Role, type View } from '../../../shared/types'
import { CardView, count, Games, Img, pct, ROLE, TierMark, WinBar } from '../cards/CardView'
import { Icon } from '../icons'
import { Menu } from '../Menu'
import { Failed, Page, ROLE_OPTIONS, Segments, Stat, useLoad } from '../ui'
import { Moved } from './Tiers'
import { Lengths, Trends } from './trends'
import { Rich, Tooltip } from '../Rich'

const FILTERS: { id: Role | 'all'; label: string }[] = [{ id: 'all', label: 'All' }, ...ROLE_OPTIONS]

function Grid({ all, go }: { all: ChampionRow[]; go(v: View): void }) {
  const [role, setRole] = useState<Role | 'all'>('all')
  const [find, setFind] = useState('')
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
  const shown = all.filter((c) => (role === 'all' || c.roles.includes(role)) && plain(c.name).includes(plain(find)))
  const open = (c: ChampionRow) => go({ tab: 'champions', champion: c.name, ...(role !== 'all' && { role }) })
  return (
    <Page title="Champions" side={<Segments label="Role" options={FILTERS} value={role} onChange={setRole} />}>
      <form onSubmit={(e) => { e.preventDefault(); if (shown[0]) open(shown[0]) }}>
        <input className="find" type="search" autoFocus value={find} placeholder="Find a champion" aria-label="Find a champion" onChange={(e) => setFind(e.target.value)} />
      </form>
      {shown.length ? <ul className="grid">{shown.map((c) => <li key={c.name}><button onClick={() => open(c)}><img src={c.icon} alt="" width={64} height={64} loading="lazy" /><span>{c.name}</span></button></li>)}</ul> : <p className="muted">No champion matches that.</p>}
    </Page>
  )
}

const RANK_LABEL: Record<RankGroup, string> = { emerald_plus: 'Emerald +', all: 'All ranks', master_plus: 'Master +', diamond_plus: 'Diamond +', platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze', iron: 'Iron' }

const ORDERS = [{ id: 'hard', label: 'Hardest' }, { id: 'easy', label: 'Easiest' }, { id: 'common', label: 'Most played' }] as const
/** Fewer games than this and the win rate is mostly luck, so it isn't called hard or easy. */
const ENOUGH = 500
const FIRST = 8

function Matchups({ c, onPick }: { c: ChampionPage; onPick(name: string): void }) {
  const [order, setOrder] = useState<(typeof ORDERS)[number]['id']>('hard')
  const [open, setOpen] = useState(false)
  const all = c.matchups.reduce((s, m) => ({ games: s.games + m.games, wins: s.wins + m.games * m.winRate }), { games: 0, wins: 0 })
  const usual = all.games ? all.wins / all.games : 0
  const enough = c.matchups.filter((m) => m.games >= ENOUGH)
  const list = order === 'common' ? c.matchups : [...(enough.length ? enough : c.matchups)].sort((a, b) => (a.winRate - b.winRate) * (order === 'hard' ? 1 : -1))
  return (
    <section className="card">
      <header><h3>Matchups</h3>{c.rank !== 'emerald_plus' && <span className="side">Emerald+</span>}</header>
      <Segments label="Order" options={ORDERS} value={order} onChange={setOrder} />
      {list.length ? <ul className="lines">{list.slice(0, open ? undefined : FIRST).map((m) => {
        const off = (m.winRate - usual) * 100
        return <li key={m.name}><button onClick={() => onPick(m.name)}><Img of={m} size={32} /><span className="two"><b>{m.name}</b><Games games={m.games} /></span><span className="end two"><b>{pct(m.winRate)}</b><span className="muted" title={`Compared with ${c.champion.name}’s average of ${pct(usual)}`}>{off < 0 ? '−' : '+'}{Math.abs(off).toFixed(1)}</span></span></button></li>
      })}</ul> : <p className="muted">OP.GG has no matchups for this role yet.</p>}
      {list.length > FIRST && <button className="quiet" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </section>
  )
}

function Teammates({ c, onPick }: { c: ChampionPage; onPick(name: string, role: Role): void }) {
  const others = ROLE_OPTIONS.filter((o) => o.id !== c.role)
  const [picked, setPicked] = useState<Role>('jungle')
  const other = picked === c.role ? others[0]!.id : picked
  const { data, error, loading, retry } = useLoad(() => window.companion.teammates(c.champion.name, c.role, other), `${c.champion.name}|${c.role}|${other}`)
  return (
    <section className="card">
      <header><h3>Played with</h3></header>
      <Segments label="Teammate’s role" options={others} value={other} onChange={setPicked} />
      {error ? <Failed error={error} retry={retry} /> : !data ? <p className="muted">Loading teammates…</p> : data.length ? (
        <ul className={`lines ${loading ? 'old' : ''}`}>{data.slice(0, 5).map((m) => <li key={m.name}><button onClick={() => onPick(m.name, other)}><Img of={m} size={32} /><b>{m.name}</b><Games games={m.games} /><b className="end">{pct(m.winRate, 0)}</b></button></li>)}</ul>
      ) : <p className="muted">Not enough games yet.</p>}
    </section>
  )
}

/** The numbers worth a glance: what the game marks as damage, healing or a shield, in the order its tooltip gives them. */
const KEY_NUMBERS = ['physical', 'magic', 'true', 'heal', 'shield']
const SHOWN_NUMBERS = 3
function keyNumbers(detail: Ability['detail']) {
  const seen = new Set<string>()
  return (detail ?? []).filter((p) => p.kind && KEY_NUMBERS.includes(p.kind) && /\d/.test(p.text) && !seen.has(p.text) && seen.add(p.text)).slice(0, SHOWN_NUMBERS)
}
/** Short enough to scan in champ select: what it does in a sentence, then its main numbers. The game's full tooltip opens on request. */
function AbilityRow({ a }: { a: Ability }) {
  const [open, setOpen] = useState(false)
  const numbers = keyNumbers(a.detail)
  return (
    <li><Img of={a} size={44} /><div>
      <p className="ability-head"><b>{a.name}</b><span className="ability-key">{a.key}</span>{a.cooldown && a.cooldown !== '0' && <span><i>Cooldown</i> {a.cooldown.replaceAll('/', ' / ')}s</span>}{a.cost && <span><i>Cost</i> {a.cost.replaceAll('/', ' / ')}</span>}</p>
      <p><Rich text={a.text} /></p>
      {numbers.length > 0 && <ul className="ability-numbers">{numbers.map((n) => <li key={n.text}><Tooltip pieces={[n]} /></li>)}</ul>}
      {a.detail && <button className="quiet ability-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide full details' : 'Full details'}<Icon name="down" size={12} /></button>}
      {open && a.detail && <p className="tooltip"><Tooltip pieces={a.detail} /></p>}
    </div></li>
  )
}

function Versus({ c, all, enemy, onEnemy }: { c: ChampionPage; all: ChampionRow[]; enemy: string; onEnemy(name: string): void }) {
  const { data, error, loading, retry } = useLoad(() => (enemy ? window.companion.versus(c.champion.name, enemy, c.role) : Promise.resolve([])), `${c.champion.name}|${enemy}|${c.role}`)
  const box = useRef<HTMLElement>(null)
  useEffect(() => { if (enemy && !loading) box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [enemy, loading])
  return (
    <section className="versus-pick" ref={box}>
      <div className="card"><header><h3>Matchup</h3>
        <Menu label="Enemy champion" value={enemy} placeholder="Pick an enemy" onChange={onEnemy} options={all.filter((x) => x.name !== c.champion.name).map((x) => ({ id: x.name, label: x.name, icon: <img src={x.icon} alt="" width={20} height={20} loading="lazy" /> }))} /></header>
        {enemy && loading && <p className="muted">Loading {enemy}…</p>}
        {error && <Failed error={error} retry={retry} />}
      </div>
      {enemy && !loading && data && data.length > 0 && <div className="columns two-up">{data.map((card, i) => <CardView key={i} card={card} />)}</div>}
    </section>
  )
}

function Detail({ view, all, go, ask, profile }: { view: View; all: ChampionRow[]; go(v: View): void; ask(text: string, v: View): void; profile: Profile | null }) {
  const name = view.champion!
  const [enemy, setEnemy] = useState('')
  const [rank, setRank] = useState<RankGroup>(() => RANKS.find((r) => r === localStorage.getItem('rank')) ?? 'emerald_plus')
  const { data: c, error, loading, retry } = useLoad(() => window.companion.championPage(name, view.role, rank), `${name}|${view.role ?? ''}|${rank}`)
  const you = profile?.champions.find((x) => x.name === name)
  const back = <button className="quiet" onClick={() => go({ tab: 'champions' })}><Icon name="back" />All champions</button>
  if (error) return <div className="page">{back}<Failed error={error} retry={retry} /></div>
  if (!c) return <div className="page">{back}<p className="muted">Loading {name}…</p></div>
  const roles = c.roles.includes(c.role) ? c.roles : [c.role, ...c.roles]
  return (
    <div className={`page ${loading ? 'old' : ''}`}>
      <div>{back}</div>
      <header className="who"><img src={c.champion.icon} alt="" width={80} height={80} /><div><h1>{c.champion.name}</h1>
        {roles.length > 1 ? <Segments label="Role" options={roles.map((id) => ROLE_OPTIONS.find((o) => o.id === id)!)} value={c.role} onChange={(role) => { setEnemy(''); go({ tab: 'champions', champion: name, role }) }} /> : <p className="muted">{ROLE[c.role]}</p>}</div>
        <Menu className="rank" label="Rank" value={rank} onChange={(r) => { localStorage.setItem('rank', r); setRank(r) }} options={RANKS.map((r) => ({ id: r, label: RANK_LABEL[r] }))} />
        <button className="ask" onClick={() => ask(`How do I play ${c.champion.name} ${ROLE[c.role].toLowerCase()}?`, { tab: 'champions', champion: name, role: c.role })}><Icon name="chat" />How do I play {c.champion.name}?</button></header>
      {c.stats ? (
        <div className="stats">
          {c.place && <Stat label="Tier" value={<TierMark tier={c.place.tier} />} note={<>#{c.place.rank} of {c.place.of}{rank !== 'emerald_plus' && ' in Emerald +'} <Moved by={c.place.moved} /></>} />}
          <Stat label="Win rate" value={pct(c.stats.winRate)} note={`${count(c.stats.games)} games`} />
          <Stat label="Pick rate" value={pct(c.stats.pickRate)} /><Stat label="Ban rate" value={pct(c.stats.banRate)} /><Stat label="KDA" value={c.stats.kda.toFixed(2)} />
          {you && <Stat label="You" value={`${you.wins}W ${you.games - you.wins}L`} note={`${((you.kills + you.assists) / Math.max(1, you.deaths)).toFixed(1)} KDA · ${you.csPerMinute.toFixed(1)} CS/min`} />}
        </div>
      ) : <p className="muted">{c.champion.name} is rarely played here, so there’s little data for this role.</p>}
      <div className="split">
        <CardView card={c.build} />
        <div className="stack">
          <Matchups key={c.role} c={c} onPick={setEnemy} />
          <Lengths c={c} />
          <Teammates c={c} onPick={(champion, role) => go({ tab: 'champions', champion, role })} />
        </div>
      </div>
      <Trends c={c} />
      <Versus c={c} all={all} enemy={enemy} onEnemy={setEnemy} />
      <section className="card"><header><h3>Abilities</h3></header>
        <ul className="abilities">{c.abilities.map((a) => <AbilityRow key={a.key} a={a} />)}</ul></section>
    </div>
  )
}

export function Champions({ view, go, ask, profile }: { view: View; go(v: View): void; ask(text: string, v: View): void; profile: Profile | null }) {
  const { data, error, retry } = useLoad(() => window.companion.champions(), 'all')
  if (view.champion) return <Detail key={view.champion} view={view} all={data ?? []} go={go} ask={ask} profile={profile} />
  if (error) return <Page title="Champions"><Failed error={error} retry={retry} /></Page>
  if (!data) return <Page title="Champions"><p className="muted">Loading champions…</p></Page>
  return <Grid all={data} go={go} />
}
