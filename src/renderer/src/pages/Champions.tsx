import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Ability, type ChampionPage, type ChampionRow, type Icon as Picture, type Profile, type RankGroup, RANKS, type Rate, type Role, ROLES, type View } from '../../../shared/types'
import { CardView, count, Crest, Games, Img, pct, Rank, RANK_LABEL, ROLE, RoleIcon, TierMark, tone } from '../cards/CardView'
import { Icon } from '../icons'
import { Menu } from '../Menu'
import { Failed, Page, ROLE_OPTIONS, Segments, Stat, useLoad } from '../ui'
import { Moved } from './Tiers'
import { Deep, Ladder } from './stats'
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

const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n * 100).toFixed(2)}`

const ORDERS = [{ id: 'hard', label: 'Hardest' }, { id: 'easy', label: 'Easiest' }, { id: 'delta', label: 'Best delta' }, { id: 'common', label: 'Most played' }] as const
/** Fewer games than this and the win rate is mostly luck, so it isn't called hard or easy. */
const ENOUGH = 500
const FIRST = 8

function Matchups({ c, onPick }: { c: ChampionPage; onPick(name: string): void }) {
  const [order, setOrder] = useState<(typeof ORDERS)[number]['id']>('hard')
  const [open, setOpen] = useState(false)
  const all = c.matchups.reduce((s, m) => ({ games: s.games + m.games, wins: s.wins + m.games * m.winRate }), { games: 0, wins: 0 })
  const usual = all.games ? all.wins / all.games : 0
  const enough = c.matchups.filter((m) => m.games >= ENOUGH)
  const pool = enough.length ? enough : c.matchups
  // A strong champion beats most lanes, so "best delta" ranks by how far past its usual edge it goes.
  const list = order === 'common' ? c.matchups : order === 'delta' ? pool.filter((m) => m.delta !== undefined).sort((a, b) => (b.normal ?? b.delta!) - (a.normal ?? a.delta!))
    : [...pool].sort((a, b) => (a.winRate - b.winRate) * (order === 'hard' ? 1 : -1))
  return (
    <section className="card">
      <header><h3>Matchups</h3>{c.rank !== 'emerald_plus' && <span className="side"><Rank group="emerald_plus" /></span>}</header>
      <Segments label="Order" options={ORDERS} value={order} onChange={setOrder} />
      {list.length ? <ul className="lines">{list.slice(0, open ? undefined : FIRST).map((m) => {
        const told = m.delta === undefined ? `Compared with ${c.champion.name}’s average of ${pct(usual)}`
          : `Champions usually win ${pct(m.winRate - m.delta)} into ${m.name}. ${c.champion.name} wins ${pct(m.winRate)}, so Δ1 is ${signed(m.delta)}.${m.normal === undefined ? '' : ` Take off ${c.champion.name}’s own ${signed(m.delta - m.normal)} edge and Δ2 is ${signed(m.normal)}.`}`
        return <li key={m.name}><button onClick={() => onPick(m.name)} title={told}><Img of={m} size={32} /><span className="two"><b>{m.name}</b><Games games={m.games} /></span><span className="end two"><b className={tone(m.winRate)}>{pct(m.winRate)}</b>
          {m.delta === undefined ? <span className="muted">{signed(m.winRate - usual)}</span> : <span className="muted">Δ1 <span className={tone(0.5 + m.delta)}>{signed(m.delta)}</span>{m.normal !== undefined && <> · Δ2 <span className={tone(0.5 + m.normal)}>{signed(m.normal)}</span></>}</span>}</span></button></li>
      })}</ul> : <p className="muted">OP.GG has no matchups for this role yet.</p>}
      {list.length > FIRST && <button className="quiet" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${list.length}`}</button>}
      {list.some((m) => m.delta !== undefined) && <p className="muted">Δ1 is {c.champion.name}’s win rate against what champions usually manage into that enemy. Δ2 also takes off {c.champion.name}’s own edge, so it shows the lanes that suit them in particular.</p>}
    </section>
  )
}

