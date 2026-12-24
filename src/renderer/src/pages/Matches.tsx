import { useState } from 'react'
import type { Profile, View } from '../../../shared/types'
import { Img, pct } from '../cards/CardView'
import { Empty, Page, Segments } from '../ui'
import { GameList, one, ratio } from './games'

type Filter = 'all' | 'ranked' | 'other'
const FILTERS: { id: Filter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'ranked', label: 'Ranked' }, { id: 'other', label: 'Other' }]

export function Matches({ profile: p, view, go, ask, onLink }: { profile: Profile | null; view: View; go(v: View): void; ask(text: string, v: View): void; onLink(): void }) {
  const [filter, setFilter] = useState<Filter>('all')
  const games = (p?.games ?? []).filter((g) => filter === 'all' || g.ranked === (filter === 'ranked'))
  return (
    <Page title="Matches" side={!!p?.games.length && <Segments label="Which games" options={FILTERS} value={filter} onChange={setFilter} />}>
      {!p?.games.length && <Empty title={p?.link?.checking ? 'Getting your latest games…' : 'No games saved yet'} action={!p?.link && <button className="primary" onClick={onLink}>Link Riot account</button>}>{p?.link ? 'OP.GG hasn’t collected any recent games for you. Finish a game with the League client open and it appears here.' : 'Link your Riot ID to bring in your recent games, or finish one with the League client open. Practice Tool and custom games are left out.'}</Empty>}
      {p && filter === 'all' && p.champions.length > 1 && (
        <div className="played">{p.champions.slice(0, 6).map((c) => (
          <button key={c.name} onClick={() => go({ tab: 'champions', champion: c.name })}><Img of={c} size={40} /><span className="two"><b>{c.name}</b><span className="muted">{c.wins}W {c.games - c.wins}L{c.games >= 5 && ` · ${pct(c.wins / c.games, 0)}`}</span><span className="muted">{ratio(c)} KDA · {one(c.csPerMinute)} CS/min</span></span></button>
        ))}</div>
      )}
      {!!p?.games.length && !games.length && <p className="muted">No {filter === 'ranked' ? 'ranked' : 'other'} games saved yet.</p>}
      <GameList key={filter} games={games} open={view.game} onOpen={(game) => go({ tab: 'matches', game })} onAsk={(text, game) => ask(text, { tab: 'matches', game })} />
      {!!p?.games.length && <p className="muted">{p.link ? 'OP.GG and Riot’s client only list' : 'Riot’s client only lists'} your latest games, so the app saves each one it sees. {p.games.length} saved so far.</p>}
    </Page>
  )
}
