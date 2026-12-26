import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import type { AiStatus, Conversation, GameRow, View } from '../../shared/types'
import { Parts } from './Answer'
import { Composer } from './Composer'
import { Icon, type IconName } from './icons'
import { MascotButton } from './MascotLibrary'
import { Backdrop } from './Backdrop'
import { Status } from './Status'
import { useChat } from './useChat'
import { useFollow } from './useFollow'

const api = window.companion

/** The one open chat. It lives above the tabs, so it carries on while you move around. */
export function useSession(view: View) {
  const [ai, setAi] = useState<AiStatus>({ state: 'starting' })
  const [list, setList] = useState<Conversation[]>([])
  const [id, setId] = useState(() => crypto.randomUUID() as string)
  const [draft, setDraft] = useState('')
  const [failed, setFailed] = useState('')
  const refresh = useCallback(() => { void api.conversations().then(setList) }, [])
  const { messages, setMessages, status } = useChat(id, refresh)
  const busy = status !== null
  const ready = ai.state === 'ready'
  useEffect(() => {
    refresh()
    void api.aiStatus().then(setAi)
    return api.onAiStatus(setAi)
  }, [refresh])
  // A new chat joins the list as soon as it's being answered.
  useEffect(refresh, [busy, refresh])

  const ask = async (text: string, on: View = view, spoken = false) => {
    if (!text.trim() || busy || !ready) return
    setDraft('')
    setFailed('')
    try { await api.ask(id, text, on, spoken) } catch { setFailed('That question could not be sent. Try again.'); setDraft(text) }
  }
  /** Asks in a new chat, whatever chat was open before. */
  const askNew = async (text: string, next: string, spoken = false) => {
    setId(next)
    setMessages([])
    setDraft('')
    setFailed('')
    try { await api.ask(next, text, { tab: 'home' }, spoken) } catch { setFailed('That question could not be sent. Try again.'); setDraft(text) }
  }
  const open = async (next: string) => { if (!busy) { const m = await api.messages(next); setId(next); setMessages(m); setFailed('') } }
  const fresh = useCallback(() => { if (!busy) { setId(crypto.randomUUID()); setMessages([]); setFailed('') } }, [busy, setMessages])
  const remove = async (gone: string) => { await api.remove(gone); if (gone === id) fresh(); refresh() }
  return { ai, list, id, draft, setDraft, failed, messages, status, busy, ready, ask, askNew, open, fresh, remove }
}
export type Session = ReturnType<typeof useSession>

function suggestions(v: View, playing: 'game' | 'arena' | 'draft' | null): string[] {
  if (v.tab === 'champions' && v.champion) return [`What should I build on ${v.champion}?`, `Who counters ${v.champion}?`, `How do I lane as ${v.champion}?`]
  if (v.tab === 'tiers') return ['Which of these are easiest to learn?', 'What makes the top picks strong?']
  if (v.tab === 'matches') return v.game ? ['What stands out in this game?', 'Was my farm good enough?'] : ['How am I doing lately?', 'What should I work on?']
  if (playing === 'game') return ['What am I worth right now?', 'Who is their biggest threat?', 'Is it a good time to recall?']
  if (playing === 'arena') return ['What kind of augments should I look for?', 'What should I buy next?', 'Who should we worry about?']
  if (playing === 'draft') return ['How do I play this matchup?', 'What does our team need?']
  return ['How do I play Ahri into Zed?', 'How am I doing lately?', 'Zhonya’s or Banshee’s?', 'How do bounties work?']
}

const askIcon = (q: string): IconName => /build|buy|item|Zhonya|augment/i.test(q) ? 'bag' : /counter|matchup|into|threat|worry|team/i.test(q) ? 'swords' : /worth|bount|recall/i.test(q) ? 'coin' : /doing|farm|work on|game|stands out/i.test(q) ? 'tiers' : 'chat'

function NotReady({ ai }: { ai: AiStatus }) {
  if (ai.state === 'ready') return null
  return (
    <div className="notice" role="status">
      {ai.state === 'starting' && 'Starting Codex…'}
      {ai.state === 'signed-out' && <span>Codex isn’t logged in. Run <code>codex login</code> in a terminal, then check again.</span>}
      {ai.state === 'error' && <span className="error">{ai.detail}</span>}
      {ai.state !== 'starting' && <button className="primary" onClick={() => void api.reconnect()}>Check again</button>}
    </div>
  )
}

