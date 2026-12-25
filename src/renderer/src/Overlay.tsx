import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { type AiStatus, type GameState, type Icon as Picture, LIVE_QUESTIONS, type Objective, type OverlayState, type PlayerState } from '../../shared/types'
import { Parts } from './Answer'
import baron from './assets/riot/baron.png'
import dragon from './assets/riot/dragon.png'
import chemtech from './assets/riot/dragon_chemtech.png'
import cloud from './assets/riot/dragon_cloud.png'
import elder from './assets/riot/dragon_elder.png'
import hextech from './assets/riot/dragon_hextech.png'
import infernal from './assets/riot/dragon_infernal.png'
import mountain from './assets/riot/dragon_mountain.png'
import ocean from './assets/riot/dragon_ocean.png'
import grub from './assets/riot/grub.png'
import herald from './assets/riot/riftherald.png'
import tower from './assets/riot/tower.png'
import { Icon, type IconName } from './icons'
import { Status } from './Status'
import { useChat } from './useChat'
import { useFollow } from './useFollow'
import { useVoice } from './useVoice'

const api = window.companion
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`
const thousands = (n: number) => (Math.abs(n) < 1000 ? String(Math.abs(n)) : `${(Math.abs(n) / 1000).toFixed(1)}k`)
const KEEP_ANSWER = 30_000
const SOON = 60

/** The live game calls dragons by element, so Infernal is "Fire". */
const DRAGONS: Record<string, [string, string]> = { Fire: ['Infernal', infernal], Water: ['Ocean', ocean], Earth: ['Mountain', mountain], Air: ['Cloud', cloud], Hextech: ['Hextech', hextech], Chemtech: ['Chemtech', chemtech], Elder: ['Elder', elder] }
const OBJECTIVES: Record<string, string> = { Dragon: dragon, 'Elder Dragon': elder, Voidgrubs: grub, 'Rift Herald': herald, Baron: baron }
const ICONS: Record<'rift' | 'arena', IconName[]> = { rift: ['coin', 'bag', 'swords', 'flag'], arena: ['layers', 'bag', 'flag', 'swords'] }

/** Tells the app where the buttons are, so every other click reaches the game. An answer too long to fit counts too, so it can be scrolled. */
function useButtons(hud: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = hud.current
    if (!el) return
    let last = ''
    const tell = () => {
      const at = [...el.querySelectorAll('[data-press], .hud-chat')].filter((b) => b.matches('[data-press]') || b.scrollHeight > b.clientHeight + 1).map((b) => { const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })
      const now = JSON.stringify(at)
      if (now !== last) { last = now; void api.overlayButtons(at) }
    }
    const size = new ResizeObserver(tell), change = new MutationObserver(tell)
    size.observe(el)
    change.observe(el, { childList: true, subtree: true })
    tell()
    return () => { size.disconnect(); change.disconnect() }
  })
}

function Face({ p, icon }: { p: PlayerState; icon?: Picture }) {
  const dead = p.respawnIn > 0
  return (
    <span className={`face ${dead ? 'dead' : ''}`} title={`${p.champion}, level ${p.level}, ${p.kills}/${p.deaths}/${p.assists}`}>
      {icon ? <img src={icon.icon} alt={p.champion} width={28} height={28} /> : <span className="no-icon">{p.champion.slice(0, 2)}</span>}
      {dead ? <b>{Math.ceil(p.respawnIn)}</b> : <i>{p.level}</i>}
    </span>
  )
}

const Next = ({ o, now }: { o: Objective; now: number }) => {
  const left = o.at - now
  return (
    <span className={`next ${o.up ? 'up' : left <= SOON ? 'soon' : ''}`} title={o.name}>
      <img src={OBJECTIVES[o.name] ?? dragon} alt="" width={30} height={30} /><span><small>{o.name.replace('Rift ', '').replace(' Dragon', '')}</small><b>{o.up ? 'Up' : clock(left)}</b></span>
    </span>
  )
}

const Taken = ({ list }: { list: string[] }) => <span className="taken">{list.map((d, i) => { const [name, src] = DRAGONS[d] ?? ['Dragon', dragon]; return <img key={i} src={src} alt={name} title={`${name} dragon`} width={20} height={20} /> })}</span>

export function Overlay() {
  const [game, setGame] = useState<GameState | null>(null)
  const [state, setState] = useState<OverlayState>({ typing: false, mini: false, conversationId: '', hotkeys: [] })
  const [ai, setAi] = useState<AiStatus>({ state: 'starting' })
  const [pictures, setPictures] = useState<Record<string, Picture>>({})
  const [draft, setDraft] = useState('')
  /** The chat opens for an answer and closes by itself, unless you opened it. */
  const [chat, setChat] = useState<'closed' | 'answer' | 'kept'>('closed')
  /** When you last scrolled or clicked in the chat. It stays open while you read. */
  const [readAt, setReadAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const hud = useRef<HTMLDivElement>(null)
  const { messages, status } = useChat(state.conversationId)
  const follow = useFollow(state.conversationId, messages, status)
  const chatId = useRef('')
  chatId.current = state.conversationId
  const voice = useVoice((text) => api.ask(chatId.current, text, undefined, true))

  useEffect(() => {
    void api.game().then(setGame)
    void api.overlayState().then(setState)
    void api.aiStatus().then(setAi)
    void api.pictures().then((p) => setPictures(p.champions), () => {})
    const off = [api.onGame(setGame), api.onOverlay(setState), api.onAiStatus(setAi)]
    return () => off.forEach((f) => f())
  }, [])
  useEffect(() => { if (state.typing) input.current?.focus() }, [state.typing])
  // A new recording waits for the answer that's coming. One already running can still be sent.
  const free = useRef(true)
  free.current = status === null || voice.state === 'recording'
  useEffect(() => api.onVoiceKey(() => { if (free.current) voice.toggle() }), [voice.toggle])
  useEffect(() => {
    if (!messages.length) return
    setChat((c) => (c === 'kept' ? c : 'answer'))
    if (status !== null || state.typing) return
    const t = setTimeout(() => setChat((c) => (c === 'answer' ? 'closed' : c)), KEEP_ANSWER)
    return () => clearTimeout(t)
  }, [messages, status, state.typing, readAt])
  useButtons(hud)

  if (!game) return null
  const { you, yours, enemy, time } = game
  const picture = (p: { champion: string }) => pictures[p.champion.toLowerCase()]
  const mode = game.arena ? 'arena' : 'rift'
  const lead = yours.itemGold - enemy.itemGold
  const key = (label: string) => state.hotkeys.find((h) => h.label === label)?.keys
  const drag = { onPointerDown: (e: React.PointerEvent) => { if (e.button || (e.target as Element).closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); void api.overlayAct('grab') }, onLostPointerCapture: () => void api.overlayAct('drop') }
  const goldLead = <span className={`lead ${lead < 0 ? 'behind' : 'ahead'}`} title="Difference in item gold"><Icon name="coin" size={14} />{lead === 0 ? 'Even' : `${lead > 0 ? '+' : '−'}${thousands(lead)}`}</span>
  const mine = picture(you)
  const face = mine ? <img className="mine" src={mine.icon} alt={you.champion} width={28} height={28} /> : <img src={`${import.meta.env.BASE_URL}minion.png`} alt="" width={28} height={28} />
  const next = game.objectives[0]

  if (state.mini) return (
    <div className="hud mini" ref={hud}>
      <header className="hud-bar" data-press {...drag} title="Drag to move">
        {face}<b className="time">{clock(time)}</b>{game.arena ? <span className="kda">{you.kills}/{you.deaths}/{you.assists}</span> : goldLead}
        {next && <span className={`mini-next ${next.up ? 'up' : ''}`}><img src={OBJECTIVES[next.name] ?? dragon} alt={next.name} width={22} height={22} />{next.up ? 'Up' : clock(next.at - time)}</span>}
        {voice.state === 'recording' ? <i className="rec" role="status" aria-label="Listening" /> : (status !== null || voice.state === 'working') && <i className="busy" role="status" aria-label="Answering" />}
        <button onClick={() => void api.overlayAct('mini')} aria-label="Expand" title="Expand"><Icon name="expand" /></button>
      </header>
    </div>
  )

  const open = chat !== 'closed' || state.typing
  const all = yours.itemGold + enemy.itemGold
  return (
    <div className="hud" ref={hud}>
      <header className="hud-bar" data-press {...drag} title="Drag to move">
        {face}<b className="time">{clock(time)}</b>
        <span className="kda">{you.kills}/{you.deaths}/{you.assists}</span>
        <button className={chat === 'kept' ? 'on' : ''} aria-pressed={chat === 'kept'} onClick={() => { if (chat !== 'kept') return setChat('kept'); setChat('closed'); if (state.typing) void api.overlayAct('done') }} aria-label="Chat" title={chat === 'kept' ? 'Close the chat' : open ? 'Keep the chat open' : 'Open the chat'}><Icon name="chat" /></button>
        <button onClick={() => void api.overlayAct('mini')} aria-label="Minimize" title="Minimize"><Icon name="minus" /></button>
        <button onClick={() => void api.overlayAct('hide')} aria-label="Hide" title={key('Hide') ? `Hide. ${key('Hide')} brings it back` : 'Hide'} disabled={!key('Hide')}><Icon name="close" /></button>
      </header>
      {game.arena ? (
        <section className="board lobby">
          <div><small>Your team</small><span className="ours">{yours.players.map((p, i) => <Face key={i} p={p} icon={picture(p)} />)}</span></div>
          {game.arena.teams.map((t, n) => <div key={n}><small>Team {n + 1}</small><span className="foes">{t.map((p, i) => <Face key={i} p={p} icon={picture(p)} />)}</span></div>)}
          {game.arena.unplaced.length > 0 && <div className="wide"><small>Team not known yet</small><span className="unplaced">{game.arena.unplaced.map((p, i) => <Face key={i} p={p} icon={picture(p)} />)}</span></div>}
        </section>
      ) : <section className="board">
        <div className="score">
          <span className="kills ours">{yours.kills}</span>
          <span className="score-mid">{goldLead}</span>
          <span className="kills foes">{enemy.kills}</span>
        </div>
        <div className="gold" role="img" aria-label={`Item gold: your team ${yours.itemGold}, enemy team ${enemy.itemGold}`} style={{ '--share': all ? yours.itemGold / all : 0.5 } as CSSProperties}><i /></div>
        <div className="teams"><span className="ours">{yours.players.map((p, i) => <Face key={i} p={p} icon={picture(p)} />)}</span><span className="foes">{enemy.players.map((p, i) => <Face key={i} p={p} icon={picture(p)} />)}</span></div>
        {(yours.dragons.length + enemy.dragons.length + yours.turrets + enemy.turrets > 0) && (
          <div className="got"><span><i className="towers"><img src={tower} alt="Turrets taken" width={18} height={18} />{yours.turrets}</i><Taken list={yours.dragons} /></span><span><Taken list={enemy.dragons} /><i className="towers">{enemy.turrets}<img src={tower} alt="Turrets taken" width={18} height={18} /></i></span></div>
        )}
        {game.objectives.length > 0 && <div className="nexts">{game.objectives.slice(0, 3).map((o) => <Next key={o.name} o={o} now={time} />)}</div>}
      </section>}
      {open && (
        <section className="hud-chat" ref={follow} data-press={chat === 'kept' ? '' : undefined} onWheel={() => setReadAt(Date.now())} onPointerDown={() => setReadAt(Date.now())}>
          {!messages.length && status === null && <p className="muted">{game.arena ? 'Type the augments you’re offered to compare them.' : 'Ask about this game.'}</p>}
          {messages.map((m, i) => (
            <div key={`${state.conversationId}-${i}`} className={`msg ${m.role} ${status !== null && i >= messages.length - 2 ? 'live' : ''}`}>
              <Parts m={m} before={messages.slice(0, i)} live={status !== null && m.role === 'assistant' && i === messages.length - 1} />
              {m.error && <p className="error" role="alert">{m.error}</p>}
            </div>
          ))}
          {status !== null && <Status text={status} />}
        </section>
      )}
      <section className="hud-ask" data-press>
        <div className="quick">{LIVE_QUESTIONS[mode].map(([q], i) => <button key={q} disabled={status !== null || ai.state !== 'ready'} onClick={() => void api.overlayAsk(i)} title={key(q)}><Icon name={ICONS[mode][i]!} />{q}{key(q) && <kbd>{i + 1}</kbd>}</button>)}</div>
        {ai.state !== 'ready' ? <p className="error">{ai.state === 'signed-out' ? 'Codex isn’t logged in. Run codex login in a terminal.' : (ai.detail ?? 'Starting Codex…')}</p>
          : voice.state !== 'idle' ? (
            <div className="listening" role="status">
              {voice.state === 'recording' ? <><i className="rec" /><span>Listening{key('Voice') && <>. <kbd>{key('Voice')!.replaceAll('+', ' ')}</kbd> sends it</>}</span><button className="send" onClick={voice.toggle} aria-label="Send what you said" title="Send"><Icon name="up" /></button><button onClick={voice.cancel} aria-label="Cancel" title="Cancel"><Icon name="close" /></button></>
                : <><i className="busy" /><span>Writing down what you said</span></>}
            </div>
          ) : state.typing ? (
            <form onSubmit={(e) => {
              e.preventDefault()
              if (!draft.trim() || status !== null) return
              void api.ask(state.conversationId, draft).catch(() => {})
              setDraft('')
              void api.overlayAct('done')
            }}>
              <input ref={input} value={draft} placeholder={game.arena ? 'Augments on offer, or a question' : 'Enter to ask, Esc to go back'} aria-label="Your question" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') void api.overlayAct('done') }} />
              <button className="send" aria-label="Ask" disabled={!draft.trim() || status !== null}><Icon name="up" /></button>
            </form>
          ) : <div className="ask-row"><button className="ask-bar" onClick={() => void api.overlayAct('type')}><span>{game.arena ? 'Type augments or ask' : 'Ask anything'}</span>{key('Type') && <kbd>{key('Type')!.replaceAll('+', ' ')}</kbd>}</button><button className="talk" disabled={status !== null} onClick={voice.toggle} aria-label="Ask by voice" title={key('Voice') ? `Ask by voice. ${key('Voice')}` : 'Ask by voice'}><Icon name="mic" /></button></div>}
        {voice.note && ai.state === 'ready' && <p className="muted voice-note" role="status">{voice.note}</p>}
      </section>
    </div>
  )
}
