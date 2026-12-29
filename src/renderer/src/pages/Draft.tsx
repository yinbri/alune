import type { ChampSelect, Icon, Role, Seat, View } from '../../../shared/types'
import { CardView, count, Img, pct, ROLE, RoleIcon, TierMark, tone } from '../cards/CardView'
import { useLoad } from '../ui'

const api = window.companion

type Open = (name: string, role?: Role | null) => void

/** A champion's icon. Clicking it opens their page. */
const Champ = ({ of, size, role, open }: { of: Icon; size: number; role?: Role | null; open: Open }) => (
  <button className="champ-link" aria-label={`Open ${of.name}'s page`} onClick={() => open(of.name, role)}><Img of={of} size={size} /></button>
)

/** The picks an enemy does worst against, with how often those picks win. */
function Counters({ name, role, open }: { name: string; role: Role; open: Open }) {
  const { data, error } = useLoad(() => api.counterPicks(name, role), `${name}|${role}`)
  return (
    <span className="counter-list" aria-label={`Counters to ${name}`}>
      {data?.slice(0, 3).map((c) => <span key={c.name} title={`${c.name} wins ${pct(1 - c.winRate, 0)} into ${name} (${count(c.games)} games)`}><Champ of={c} size={28} role={role} open={open} /><b className={tone(1 - c.winRate)}>{pct(1 - c.winRate, 0)}</b></span>)}
      {(error || data?.length === 0) && <span className="muted">No counters yet</span>}
    </span>
  )
}

/** One seat. `name` replaces the plain champion name, for seats where the name is a button. */
const Face = ({ s, empty, open, name }: { s: Seat; empty: string; open: Open; name?: React.ReactNode }) => (
  <div className="seat-face">
    <span className="seat-top"><span className="label">{s.role && <span className="role-tag"><RoleIcon role={s.role} />{ROLE[s.role]}</span>}</span>{s.rate && <TierMark tier={s.rate.tier} />}</span>
    {s.champion ? <Champ of={s.champion} size={56} role={s.role} open={open} /> : <i className="no-pick" />}
    {name ?? <b>{s.champion?.name ?? empty}</b>}
    <span className={`seat-rate ${s.rate ? tone(s.rate.winRate) : ''}`}>{s.rate ? pct(s.rate.winRate) : '–'}</span>
  </div>
)

export function Draft({ c, go }: { c: ChampSelect; go(v: View): void }) {
  const open: Open = (champion, role) => go({ tab: 'champions', champion, ...(role && { role }) })
  const build = c.cards.filter((x) => x.type === 'build')
  const rest = c.cards.filter((x) => x.type !== 'build')
  return (
    <div className={`draft ${build.length ? 'with-build' : ''}`}>
      <div className="stack">
        <section className="stack" aria-label="Your team"><h2>Your team</h2>
          <ul className="seats">{c.team.map((s, i) => <li key={i} className={`seat ${s.you ? 'you' : ''}`}><Face s={s} empty="Picking" open={open} /></li>)}</ul></section>
        {c.foes.length > 0 && <section className="stack" aria-label="Enemy team"><h2>Enemy team</h2>
          <ul className="seats">{c.foes.map((s, i) => {
            const { champion, role } = s
            const lane = !!champion && champion.name === c.opponent
            return (
              <li key={i} className={`seat ${lane ? 'lane' : ''}`}>
                <Face s={s} empty="Hidden" open={open} name={champion && <button className="set-lane" aria-pressed={lane} disabled={!c.role} onClick={() => void api.chooseOpponent(champion.name)} title={lane ? (c.guessed ? 'Probably your lane opponent' : 'Your lane opponent') : `Set ${champion.name} as your lane opponent`}><b>{champion.name}</b></button>} />
                {champion && role && <Counters name={champion.name} role={role} open={open} />}
              </li>
            )
          })}</ul></section>}
        {!!c.bans?.length && <p className="bans" aria-label="Banned champions"><span className="label">Banned</span>{c.bans.map((b) => <Champ key={b.name} of={b} size={26} open={open} />)}</p>}
        {!c.role && <p className="muted">No role assigned in this queue.</p>}
        {c.error && <p className="error" role="alert">{c.error}</p>}
        {rest.map((card, i) => <CardView key={i} card={card} />)}
      </div>
      {build.length > 0 && <aside className="stack dock-build" aria-label="Your build">{build.map((card, i) => <CardView key={i} card={card} />)}</aside>}
    </div>
  )
}
