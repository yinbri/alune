import { type ReactNode, useState } from 'react'
import type { GameDetail, GameRow, PlayerRow } from '../../../shared/types'
import { count, Img } from '../cards/CardView'
import { Icon } from '../icons'
import { Failed, useLoad } from '../ui'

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

function Team({ t, top }: { t: GameDetail['teams'][number]; top: number }) {
  const row = (p: PlayerRow, i: number) => (
    <tr key={i} className={p.you ? 'you' : ''}>
      <td><span className="champ"><Img of={p.champion} size={28} /><span>{p.champion.name}{p.you && <span className="muted"> You</span>}</span></span></td>
      <td>{p.kills}/{p.deaths}/{p.assists}</td><td>{p.cs}</td><td>{count(p.gold)}</td>
      <td><span className="damage"><span style={{ width: `${top ? (p.damage / top) * 100 : 0}%` }} />{count(p.damage)}</span></td>
      <td>{p.vision ?? '–'}</td><td className="wide-only"><span className="icons">{p.items.map((x, n) => <Img key={n} of={x} size={22} />)}</span></td>
    </tr>
  )
  return (
    <div className="scroll-x">
      <p><b>{t.yours ? 'Your team' : 'Enemy team'}</b> <span className="muted">{some(t.kills, 'kill')} · {count(t.gold)} gold · {some(t.turrets, 'turret')} · {some(t.dragons, 'dragon')} · {some(t.barons, 'Baron')}</span></p>
      <table><thead><tr><th>Champion</th><th>K/D/A</th><th>CS</th><th>Gold</th><th>Damage</th><th>Vision</th><th className="wide-only">Items</th></tr></thead><tbody>{t.players.map(row)}</tbody></table>
    </div>
  )
}

function Detail({ id, children }: { id: number; children?: ReactNode }) {
  const { data, error, retry } = useLoad(async () => {
    const d = await window.companion.gameDetail(id)
    if (!d) throw new Error('This game isn’t saved in the app.')
    return d
  }, String(id))
  if (error) return <Failed error={error} retry={retry} />
  if (!data) return <p className="muted">Loading the scoreboard…</p>
  const top = Math.max(...data.teams.flatMap((t) => t.players.map((p) => p.damage)))
  return <>{data.teams.map((t, i) => <Team key={i} t={t} top={top} />)}{children}</>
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
      {open && <div className="game-detail"><Detail id={g.id}>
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