/** One ally role's teammates. Each win rate is held against the champion's usual one. */
function Mates({ c, other, best, onPick }: { c: ChampionPage; other: Role; best: boolean; onPick(name: string, role: Role): void }) {
  const { data, error, loading, retry } = useLoad(() => window.companion.teammates(c.champion.name, c.role, other), `${c.champion.name}|${c.role}|${other}`)
  return (
    <div className="stack">
      <h4 className="role-tag"><RoleIcon role={other} />{ROLE[other]}</h4>
      {error ? <Failed error={error} retry={retry} /> : !data ? <p className="muted">Loading…</p> : data.length ? (
        <ul className={`lines ${loading ? 'old' : ''}`}>{(best ? [...data.filter((m) => m.games >= ENOUGH), ...data.filter((m) => m.games < ENOUGH)].slice(0, 12).sort((a, b) => Number(b.games >= ENOUGH) - Number(a.games >= ENOUGH) || b.winRate - a.winRate) : data).slice(0, 6).map((m) => {
          const off = c.laneWinRate === null ? null : m.winRate - c.laneWinRate
          return <li key={m.name}><button onClick={() => onPick(m.name, other)} title={off === null ? undefined : `${c.champion.name} wins ${pct(m.winRate)} with ${m.name}, ${signed(off)} against their usual ${pct(c.laneWinRate!)}`}><Img of={m} size={32} /><span className="two"><b>{m.name}</b><Games games={m.games} /></span>
            <span className="end two"><b className={tone(m.winRate)}>{pct(m.winRate)}</b>{off !== null && <span className={m.games >= ENOUGH ? tone(0.5 + off) : 'muted'}>{signed(off)}</span>}</span></button></li>
        })}</ul>
      ) : <p className="muted">Not enough games yet.</p>}
    </div>
  )
}
const BEST = [{ id: 'played', label: 'Most played' }, { id: 'best', label: 'Best' }] as const
function Teammates({ c, onPick }: { c: ChampionPage; onPick(name: string, role: Role): void }) {
  const [order, setOrder] = useState<(typeof BEST)[number]['id']>('played')
  return (
    <section className="card">
      <header><h3 title="Emerald and above">Played with</h3><Segments label="Order" options={BEST} value={order} onChange={setOrder} /></header>
      <div className="columns mates">{ROLE_OPTIONS.filter((o) => o.id !== c.role).map((o) => <Mates key={o.id} c={c} other={o.id} best={order === 'best'} onPick={onPick} />)}</div>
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

const SECTIONS = [['top', 'Overview'], ['build', 'Build'], ['matchups', 'Matchups'], ['mates', 'Teammates'], ['trends', 'Trends'], ['options', 'Items and runes'], ['ladder', 'One-tricks'], ['abilities', 'Abilities']] as const

const TAKES_OVER = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const

/** Links to the page's sections that stay at the top while it scrolls. The one being read is marked. */
function Sections({ of }: { of: string }) {
  const bar = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState('')
  const [here, setHere] = useState('top')
  // The section just asked for, until the reader scrolls on their own. It stays marked, since two sections can sit side by side,
  // and the page follows it for a moment because tables that load on the way push it down.
  const goal = useRef<{ id: string; until: number } | null>(null)
  const jump = (id: string) => (id === 'top' ? bar.current!.closest('main')!.scrollTo({ top: 0, behavior: 'smooth' }) : document.getElementById(`s-${id}`)?.scrollIntoView({ behavior: 'smooth' }))
  useEffect(() => {
    const view = bar.current?.closest('main')
    if (!view) return
    const look = () => {
      const line = bar.current!.getBoundingClientRect().bottom + 24
      const found = SECTIONS.flatMap(([id]) => { const box = document.getElementById(`s-${id}`)?.getBoundingClientRect(); return box?.height ? [{ id, top: box.top }] : [] })
      setShown(found.map((s) => s.id).join())
      const end = view.scrollTop + view.clientHeight >= view.scrollHeight - 2 && view.scrollTop > 0
      // Sections side by side start at the same height, so a later one only wins by starting lower.
      setHere(goal.current ? goal.current.id : end ? found.at(-1)?.id ?? 'top' : found.reduce((at, s) => (s.top <= line && s.top > at.top ? s : at), { id: 'top', top: -Infinity }).id)
    }
    look()
    view.addEventListener('scroll', look, { passive: true })
    const sized = new ResizeObserver(() => { look(); if (goal.current && Date.now() < goal.current.until) jump(goal.current.id) })
    const mine = () => { goal.current = null }
    for (const e of TAKES_OVER) view.addEventListener(e, mine, { passive: true })
    sized.observe(view.firstElementChild!)
    return () => { view.removeEventListener('scroll', look); for (const e of TAKES_OVER) view.removeEventListener(e, mine); sized.disconnect() }
  }, [of])
  // Only the bar itself moves here: scrollIntoView would cut short the page's own scroll to a section.
  useEffect(() => { const on = bar.current?.querySelector<HTMLElement>('.on'); if (on) bar.current!.scrollTo({ left: on.offsetLeft - (bar.current!.clientWidth - on.offsetWidth) / 2 }) }, [here, shown])
  return (
    <div className="sections" role="navigation" aria-label="On this page" ref={bar}>
      {SECTIONS.filter(([id]) => shown.split(',').includes(id)).map(([id, label]) => <button key={id} className={id === here ? 'on' : ''} aria-current={id === here || undefined} onClick={() => { goal.current = { id, until: Date.now() + 4000 }; setHere(id); jump(id) }}>{label}</button>)}
    </div>
  )
}

function Detail({ view, all, go, ask, profile, top }: { view: View; all: ChampionRow[]; go(v: View): void; ask(text: string, v: View): void; profile: Profile | null; /** Shown in place of the way back to all champions. */ top?: ReactNode }) {
  const name = view.champion!
  const [enemy, setEnemy] = useState('')
  const [sort, setSort] = useState<'picked' | 'winning'>('picked')
  const [rank, setRank] = useState<RankGroup>(() => RANKS.find((r) => r === localStorage.getItem('rank')) ?? 'emerald_plus')
  const { data: c, error, loading, retry } = useLoad(() => window.companion.championPage(name, view.role, rank), `${name}|${view.role ?? ''}|${rank}`)
  const you = profile?.champions.find((x) => x.name === name)
  const back = top ?? <button className="quiet" onClick={() => go({ tab: 'champions' })}><Icon name="back" />All champions</button>
  if (error) return <div className="page">{back}<Failed error={error} retry={retry} /></div>
  if (!c) return <div className="page">{back}<p className="muted">Loading {name}…</p></div>
  // Every role is offered: the ones the champion is really played in first, biggest share first.
  const known = [...new Set([...c.split.map((s) => s.role), ...c.roles])]
  const roles = [...known, ...ROLES.filter((r) => !known.includes(r))]
  const at = (r: Role) => c.split.find((x) => x.role === r)
  const rate = (r: Role) => { const s = at(r); return s ? <span className={tone(s.winRate)}>{pct(s.winRate)}</span> : null }
  const told = (r: Role) => { const s = at(r); return s ? `${ROLE[r]}: ${pct(s.winRate)} win rate, ${pct(s.share, 0)} of ${c.champion.name}’s games` : `${ROLE[r]}: rarely played` }
  return (
    <div className={`page ${loading ? 'old' : ''}`}>
      <div>{back}</div>
      <header className="who" id="s-top"><img src={c.champion.icon} alt="" width={80} height={80} /><div><h1>{c.champion.name}</h1>
        {roles.length > 1 ? <Segments label="Role" options={roles.map((id) => ({ ...ROLE_OPTIONS.find((o) => o.id === id)!, label: <><span className="sr">{ROLE[id]} </span>{rate(id)}</>, title: told(id) }))} value={c.role} onChange={(role) => { setEnemy(''); go({ tab: 'champions', champion: name, role }) }} /> : <p className="muted">{ROLE[c.role]} {rate(c.role)}</p>}</div>
        <Menu className="rank" label="Rank" value={rank} onChange={(r) => { localStorage.setItem('rank', r); setRank(r) }} options={RANKS.map((r) => ({ id: r, label: RANK_LABEL[r], icon: r === 'all' ? <span className="no-crest" /> : <Crest tier={r.replace('_plus', '')} size={20} /> }))} />
        <button className="ask" onClick={() => ask(`How do I play ${c.champion.name} ${ROLE[c.role].toLowerCase()}?`, { tab: 'champions', champion: name, role: c.role })}><Icon name="chat" />How do I play {c.champion.name}?</button></header>
      <Sections of={`${c.champion.name}|${c.role}`} />
      {c.stats ? (
        <div className="stats">
          {c.place && <Stat label="Tier" value={<TierMark tier={c.place.tier} />} note={<>#{c.place.rank} of {c.place.of}{rank !== 'emerald_plus' && <> in <Rank group="emerald_plus" /></>} <Moved by={c.place.moved} /></>} />}
          <Stat label="Win rate" value={<span className={tone(c.stats.winRate)}>{pct(c.stats.winRate)}</span>} note={`${count(c.stats.games)} games`} />
          <Stat label="Pick rate" value={pct(c.stats.pickRate)} /><Stat label="Ban rate" value={pct(c.stats.banRate)} /><Stat label="KDA" value={c.stats.kda.toFixed(2)} />
          {you && <Stat label="You" value={`${you.wins}W ${you.games - you.wins}L`} note={`${((you.kills + you.assists) / Math.max(1, you.deaths)).toFixed(1)} KDA · ${you.csPerMinute.toFixed(1)} CS/min`} />}
        </div>
      ) : <p className="muted">{c.champion.name} is rarely played here, so there’s little data for this role.</p>}
      <div className="split" id="s-build">
        <CardView card={c.build} />
        <div className="stack" id="s-matchups">
          <Matchups key={c.role} c={c} onPick={setEnemy} />
          <Lengths c={c} />
        </div>
      </div>
      <div id="s-mates"><Teammates c={c} onPick={(champion, role) => go({ tab: 'champions', champion, role })} /></div>
      <div id="s-trends"><Trends c={c} /></div>
      <Versus c={c} all={all} enemy={enemy} onEnemy={setEnemy} />
      <div id="s-options"><Deep c={c} enemy={enemy} sort={sort} onSort={setSort} /></div>
      <div id="s-ladder"><Ladder c={c} home={profile?.region ?? null} /></div>
      <section className="card" id="s-abilities"><header><h3>Abilities</h3></header>
        <ul className="abilities">{c.abilities.map((a) => <AbilityRow key={a.key} a={a} />)}</ul></section>
    </div>
  )
}

/** One champion's whole page, shown inside another page. Changing role stays here; picking another champion leaves. */
export function ChampionOverview({ name, role: first, top, go, ask, profile }: { name: string; role?: Role; top: ReactNode; go(v: View): void; ask(text: string, v: View): void; profile: Profile | null }) {
  const { data } = useLoad(() => window.companion.champions(), 'all')
  const [role, setRole] = useState(first)
  return <Detail view={{ tab: 'champions', champion: name, role }} all={data ?? []} top={top} ask={ask} profile={profile} go={(v) => (v.champion === name ? setRole(v.role) : go(v))} />
}

export function Champions({ view, go, ask, profile }: { view: View; go(v: View): void; ask(text: string, v: View): void; profile: Profile | null }) {
  const { data, error, retry } = useLoad(() => window.companion.champions(), 'all')
  if (view.champion) return <Detail key={view.champion} view={view} all={data ?? []} go={go} ask={ask} profile={profile} />
  if (error) return <Page title="Champions"><Failed error={error} retry={retry} /></Page>
  if (!data) return <Page title="Champions"><p className="muted">Loading champions…</p></Page>
  return <Grid all={data} go={go} />
}
