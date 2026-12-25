import { type ReactNode, useState } from 'react'
import type { GameDetail, GameRow, PlayerRow } from '../../../shared/types'
import { Img } from '../cards/CardView'
import { Icon } from '../icons'
import { Failed, useLoad } from '../ui'
import { Analytics } from './analytics'

const RESULT: Record<GameRow['result'], string> = { win: 'Win', loss: 'Loss', remake: 'Remake' }
export const one = (n: number) => n.toFixed(1)
export const ratio = (g: { kills: number; deaths: number; assists: number }) => (g.deaths ? ((g.kills + g.assists) / g.deaths).toFixed(1) : 'Perfect')
export function ago(at: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - at) / 60_000))
  if (m < 60) return `${Math.max(1, m)} min ago`
  if (m < 1440) return `${Math.round(m / 60)} h ago`
  return m < 2880 ? 'yesterday' : `${Math.round(m / 1440)} days ago`
}

const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

const short = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

function Player({ p, kills }: { p: PlayerRow; kills: number }) {
  return (
    <div className={`player ${p.you ? 'you' : ''}`}>
      <span className="face-level"><Img of={p.champion} size={44} /><small title={`Level ${p.level}`}>{p.level}</small></span>
      <b className="player-name">{p.champion.name}</b>
      <span className="player-stats"><b>{p.kills} / {p.deaths} / {p.assists}</b><span className="muted">{p.cs} CS · {short(p.gold)} gold</span><span className="muted">{kills ? Math.round(Math.min(1, (p.kills + p.assists) / kills) * 100) : 0}% KP{p.vision !== null && ` · ${p.vision} vision`}</span></span>
      <span className="player-items">{Array.from({ length: Math.max(8, p.items.length) }, (_, n) => (p.items[n] ? <Img key={n} of={p.items[n]} size={24} /> : <i key={n} />))}</span>
    </div>
  )
}

/** Both teams side by side, yours on the left. */
function Board({ d, g }: { d: GameDetail; g: GameRow }) {
  const sum = (t: GameDetail['teams'][number], k: 'kills' | 'deaths' | 'assists') => t.players.reduce((a, p) => a + p[k], 0)
  return (
    <div className="scoreboard">
      <div className="score-heads">
        {d.teams.map((t, i) => <p key={i}><b>{g.result === 'remake' ? 'Remake' : t.won ? 'Victory' : 'Defeat'}</b><span>{sum(t, 'kills')} / {sum(t, 'deaths')} / {sum(t, 'assists')}</span></p>)}
      </div>
      <div className="score-teams">
        {d.teams.map((t, i) => <section key={i} aria-label={t.yours ? 'Your team' : 'Enemy team'}>
          {t.players.map((p, n) => <Player key={n} p={p} kills={t.kills} />)}
          <p className="muted">{short(t.gold)} gold · {some(t.turrets, 'turret')} · {some(t.dragons, 'dragon')} · {some(t.barons, 'Baron')}</p>
        </section>)}
      </div>
    </div>
  )
}

function Detail({ g, children }: { g: GameRow; children?: ReactNode }) {
  const id = g.id
  const { data, error, retry } = useLoad(async () => {
    const d = await window.companion.gameDetail(id)
    if (!d) throw new Error('This game isn’t saved in the app.')
    return d
  }, String(id))
  if (error) return <Failed error={error} retry={retry} />
  if (!data) return <p className="muted">Loading the scoreboard…</p>
  return <><Board d={data} g={g} /><Analytics d={data} />{children}</>
}

export function GameItem({ g, open, onToggle, onAsk }: { g: GameRow; open: boolean; onToggle(): void; onAsk(text: string): void }) {
  return (
    <li className={`game ${g.result}`}>
      <button className="game-row" onClick={onToggle} aria-expanded={open}>
        <span className="game-result"><span className="badge">{RESULT[g.result]}</span><span className="muted">{ago(g.playedAt)}</span></span>
        <span className="champ"><Img of={g.champion} size={44} /><span className="two"><b>{g.champion.name}</b><span className="muted">{g.queue}</span></span></span>
        <span className="two"><b>{g.kills} / {g.deaths} / {g.assists}</b><span className="muted">{ratio(g)} KDA</span></span>
        <span className="two mid-only"><b>{g.cs} CS</b><span className="muted">{one(g.cs / (g.duration / 60))} a minute</span></span>
        <span className="two wide-only"><b>{Math.round(g.killShare * 100)}%</b><span className="muted">of team kills</span></span>
        <span className="icons wide-only">{g.items.map((x, n) => <Img key={n} of={x} size={26} />)}</span>
        <span className="chevron"><Icon name="down" /></span>
      </button>
      {open && <div className="game-detail"><Detail g={g}>
        <p className="pickers"><button onClick={() => onAsk('What stands out in this game, and what could I have done better?')}><Icon name="chat" />Review this game</button></p>
      </Detail></div>}
    </li>
  )
}

/** Opens one game at a time, starting with none unless told. */
export function GameList({ games, open: first, onOpen, onAsk }: { games: GameRow[]; open?: number; onOpen(id?: number): void; onAsk(text: string, game: number): void }) {
  const [open, setOpen] = useState(first)
  return <ul className="match-list">{games.map((g) => <GameItem key={g.id} g={g} open={g.id === open} onAsk={(t) => onAsk(t, g.id)} onToggle={() => { const next = g.id === open ? undefined : g.id; setOpen(next); onOpen(next) }} />)}</ul>
}
