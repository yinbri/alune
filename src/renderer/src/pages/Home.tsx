import type { ReactNode } from 'react'
import { tagsFor } from '../../../shared/tags'
import { type Arena, type ChampSelect, type GameRow, type GameState, type Profile, type Rank, ROLES, type TierRow, type View } from '../../../shared/types'
import { clock, count, Crest, Img, Kda, pct, SMALL_SAMPLE, tone } from '../cards/CardView'
import { rankName } from '../Account'
import { RulesPanel } from '../Panels'
import { Empty, Failed, Stat, useLoad, useRole } from '../ui'
import { ago, one, ratio } from './games'

const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER']
const DIVISIONS = ['IV', 'III', 'II', 'I']
/** The step above a rank, or null from Master up, where LP has no ceiling. */
function next(r: Rank): string | null {
  const t = TIERS.indexOf(r.tier), d = DIVISIONS.indexOf(r.division)
  if (t < 0 || t >= TIERS.length - 1 || d < 0) return null
  return d < 3 ? rankName({ tier: r.tier, division: DIVISIONS[d + 1]! }) : rankName({ tier: TIERS[t + 1]!, division: 'IV' })
}
const kdaOf = (g: GameRow) => (g.kills + g.assists) / Math.max(1, g.deaths)
/** Fewer games than this on a champion says little about how you play it. */
const FEW = 5
/** The you-against-everyone scale runs from 30% to 70%. */
const at = (rate: number) => `${Math.min(100, Math.max(0, ((rate - 0.3) / 0.4) * 100))}%`

/** Name, rank and how far the next division is, in one row. */
function Band({ p }: { p: Profile }) {
  const tags = tagsFor(p.games, p.champions)
  const [main, ...rest] = p.ranks
  const up = main && next(main)
  return (
    <header className="band">
      <img src={p.icon} alt="" width={64} height={64} />
      <div className="band-name"><h2>{p.name} <span className="muted">#{p.tag}</span></h2>{tags.length > 0 && <ul className="tags" aria-label="How you’ve been playing">{tags.map((t) => <li key={t.text} className={t.tone} title={t.why}>{t.text}</li>)}</ul>}</div>
      <div className="band-rank">
        <span className="rank-value"><Crest tier={main?.tier ?? ''} size={30} /><b>{main ? rankName(main) : 'Unranked'}</b>{main && <span className="muted">{main.queue}</span>}</span>
        {main?.tier && up && <div className="lp" role="img" aria-label={`${main.lp} of 100 LP`}><i style={{ width: `${Math.min(100, Math.max(0, main.lp))}%` }} /></div>}
        {main?.tier && <span className="muted">{main.lp} LP{up && main.lp < 100 && ` · ${100 - main.lp} to ${up}`}{rest.filter((r) => r.tier).map((r) => ` · ${r.queue} ${rankName(r)} ${r.lp} LP`)}</span>}
      </div>
    </header>
  )
}

/** The last games as bars: wins rise, losses fall, taller for a higher KDA. */
function Pulse({ games, go }: { games: GameRow[]; go(v: View): void }) {
  if (games.length < 3) return null
  const top = Math.max(...games.map(kdaOf), 1)
  const run = games.findIndex((g) => g.result !== games[0]!.result)
  const streak = run < 0 ? games.length : run
  return (
    <div className="pulse">
      <div className="pulse-bars">{[...games].reverse().map((g) => (
        <button key={g.id} className={g.result} onClick={() => go({ tab: 'matches', game: g.id })} title={`${g.champion.name}: ${g.kills} / ${g.deaths} / ${g.assists}, ${g.result === 'win' ? 'won' : 'lost'} ${ago(g.playedAt)}`} aria-label={`${g.champion.name}, ${g.result === 'win' ? 'won' : 'lost'}, ${g.kills} / ${g.deaths} / ${g.assists}`}>
          <i style={{ height: `${Math.round(22 + (kdaOf(g) / top) * 78)}%` }} />
        </button>
      ))}</div>
      <p className="muted"><span>Oldest</span>{streak >= 2 && <b className={games[0]!.result === 'win' ? 'good' : 'bad'}>{streak} {games[0]!.result === 'win' ? 'wins' : 'losses'} in a row</b>}<span>Newest</span></p>
    </div>
  )
}

