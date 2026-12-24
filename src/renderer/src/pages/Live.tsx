import type { ChampSelect, ChampionRow, GameState, TeamState, View } from '../../../shared/types'
import { CardView, clock, count, Img, ROLE } from '../cards/CardView'
import { ChampSelectPanel } from '../Panels'
import { Empty, Page, useLoad } from '../ui'

const QUESTIONS = ['What should I buy next?', 'Can we fight right now?', "What's our plan for the next minute?"]

const Side = ({ t, title, you, icons }: { t: TeamState; title: string; you?: string; icons: Map<string, ChampionRow> }) => (
  <section className="card scroll-x">
    <header><h3>{title}</h3><span className="side">{count(t.itemGold)} item gold</span></header>
    <table><thead><tr><th>Champion</th><th>Level</th><th>K/D/A</th><th>CS</th><th>Item gold</th></tr></thead>
      <tbody>{t.players.map((p) => {
        const icon = icons.get(p.champion)
        return (
          <tr key={p.champion} className={p.champion === you ? 'you' : ''}>
            <td><span className="champ">{icon && <Img of={icon} size={32} />}<span className="two"><b>{p.champion}</b><span className="muted">{p.respawnIn > 0 ? `Dead, back in ${Math.ceil(p.respawnIn)}s` : p.role && ROLE[p.role]}</span></span></span></td>
            <td>{p.level}</td><td>{p.kills}/{p.deaths}/{p.assists}</td><td>{p.cs}</td><td>{count(p.itemGold)}</td>
          </tr>
        )
      })}</tbody></table>
  </section>
)

export function Live({ game: g, draft, rulesPatch, busy, ask }: { game: GameState | null; draft: ChampSelect | null; rulesPatch: string; busy: boolean; ask(text: string, v: View): void }) {
  const { data } = useLoad(() => window.companion.champions(), 'all')
  const icons = new Map((data ?? []).map((c) => [c.name, c]))
  if (g) return (
    <Page title="Live game" side={<span className="live-clock"><i className="dot" />{clock(g.time)}</span>}>
      <p className="pickers">{QUESTIONS.map((q) => <button key={q} disabled={busy} onClick={() => ask(q, { tab: 'live' })}>{q}</button>)}</p>
      {g.objectives.length > 0 && <div className="stats">{g.objectives.map((o) => <div className="stat" key={o.name}><span className="label">{o.name}</span><strong>{o.up ? 'Can be up' : clock(Math.max(0, o.at - g.time))}</strong><span className="muted">{o.up ? `since ${clock(o.at)}` : `spawns at ${clock(o.at)}`}</span></div>)}</div>}
      <div className="columns two-up"><Side t={g.yours} title="Your team" you={g.you.champion} icons={icons} /><Side t={g.enemy} title="Enemy team" icons={icons} /></div>
      <div className="columns two-up">
        <CardView card={{ type: 'game', time: g.time, yours: g.yours, enemy: g.enemy }} />
        {g.worth && <CardView card={{ type: 'worth', time: g.time, champion: g.you.champion, worth: g.worth, itemGold: g.you.itemGold, unspent: g.unspent, rulesPatch }} />}
      </div>
    </Page>
  )
  if (draft) return <Page title="Champ select"><ChampSelectPanel c={draft} /></Page>
  return (
    <Page title="Live game">
      <Empty title="You’re not in a game">This page opens by itself in champ select with your matchup and build. Once the game starts it shows both teams, timers and what you’re worth. Use Borderless to see the overlay in game.</Empty>
    </Page>
  )
}
