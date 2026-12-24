import { useEffect, useRef, useState } from 'react'
import { type Icon as Picture, type Profile, type Rate, type Role, ROLES, type TierRow, type View } from '../../../shared/types'
import { count, Img, pct, ROLE, share, TierMark, WinBar } from '../cards/CardView'
import { Icon } from '../icons'
import { Failed, Page, ROLE_OPTIONS, Segments, useLoad, useRole } from '../ui'

type Row = TierRow & { role: Role; place: number }
type Key = 'place' | 'winRate' | 'pickRate' | 'banRate' | 'kda' | 'games'
const COLUMNS: { key: Key; label: string }[] = [{ key: 'place', label: 'Tier' }, { key: 'winRate', label: 'Win rate' }, { key: 'pickRate', label: 'Pick' }, { key: 'banRate', label: 'Ban' }, { key: 'kda', label: 'KDA' }, { key: 'games', label: 'Games' }]
const LOOKS = [{ id: 'table', label: 'Table' }, { id: 'groups', label: 'By tier' }] as const
type Look = (typeof LOOKS)[number]['id']
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}K` : count(n))

/** Places gained or lost since last patch. */
export const Moved = ({ by }: { by: number | undefined }) => (by ? (
  <span className="moved" title={`${by > 0 ? 'Up' : 'Down'} ${Math.abs(by)} since last patch`}><span className={by > 0 ? 'flip' : ''}><Icon name="down" size={10} /></span><span className="sr">{by > 0 ? 'Up' : 'Down'} </span>{Math.abs(by)}</span>
) : null)

const picks = new Map<string, Promise<(Picture & Rate)[]>>()
/** Loaded once the row has stayed on screen for a moment, so OP.GG is only asked about champions you look at. */
function WeakAgainst({ name, role }: { name: string; role: Role }) {
  const box = useRef<HTMLSpanElement>(null)
  const [list, setList] = useState<(Picture & Rate)[]>()
  useEffect(() => {
    let current = true
    let wait: ReturnType<typeof setTimeout> | undefined
    const start = () => {
      watch.disconnect()
      const key = `${name}|${role}`
      const load = picks.get(key) ?? window.companion.counterPicks(name, role)
      picks.set(key, load)
      load.then((l) => { if (current) setList(l) }, () => { picks.delete(key); if (current) setList([]) })
    }
    const watch = new IntersectionObserver((seen) => { clearTimeout(wait); if (seen.at(-1)?.isIntersecting) wait = setTimeout(start, 250) })
    watch.observe(box.current!)
    return () => { current = false; clearTimeout(wait); watch.disconnect() }
  }, [name, role])
  return <span className="icons weak" ref={box}>{list?.map((c) => <img key={c.name} src={c.icon} alt={c.name} title={`${name} wins ${pct(c.winRate, 0)} into ${c.name} (${count(c.games)} games)`} width={26} height={26} />)}{list && !list.length && <span className="muted">–</span>}</span>
}

function Groups({ rows, open }: { rows: Row[]; open(r: Row): void }) {
  return [0, 1, 2, 3, 4, 5].map((tier) => ({ tier, list: rows.filter((r) => r.tier === tier) })).filter((g) => g.list.length).map(({ tier, list }) => (
    <section className="card tier-group" key={tier}>
      <header><h2><TierMark tier={tier} /><span className="sr">Tier {tier === 0 ? 'OP' : tier}</span></h2><span className="muted">{list.length}</span></header>
      <ul>{list.map((r) => <li key={r.name + r.role}><button onClick={() => open(r)} title={`${r.name} ${ROLE[r.role]}: ${pct(r.winRate)} over ${count(r.games)} games`}><Img of={r} size={48} /><span>{r.name}</span><b>{pct(r.winRate)}</b></button></li>)}</ul>
    </section>
  ))
}

export function Tiers({ view, go, profile }: { view: View; go(v: View): void; profile: Profile | null }) {
  const [saved, setSaved] = useRole()
  const role = view.all ? 'all' : view.role ?? saved
  const [look, setLook] = useState<Look>(() => (localStorage.getItem('tiers') === 'groups' ? 'groups' : 'table'))
  const [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: 'place', down: false })
  const [find, setFind] = useState('')
  const { data, error, loading, retry } = useLoad(() => Promise.all((role === 'all' ? ROLES : [role]).map((r) => window.companion.tierList(r))), role)
  // OP.GG's own order breaks ties inside a tier.
  const all = (data ?? []).flatMap((d) => d.rows.map((r, i) => ({ ...r, role: d.role, spot: i })))
    .sort((a, b) => a.tier - b.tier || a.spot - b.spot || b.games - a.games).map((r, i): Row => ({ ...r, place: i + 1 }))
  const rows = all.filter((r) => r.name.toLowerCase().includes(find.trim().toLowerCase())).sort((a, b) => ((a[sort.key] ?? 0) - (b[sort.key] ?? 0)) * (sort.down ? -1 : 1))
  const mixed = (data?.length ?? 0) > 1
  const mine = new Map((profile?.champions ?? []).map((c) => [c.name, c]))
  // Each game has two champions in every role.
  const games = all.reduce((n, r) => n + r.games, 0) / 2 / (data?.length || 1)
  const by = (key: Key) => setSort((s) => ({ key, down: s.key === key ? !s.down : key !== 'place' }))
  const open = (r: Row) => go({ tab: 'champions', champion: r.name, role: r.role })
  const cell = (r: Row, k: Key) => (k === 'place' ? <TierMark tier={r.tier} /> : k === 'winRate' ? <span className="rate"><b>{pct(r.winRate)}</b><WinBar rate={r} label={r.name} /></span>
    : k === 'games' ? short(r.games) : k === 'kda' ? r.kda?.toFixed(1) ?? '–' : share(r[k]))
  return (
    <Page title="Tier list" side={<Segments label="Role" options={[{ id: 'all', label: 'All' }, ...ROLE_OPTIONS]} value={role} onChange={(r) => { if (r === 'all') return go({ tab: 'tiers', all: true }); setSaved(r); go({ tab: 'tiers', role: r }) }} />}>
      <div className="tools"><input className="find" type="search" value={find} placeholder="Find a champion" aria-label="Find a champion" onChange={(e) => setFind(e.target.value)} />
        <Segments label="Layout" options={LOOKS} value={look} onChange={(l) => { localStorage.setItem('tiers', l); setLook(l) }} />
        {data && <p className="muted">Emerald and above · about {short(games)} games this patch</p>}</div>
      {error && <Failed error={error} retry={retry} />}
      {!data && loading && <p className="muted">Loading the tier list…</p>}
      {data && !rows.length && <p className="muted">No champion called “{find}” here.</p>}
      {data && rows.length > 0 && look === 'groups' && <div className={`stack ${loading ? 'old' : ''}`}><Groups rows={rows} open={open} /></div>}
      {data && rows.length > 0 && look === 'table' && (
        <section className={`card ${loading ? 'old' : ''}`}>
          <table className="tiers">
            <thead><tr><th>#</th><th>Champion</th>{mixed && <th>Role</th>}{COLUMNS.map((c) => (
              <th key={c.key} className={c.key} aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : 'none'}><button onClick={() => by(c.key)}>{c.label}<span className={sort.key === c.key ? (sort.down ? '' : 'flip') : 'hidden'}><Icon name="down" size={12} /></span></button></th>
            ))}<th className="counters">Weak against</th>{mine.size > 0 && <th className="yours">You</th>}</tr></thead>
            <tbody>{rows.map((r) => {
              const you = mine.get(r.name)
              return (
                <tr key={r.name + r.role} onClick={() => open(r)}>
                  <td className="place"><span className="muted">{r.place}</span><Moved by={r.moved} /></td>
                  <td><button className="champ" onClick={(e) => { e.stopPropagation(); open(r) }}><Img of={r} size={32} />{r.name}</button></td>
                  {mixed && <td className="muted">{ROLE[r.role]}</td>}
                  {COLUMNS.map((c) => <td key={c.key} className={c.key}>{cell(r, c.key)}</td>)}
                  <td className="counters"><WeakAgainst name={r.name} role={r.role} /></td>
                  {mine.size > 0 && <td className="yours">{you ? `${you.wins}W ${you.games - you.wins}L` : <span className="muted">–</span>}</td>}
                </tr>
              )
            })}</tbody>
          </table>
        </section>
      )}
      {data && <p className="muted">Patch {data[0]?.patch} · {data[0]?.source}. Arrows show places moved in a role since last patch.{mine.size > 0 && ' “You” counts your saved games in every role.'}</p>}
    </Page>
  )
}