/** Your own champions, each set against what everyone gets on it. */
function Yours({ p, go }: { p: Profile; go(v: View): void }) {
  const [role] = useRole()
  const { data, error, retry } = useLoad(() => Promise.all(ROLES.map((r) => window.companion.tierList(r).then((t) => ({ role: r, rows: t.rows })))), 'all')
  // Everyone's numbers for a champion, from the role it's played in most.
  const usual = (name: string) => (data ?? []).flatMap((l) => l.rows.filter((x) => x.name === name).map((x) => ({ ...x, role: l.role }))).sort((x, y) => y.games - x.games)[0]
  const mine = [...p.champions].sort((x, y) => y.games - x.games).slice(0, 5)
  const idea = (data?.find((l) => l.role === role)?.rows ?? []).find((r: TierRow) => (p.champions.find((c) => c.name === r.name)?.games ?? 0) < 3)
  return (
    <section className="card">
      <header><h3>Your champions</h3><button className="quiet" onClick={() => go({ tab: 'tiers', role })}>Tier list</button></header>
      {error ? <Failed error={error} retry={retry} /> : (
        <ul className="lines yours">
          {mine.length > 0 && <li className="yours-head muted" aria-hidden="true"><span /><span /><span className="scale"><span>30%</span><span>50%</span><span>70%</span></span><span>You</span></li>}
          {mine.map((c) => {
            const all = usual(c.name), rate = c.wins / c.games, few = c.games < FEW
            const color = few || !all ? 'muted' : rate >= all.winRate ? 'good' : 'bad'
            return (
              <li key={c.name}><button onClick={() => go({ tab: 'champions', champion: c.name, role: all?.role })} title={all ? `You win ${pct(rate)} over ${c.games} games. Everyone wins ${pct(all.winRate)}.` : undefined}>
                <Img of={c} size={32} /><span className="two"><b>{c.name}</b><span className="muted">{c.wins}W {c.games - c.wins}L{few && <> · <em className="small-sample">small sample</em></>}</span></span>
                <span className={`versus-line ${color}`} aria-hidden="true"><i className="mid" />{all && <><i className="gap" style={{ left: at(Math.min(rate, all.winRate)), width: `calc(${at(Math.max(rate, all.winRate))} - ${at(Math.min(rate, all.winRate))})` }} /><i className="all" style={{ left: at(all.winRate) }} /></>}<i className="you" style={{ left: at(rate) }} /></span>
                <span className="end two"><b className={color}>{pct(rate)}</b><span className="muted">{all ? pct(all.winRate) : '–'}</span></span>
              </button></li>
            )
          })}
          {!mine.length && p.mastery.map((m) => <li key={m.name}><button onClick={() => go({ tab: 'champions', champion: m.name })}><Img of={m} size={32} /><b>{m.name}</b><span className="muted">Mastery {m.level}</span><span className="end" title="Mastery points">{count(m.points)}</span></button></li>)}
          {idea && idea.games >= SMALL_SAMPLE && <li className="try"><button onClick={() => go({ tab: 'champions', champion: idea.name, role })}><Img of={idea} size={32} /><span className="two"><b>Try {idea.name}</b><span className="muted">Strongest pick you rarely play</span></span><span className="end two"><b className={tone(idea.winRate)}>{pct(idea.winRate)}</b><span className="muted">everyone</span></span></button></li>}
        </ul>
      )}
      {mine.length > 0 && !error && <p className="muted yours-key">Large dot is you. Small dot and the lower number are everyone on that champion.</p>}
    </section>
  )
}

