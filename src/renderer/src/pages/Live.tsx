import { useEffect, useState } from 'react'
import { type Augment, type ChampSelect, type ChampionRow, type GameState, LIVE_QUESTIONS, type PlayerState, type Profile, type TeamState, type View } from '../../../shared/types'
import { CardView, clock, count, Img, Kda, ROLE, RoleIcon } from '../cards/CardView'
import { Draft } from './Draft'
import { Rich } from '../Rich'
import { Empty, Failed, Page, Segments, useLoad } from '../ui'
import { ChampionOverview } from './Champions'

const OFFERS = 4

const Side = ({ t, title, you, icons }: { t: TeamState; title: string; you?: string; icons: Map<string, ChampionRow> }) => (
  <section className="card scroll-x">
    <header><h3>{title}</h3><span className="side">{count(t.itemGold)} item gold</span></header>
    <table><thead><tr><th>Champion</th><th>Level</th><th>K/D/A</th><th>CS</th><th>Item gold</th></tr></thead>
      <tbody>{t.players.map((p) => {
        const icon = icons.get(p.champion)
        return (
          <tr key={p.champion} className={p.champion === you ? 'you' : ''}>
            <td><span className="champ">{icon && <Img of={icon} size={32} />}<span className="two"><b>{p.champion}</b><span className="muted">{p.respawnIn > 0 ? `Dead, back in ${Math.ceil(p.respawnIn)}s` : p.role && <span className="role-tag"><RoleIcon role={p.role} size={13} />{ROLE[p.role]}</span>}</span></span></span></td>
            <td>{p.level}</td><td><Kda of={p} /></td><td>{p.cs}</td><td>{count(p.itemGold)}</td>
          </tr>
        )
      })}</tbody></table>
  </section>
)

/** Arena teams. Two players can have the same champion, so rows go by place, and you come first on your own team. */
const Trio = ({ players, title, mine = false, note, icons }: { players: PlayerState[]; title: string; mine?: boolean; note?: string; icons: Map<string, ChampionRow> }) => (
  <section className="card scroll-x">
    <header><h3>{title}</h3>{note && <span className="side">{note}</span>}</header>
    <table><thead><tr><th>Champion</th><th>Level</th><th>K/D/A</th><th>Item gold</th></tr></thead>
      <tbody>{players.map((p, i) => {
        const icon = icons.get(p.champion)
        return <tr key={i} className={mine && i === 0 ? 'you' : ''}><td><span className="champ">{icon && <Img of={icon} size={32} />}<span className="two"><b>{p.champion}</b><span className="muted">{p.items.join(', ') || 'No items yet'}</span></span></span></td><td>{p.level}</td><td><Kda of={p} /></td><td>{count(p.itemGold)}</td></tr>
      })}</tbody></table>
  </section>
)

/** League doesn't share augments, so you say which are on offer and which you took. */
function Augments({ busy, ask }: { busy: boolean; ask(text: string): void }) {
  const { data, error, retry } = useLoad(() => window.companion.augments(), 'augments')
  const [query, setQuery] = useState('')
  const [offered, setOffered] = useState<string[]>([])
  const [mine, setMine] = useState<string[]>([])
  useEffect(() => { void window.companion.myAugments().then(setMine) }, [])
  const save = (names: string[]) => { setMine(names); void window.companion.setMyAugments(names) }
  const by = new Map((data ?? []).map((a) => [a.name, a]))
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const q = plain(query)
  const found = q ? (data ?? []).filter((a) => plain(a.name).includes(q) && !offered.includes(a.name) && !mine.includes(a.name)).sort((a, b) => Number(plain(b.name).startsWith(q)) - Number(plain(a.name).startsWith(q))).slice(0, 5) : []
  const offer = (a: Augment) => { setOffered((o) => [...o, a.name].slice(-OFFERS)); setQuery('') }
  const take = (name: string) => { save([...mine, name]); setOffered([]) }
  return (
    <section className="card augments">
      <header><h3>Augments</h3></header>
      {error ? <Failed error="Couldn’t load the augments." retry={retry} /> : <>
        <input className="find" type="search" value={query} placeholder="Add the augments you’re offered" aria-label="Find an augment" onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) offer(found[0]) }} />
        {found.length > 0 && <ul className="lines">{found.map((a) => <li key={a.name}><button onClick={() => offer(a)}><Img of={a} size={28} /><b>{a.name}</b><span className="muted end">{a.rarity}</span></button></li>)}</ul>}
        {q && data && !found.length && <p className="muted">No augment by that name.</p>}
        {offered.map((n) => { const a = by.get(n); return a && (
          <div className="offer" key={n}><Img of={a} size={36} /><div><b>{n}</b> <span className="muted">{a.rarity}</span><p><Rich text={a.text} /></p></div><span className="offer-do"><button onClick={() => take(n)}>I took this</button><button className="quiet" onClick={() => setOffered(offered.filter((x) => x !== n))}>Remove</button></span></div>
        ) })}
        {offered.length > 1 && <button className="primary" disabled={busy} onClick={() => ask(`I'm offered these augments: ${offered.join(', ')}. Which fits me best?`)}>Compare these</button>}
        {mine.length > 0 && <div className="mine-augments"><span className="label">Yours</span>{mine.map((n) => { const a = by.get(n); return <button key={n} title={`${a?.text ?? n}\nClick to remove`} aria-label={`Remove ${n}`} onClick={() => save(mine.filter((x) => x !== n))}>{a && <Img of={a} size={20} />}{n}</button> })}</div>}
      </>}
    </section>
  )
}

