import type { ReactNode } from 'react'
import { tagsFor } from '../../../shared/tags'
import type { Arena, ChampSelect, GameState, Profile, View } from '../../../shared/types'
import { clock, count, Crest, Img, Kda, pct, WinBar } from '../cards/CardView'
import { rankName } from '../Account'
import { LEGAL } from '../legal'
import { RulesPanel } from '../Panels'
import { Empty, Failed, ROLE_OPTIONS, Segments, Stat, useLoad, useRole } from '../ui'
import { ago, one, ratio } from './games'

function Strongest({ go }: { go(v: View): void }) {
  const [role, setRole] = useRole()
  const { data, error, retry } = useLoad(() => window.companion.tierList(role), role)
  return (
    <section className="card">
      <header><h3>Strongest picks</h3><button className="quiet" onClick={() => go({ tab: 'tiers', role })}>Full list</button></header>
      <Segments label="Role" options={ROLE_OPTIONS} value={role} onChange={setRole} />
      {error ? <Failed error={error} retry={retry} /> : (
        <ul className="lines">{(data?.rows ?? []).slice(0, 5).map((r) => (
          <li key={r.name}><button onClick={() => go({ tab: 'champions', champion: r.name, role })}><Img of={r} size={32} /><b>{r.name}</b><span className="rate"><span>{pct(r.winRate)}</span><WinBar rate={r} label={r.name} /></span></button></li>
        ))}</ul>
      )}
    </section>
  )
}

export function Home({ ask, profile: p, game, draft, arena, ready, go, onLink }: { ask: ReactNode; profile: Profile | null; game: GameState | null; draft: ChampSelect | null; arena: Arena | null; ready: boolean; go(v: View): void; onLink(): void }) {
  const counted = p?.games.filter((g) => g.result !== 'remake').slice(0, 20) ?? []
  const wins = counted.filter((g) => g.result === 'win').length
  const sum = counted.reduce((a, g) => ({ kills: a.kills + g.kills, deaths: a.deaths + g.deaths, assists: a.assists + g.assists, cs: a.cs + g.cs, time: a.time + g.duration }), { kills: 0, deaths: 0, assists: 0, cs: 0, time: 0 })
  const tags = p ? tagsFor(p.games, p.champions) : []
  return (
    <div className="page">
      {ask}
      {p && (
        <header className="who"><img src={p.icon} alt="" width={64} height={64} /><div><h2>{p.name} <span className="muted">#{p.tag}</span></h2>{tags.length > 0 && <ul className="tags" aria-label="How you’ve been playing">{tags.map((t) => <li key={t.text} className={t.tone} title={t.why}>{t.text}</li>)}</ul>}</div></header>
      )}
      <RulesPanel ready={ready} />
      {(game || draft) && (
        <button className="banner" onClick={() => go({ tab: 'live' })}><i className="dot" /><b>{game ? `In game as ${game.you.champion}` : 'In champ select'}</b><span className="muted">{game ? clock(game.time) : (draft?.you?.name ?? 'No pick yet')}</span><span className="banner-go">Open live game</span></button>
      )}
      {arena && <p className={`arena ${arena.open ? 'open' : ''}`}><i className="dot" />{arena.open ? <span><b>{arena.names.join(' and ')}</b> {arena.names.length > 1 ? 'are' : 'is'} open to queue</span> : 'Arena is closed right now'}</p>}
      {!p && <Empty title="Link your Riot account" action={<button className="primary" onClick={onLink}>Link account</button>}>See your rank, champions and recent games here. You only need your Riot ID.</Empty>}
      {p && (
        <div className="stats">
          {(p.ranks.length ? p.ranks : [{ queue: 'Solo/Duo', tier: '', division: '', lp: 0, wins: 0, losses: 0 }]).map((r) => (
            <Stat key={r.queue} label={r.queue} value={<span className="rank-value"><Crest tier={r.tier} size={34} />{rankName(r)}</span>} note={r.tier && <>{r.lp} LP · {r.wins}W {r.losses}L</>} />
          ))}
          {counted.length > 0 && <>
            <Stat label={`Last ${counted.length === 1 ? 'game' : `${counted.length} games`}`} value={`${wins}W ${counted.length - wins}L`} note={counted.length >= 5 && `${pct(wins / counted.length, 0)} win rate`} />
            <Stat label="KDA" value={ratio(sum)} note={`${one(sum.kills / counted.length)} / ${one(sum.deaths / counted.length)} / ${one(sum.assists / counted.length)}`} />
            <Stat label="CS a minute" value={one(sum.cs / (sum.time / 60))} />
          </>}
        </div>
      )}
      <div className="columns">
        {p && <div className="stack">
        <section className="card">
            <header><h3>Recent games</h3>{p.games.length > 0 && <button className="quiet" onClick={() => go({ tab: 'matches' })}>All games</button>}</header>
            {p.games.length ? (
              <ul className="lines">{p.games.slice(0, 6).map((g) => (
                <li key={g.id}><button onClick={() => go({ tab: 'matches', game: g.id })}><Img of={g.champion} size={32} /><b><Kda of={g} /></b><span className="muted">{ago(g.playedAt)}</span><span className="icons recent-items">{g.items.map((x, n) => <Img key={n} of={x} size={22} />)}</span><span className={`badge ${g.result}`}>{g.result === 'win' ? 'Win' : g.result === 'loss' ? 'Loss' : 'Remake'}</span></button></li>
              ))}</ul>
            ) : <p className="muted">{p.link?.checking ? 'Getting your latest games…' : 'Finished games are saved here from now on.'}</p>}
          </section>
        {p.mastery.length > 0 && (
          <section className="card">
            <header><h3>Your champions</h3></header>
            <ul className="lines">{p.mastery.map((m) => {
              const played = p.champions.find((c) => c.name === m.name)
              return <li key={m.name}><button onClick={() => go({ tab: 'champions', champion: m.name })}><Img of={m} size={32} /><b>{m.name}</b><span className="muted">{played ? `${played.wins}W ${played.games - played.wins}L` : `Mastery ${m.level}`}</span><span className="end" title="Mastery points">{count(m.points)}</span></button></li>
            })}</ul>
          </section>
        )}
        </div>}
        <Strongest go={go} />
      </div>
      <p className="muted legal-small">{LEGAL}</p>
    </div>
  )
}