export function Home({ ask, profile: p, game, draft, arena, ready, go, onLink }: { ask: ReactNode; profile: Profile | null; game: GameState | null; draft: ChampSelect | null; arena: Arena | null; ready: boolean; go(v: View): void; onLink(): void }) {
  const counted = p?.games.filter((g) => g.result !== 'remake').slice(0, 20) ?? []
  const wins = counted.filter((g) => g.result === 'win').length
  const sum = counted.reduce((a, g) => ({ kills: a.kills + g.kills, deaths: a.deaths + g.deaths, assists: a.assists + g.assists, cs: a.cs + g.cs, time: a.time + g.duration }), { kills: 0, deaths: 0, assists: 0, cs: 0, time: 0 })
  const season = p?.ranks.find((r) => r.tier && r.wins + r.losses > 0)
  return (
    <div className="page home">
      {(game || draft) && (
        <button className="banner" onClick={() => go({ tab: 'live' })}><i className="dot" />
          <b>{game ? `In game as ${game.you.champion}` : draft?.you ? `Champ select: ${draft.you.name}${draft.opponent ? ` into ${draft.opponent}` : ''}` : 'In champ select'}</b>
          <span className="muted">{game ? clock(game.time) : draft?.you ? (draft.guessed && draft.opponent ? 'Opponent is a guess' : '') : 'No pick yet'}</span><span className="banner-go">Open live game</span></button>
      )}
      {ask}
      <RulesPanel ready={ready} />
      {arena && <p className={`arena ${arena.open ? 'open' : ''}`}><i className="dot" />{arena.open ? <span><b>{arena.names.join(' and ')}</b> {arena.names.length > 1 ? 'are' : 'is'} open to queue</span> : 'Arena is closed right now'}</p>}
      {!p && <Empty title="Link your Riot account" action={<button className="primary" onClick={onLink}>Link account</button>}>See your rank, champions and recent games here. You only need your Riot ID.</Empty>}
      {p && <Band p={p} />}
      {p && counted.length > 0 && (
        <div className="stats">
          <Stat label={`Last ${counted.length === 1 ? 'game' : `${counted.length} games`}`} value={`${wins}W ${counted.length - wins}L`} note={counted.length >= 5 && <span className={tone(wins / counted.length)}>{pct(wins / counted.length, 0)} win rate</span>} />
          <Stat label="KDA" value={ratio(sum)} note={`${one(sum.kills / counted.length)} / ${one(sum.deaths / counted.length)} / ${one(sum.assists / counted.length)}`} />
          <Stat label="CS a minute" value={one(sum.cs / (sum.time / 60))} />
          {season && <Stat label="Season" value={`${season.wins}W ${season.losses}L`} note={<span className={tone(season.wins / (season.wins + season.losses))}>{pct(season.wins / (season.wins + season.losses))} win rate</span>} />}
        </div>
      )}
      {p && (
        <div className="columns">
          <section className="card">
            <header><h3>Recent games</h3>{p.games.length > 0 && <button className="quiet" onClick={() => go({ tab: 'matches' })}>All games</button>}</header>
            <Pulse games={counted} go={go} />
            {p.games.length ? (
              <ul className="lines">{p.games.slice(0, 5).map((g) => (
                <li key={g.id}><button onClick={() => go({ tab: 'matches', game: g.id })}><Img of={g.champion} size={32} /><b><Kda of={g} /></b><span className="muted">{ago(g.playedAt)}</span><span className="icons recent-items">{g.items.map((x, n) => <Img key={n} of={x} size={22} />)}</span><span className={`badge ${g.result}`}>{g.result === 'win' ? 'Win' : g.result === 'loss' ? 'Loss' : 'Remake'}</span></button></li>
              ))}</ul>
            ) : <p className="muted">{p.link?.checking ? 'Getting your latest games…' : 'Finished games are saved here from now on.'}</p>}
          </section>
          {(p.champions.length > 0 || p.mastery.length > 0) && <Yours p={p} go={go} />}
        </div>
      )}
    </div>
  )
}
