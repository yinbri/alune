import { useEffect, useRef, useState } from 'react'
import type { AiStatus, GameState, Objective, OverlayState } from '../../shared/types'
import { Parts } from './Answer'
import { GoldBar } from './cards/CardView'
import { Status } from './Status'
import { useChat } from './useChat'
import { useFollow } from './useFollow'

const api = window.companion
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const when = (o: Objective, now: number) => (o.up ? 'can be up' : `in ${clock(o.at - now)}`)
const KEEP_ANSWER = 30_000

export function Overlay() {
  const [game, setGame] = useState<GameState | null>(null)
  const [state, setState] = useState<OverlayState>({ typing: false, conversationId: '', hotkeys: [] })
  const [ai, setAi] = useState<AiStatus>({ state: 'starting' })
  const [draft, setDraft] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const { messages, status } = useChat(state.conversationId)
  const follow = useFollow(state.conversationId, messages, status)

  useEffect(() => {
    void api.game().then(setGame)
    void api.overlayState().then(setState)
    void api.aiStatus().then(setAi)
    const off = [api.onGame(setGame), api.onOverlay(setState), api.onAiStatus(setAi)]
    return () => off.forEach((f) => f())
  }, [])
  useEffect(() => { if (state.typing) input.current?.focus() }, [state.typing])
  // Answers clear themselves so they don't cover the game.
  useEffect(() => {
    if (!messages.length) return
    setOpen(true)
    if (status !== null || state.typing) return
    const t = setTimeout(() => setOpen(false), KEEP_ANSWER)
    return () => clearTimeout(t)
  }, [messages, status, state.typing])

  if (!game) return null
  const answer = messages.at(-1)
  const levels = (t: GameState['yours']) => t.players.reduce((a, p) => a + p.level, 0)
  const lead = levels(game.yours) - levels(game.enemy)
  return (
    <div className="hud">
      <section className="strip">
        <GoldBar yours={game.yours.itemGold} enemy={game.enemy.itemGold} />
        <p className="muted">Levels {lead > 0 ? `+${lead}` : lead} · dragons {game.yours.dragons.length}–{game.enemy.dragons.length}</p>
        {game.objectives.length > 0 && <p>{game.objectives.slice(0, 3).map((o) => <span key={o.name}><b>{o.name}</b> {when(o, game.time)}</span>)}</p>}
        <p className="muted keys"><span>Ctrl+Shift+</span>{state.hotkeys.map((h) => <span key={h.keys}><kbd>{h.keys.replace('Ctrl+Shift+', '')}</kbd> {h.label}</span>)}</p>
        {ai.state !== 'ready' && <p className="error">{ai.state === 'signed-out' ? 'Codex isn’t logged in. Run codex login in a terminal.' : (ai.detail ?? 'Starting Codex…')}</p>}
      </section>
      {(open || state.typing) && answer && (
        <section className="answer" ref={follow}>
          {status !== null && <Status text={status} />}
          {answer.role === 'assistant' && <Parts key={messages.length} m={answer} before={messages.slice(0, -1)} live={status !== null} />}
          {answer.error && <p className="error">{answer.error}</p>}
        </section>
      )}
      {state.typing && (
        <form onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim() || status !== null || ai.state !== 'ready') return
          void api.ask(state.conversationId, draft, 'fast').catch(() => {})
          setDraft('')
          void api.closeTyping()
        }}>
          <input ref={input} value={draft} placeholder="Ask, then Enter. Esc to close" aria-label="Your question" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') void api.closeTyping() }} />
        </form>
      )}
    </div>
  )
}