function ArenaGame({ g, icons, busy, ask }: { g: GameState & { arena: NonNullable<GameState['arena']> }; icons: Map<string, ChampionRow>; busy: boolean; ask(text: string): void }) {
  const missing = Math.max(0, (g.arena.teamSize ?? 0) - g.yours.players.length)
  return (
    <Page title="Arena" side={<span className="live-clock"><i className="dot" />{clock(g.time)}</span>}>
      <p className="pickers">{LIVE_QUESTIONS.arena.map(([, q]) => <button key={q} disabled={busy} onClick={() => ask(q)}>{q}</button>)}</p>
      <div className="columns two-up">
        <Trio mine players={g.yours.players} title="Your team" note={missing ? 'Teammates show after a shared kill' : undefined} icons={icons} />
        <Augments busy={busy} ask={ask} />
      </div>
      <div className="columns two-up">{g.arena.teams.map((t, i) => <Trio key={i} players={t} title={`Team ${i + 1}`} icons={icons} />)}{g.arena.unplaced.length > 0 && <Trio players={g.arena.unplaced} title="Team not known yet" icons={icons} />}</div>
    </Page>
  )
}

export function Live({ game: g, draft, rulesPatch, busy, ask, go, profile }: { game: GameState | null; draft: ChampSelect | null; rulesPatch: string; busy: boolean; ask(text: string, v: View): void; go(v: View): void; profile: Profile | null }) {
  // Hovering a champion shows its build beside the draft. Locking it in opens its whole page in a tab of its own.
  const mine = draft?.locked && draft.you ? draft.you.name : null
  const [tab, setTab] = useState<'draft' | 'pick'>('draft')
  useEffect(() => { setTab(mine ? 'pick' : 'draft') }, [mine])
  const { data } = useLoad(() => window.companion.champions(), 'all')
  const icons = new Map((data ?? []).map((c) => [c.name, c]))
  if (g?.arena) return <ArenaGame g={{ ...g, arena: g.arena }} icons={icons} busy={busy} ask={(q) => ask(q, { tab: 'live' })} />
  if (g) return (
    <Page title="Live game" side={<span className="live-clock"><i className="dot" />{clock(g.time)}</span>}>
      <p className="pickers">{LIVE_QUESTIONS.rift.slice(1).map(([, q]) => <button key={q} disabled={busy} onClick={() => ask(q, { tab: 'live' })}>{q}</button>)}</p>
      {g.objectives.length > 0 && <div className="stats">{g.objectives.map((o) => <div className="stat" key={o.name}><span className="label">{o.name}</span><strong>{o.up ? 'Up' : clock(Math.max(0, o.at - g.time))}</strong></div>)}</div>}
      <div className="columns two-up"><Side t={g.yours} title="Your team" you={g.you.champion} icons={icons} /><Side t={g.enemy} title="Enemy team" icons={icons} /></div>
      <div className="columns two-up">
        <CardView card={{ type: 'game', time: g.time, yours: g.yours, enemy: g.enemy }} />
        {g.worth && <CardView card={{ type: 'worth', time: g.time, champion: g.you.champion, worth: g.worth, itemGold: g.you.itemGold, unspent: g.unspent, rulesPatch }} />}
      </div>
    </Page>
  )
  const tabs = mine && <Segments label="Champ select" value={tab} onChange={setTab} options={[{ id: 'draft', label: 'Draft' }, { id: 'pick', label: `${mine} overview` }]} />
  if (draft && mine && tab === 'pick') return <ChampionOverview key={mine} name={mine} role={draft.role ?? undefined} top={tabs} go={go} ask={ask} profile={profile} />
  if (draft) return <Page title="Champ select" side={tabs}><Draft c={draft} /></Page>
  return (
    <Page title="Live game">
      <Empty title="You’re not in a game">This page opens by itself in champ select. Use Borderless to see the overlay in game.</Empty>
    </Page>
  )
}