/** The question box at the top of Home. Asking starts a new chat, and the answer opens full size. */
/** The ask bar at the top of Home. Its first suggestions are about your last game. */
export function HomeAsk({ s, playing, last, name, onOpen }: { s: Session; playing: 'game' | 'arena' | 'draft' | null; last?: GameRow; name?: string; onOpen(chat: string): void }) {
  const hour = new Date().getHours()
  const hello = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const ask = (text: string, spoken = false) => { if (!text.trim() || s.busy || !s.ready) return; const id = crypto.randomUUID(); onOpen(id); void s.askNew(text, id, spoken) }
  const usual = suggestions({ tab: 'home' }, playing)
  const chips = last && !playing && last.result !== 'remake' ? [`What went ${last.result === 'win' ? 'well' : 'wrong'} in my last ${last.champion.name} game?`, 'How am I doing lately?', 'What should I work on?', ...usual.filter((q) => q !== 'How am I doing lately?').slice(-1)] : usual
  return (
    <section className="home-ask">
      <header className="greet"><MascotButton size={44} mood={s.busy ? 'thinking' : s.ai.state === 'signed-out' || s.ai.state === 'error' ? 'asleep' : 'idle'} /><h1>{hello}{name ? `, ${name}` : ''}</h1></header>
      <div className="dock">
        <NotReady ai={s.ai} />
        <Composer autoFocus draft={s.draft} picker={s.ai.picker} busy={s.busy} ready={s.ready} onDraft={s.setDraft} onAsk={() => ask(s.draft)} onStop={() => void api.stop()} onSpoken={(text) => ask(text, true)} />
        <div className="chips">{chips.map((q) => <button key={q} onClick={() => ask(q)} disabled={!s.ready || s.busy}>{q}</button>)}{s.busy && <button className="quiet" onClick={() => onOpen(s.id)}>Answering now. Open the chat</button>}</div>
      </div>
    </section>
  )
}

export function Chat({ s, view, playing, side = false, onOpen }: { s: Session; view: View; playing: 'game' | 'arena' | 'draft' | null; side?: boolean; onOpen?(chat: string): void }) {
  const { ai, messages, status, busy, ready } = s
  const follow = useFollow(s.id, messages, status)
  const empty = messages.length === 0
  return (
    <div className={`chat ${side ? 'side-chat' : ''} ${empty ? 'start' : ''}`}>
      <div className="scroll" ref={follow}>
        {empty && (
          <div className="hero-block">
            <div className="stage">{!side && <Backdrop />}<MascotButton size={72} mood={ai.state === 'signed-out' || ai.state === 'error' ? 'asleep' : 'idle'} /></div>
            <h2>What do you want to know?</h2>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={`${s.id}-${i}`} className={`msg ${m.role} ${busy && i >= messages.length - 2 ? 'live' : ''}`}>
            <Parts m={m} before={messages.slice(0, i)} live={busy && m.role === 'assistant' && i === messages.length - 1} />
            {m.error && <p className="error" role="alert">{m.error}</p>}
          </div>
        ))}
        {status !== null && <Status text={status} />}
      </div>
      <div className="dock">
        {s.failed && <p className="notice error" role="alert">{s.failed}</p>}
        <NotReady ai={ai} />
        {empty && side && <div className="chips">{suggestions(view, playing).map((q) => <button key={q} onClick={() => void s.ask(q)} disabled={!ready || busy}>{q}</button>)}</div>}
        <Composer autoFocus={!side} draft={s.draft} picker={ai.picker} busy={busy} ready={ready} onDraft={s.setDraft} onAsk={() => void s.ask(s.draft)} onStop={() => void api.stop()} onSpoken={(text) => s.ask(text, undefined, true)} />
        {empty && !side && <ul className="asks">{suggestions({ tab: 'home' }, playing).slice(0, 3).map((q) => <li key={q}><button onClick={() => void s.ask(q)} disabled={!ready || busy}><Icon name={askIcon(q)} />{q}</button></li>)}</ul>}
      </div>
    </div>
  )
}

/** Your past chats, in the sidebar under the tabs. */
export function ChatList({ s, open, onOpen, onHome, onRemove }: { s: Session; open: boolean; onOpen(chat: string): void; onHome(): void; onRemove(chat: string): void }) {
  const [shut, setShut] = useState(() => localStorage.getItem('chats-shut') === '1')
  const fold = () => setShut((v) => { localStorage.setItem('chats-shut', v ? '0' : '1'); return !v })
  if (!s.list.length) return <div className="chats" />
  return (
    <section className={`chats${shut ? ' shut' : ''}`} aria-label="Chats">
      <header><h2 className="label"><button className="fold" onClick={fold} aria-expanded={!shut} title={shut ? 'Show chats' : 'Hide chats'}>Chats<Icon name="down" size={12} /></button></h2><button className="quiet" onClick={onHome} aria-label="New chat" title="New chat (Ctrl+N)" disabled={s.busy}><Icon name="plus" size={14} /></button></header>
      {!shut && <ul>
        <AnimatePresence initial={false}>
          {s.list.map((c) => (
            <motion.li key={c.id} layout="position" exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className={open && c.id === s.id ? 'on' : ''}>
              <button onClick={() => { onOpen(c.id); if (c.id !== s.id) void s.open(c.id) }} disabled={s.busy && c.id !== s.id} title={c.title} aria-current={open && c.id === s.id ? 'page' : undefined}>{c.title}</button>
              <button className="x" aria-label={`Delete ${c.title}`} onClick={() => { void s.remove(c.id); onRemove(c.id) }} disabled={s.busy}><Icon name="close" size={14} /></button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>}
    </section>
  )
}
