import { useCallback, useEffect, useRef, useState } from 'react'
import { type Arena, type ChampSelect, type GameState, type Profile, type Tab, TABS, type View } from '../../shared/types'
import { AccountButton, AccountDialog } from './Account'
import { Chat, ChatList, HomeAsk, useSession } from './Chat'
import { forget, here, type Place, type Trail, visit } from './history'
import { Icon, type IconName } from './icons'
import { MascotButton } from './MascotLibrary'
import { Champions } from './pages/Champions'
import { Home } from './pages/Home'
import { Live } from './pages/Live'
import { Matches } from './pages/Matches'
import { Tiers } from './pages/Tiers'
import { toggleTheme } from './theme'

const api = window.companion
const LABEL: Record<Tab, string> = { home: 'Home', live: 'Live game', champions: 'Champions', tiers: 'Tier list', matches: 'Matches', chat: 'Chat' }
const NAV = TABS.filter((t) => t !== 'chat')
const NARROW = 1000
/** Below this the sidebar starts as icons. Below TINY it opens over the page. */
const SNUG = matchMedia('(max-width: 1180px)')
const TINY = matchMedia('(max-width: 700px)')
const sideSaved = () => localStorage.getItem('side') !== 'closed'

/** Whether the in-game overlay opens at all. It can be switched mid-game too. */
function OverlaySwitch() {
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => { void api.overlayOn().then(setOn) }, [])
  const flip = () => { const next = !on; setOn(next); void api.setOverlayOn(next) }
  return <button className="theme overlay-switch" role="switch" aria-checked={!!on} disabled={on === null} onClick={flip} title="Show the overlay in games"><Icon name="layers" /><span>In-game overlay</span><i className="switch" /></button>
}

export function App() {
  const [trail, setTrail] = useState<Trail>({ places: [{ tab: 'home' }], at: 0 })
  const view = here(trail)
  const setView = useCallback((to: Place | ((now: Place) => Place)) => setTrail((t) => visit(t, typeof to === 'function' ? to(here(t)) : to)), [])
  const [side, setSide] = useState(() => !SNUG.matches && sideSaved())
  const [asking, setAsking] = useState(() => innerWidth >= NARROW && localStorage.getItem('ask') !== 'closed')
  const [account, setAccount] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [game, setGame] = useState<GameState | null>(null)
  const [draft, setDraft] = useState<ChampSelect | null>(null)
  const [arena, setArena] = useState<Arena | null>(null)
  const [rulesPatch, setRulesPatch] = useState('')
  const s = useSession(view)
  const page = useRef<HTMLElement>(null)
  const go = useCallback((v: View) => setView(v), [setView])
  const showAsk = useCallback((on: boolean) => { localStorage.setItem('ask', on ? 'open' : 'closed'); setAsking(on) }, [])
  const ask = (text: string, on: View) => { setView((v) => (v.tab === on.tab ? on : v)); setAsking(true); void s.ask(text, on) }
  // Home and an open chat have their own question box.
  const aside = view.tab !== 'chat' && view.tab !== 'home'
  const openChat = (chat: string) => setView({ tab: 'chat', chat })
  // An empty chat page: the mascot, the welcome and the big question box.
  const newChat = () => { if (s.busy) return; s.fresh(); setView({ tab: 'chat' }) }
  const playing = game ? (game.arena ? 'arena' : 'game') : draft ? 'draft' : null

  useEffect(() => {
    void api.profile().then(setProfile)
    void api.game().then(setGame)
    void api.champSelect().then(setDraft)
    void api.arena().then(setArena)
    void api.rulesStatus().then((r) => setRulesPatch(r.rules))
    const off = [api.onProfile(setProfile), api.onGame(setGame), api.onChampSelect(setDraft), api.onArena(setArena)]
    return () => off.forEach((f) => f())
  }, [])
  // Champ select and games bring up their page, unless you're in the middle of typing.
  const typing = useRef(false)
  typing.current = !!s.draft.trim()
  useEffect(() => { if (playing && !typing.current) setView({ tab: 'live' }) }, [playing, setView])
  useEffect(() => { page.current?.scrollTo(0, 0) }, [view.tab, view.champion])
  const { fresh, busy } = s
  // Another chat can't open until the current answer is done.
  const reach = (by: number) => { const p = trail.places[trail.at + by]; return !!p && !(busy && p.chat && p.chat !== s.id) }
  const step = (by: number) => {
    if (!reach(by)) return
    const chat = trail.places[trail.at + by]?.chat
    if (chat && chat !== s.id) void s.open(chat)
    setTrail((t) => ({ ...t, at: t.at + by }))
  }
  // In a small window the choice only lasts until the window is resized.
  const toggleSide = () => { if (!SNUG.matches) localStorage.setItem('side', side ? 'closed' : 'open'); setSide(!side) }
  useEffect(() => {
    const fit = () => setSide(!SNUG.matches && sideSaved())
    SNUG.addEventListener('change', fit)
    return () => SNUG.removeEventListener('change', fit)
  }, [])
  useEffect(() => { if (TINY.matches) setSide(false) }, [view.tab, view.chat])
  const moves = useRef({ step, toggleSide })
  moves.current = { step, toggleSide }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) moves.current.step(e.key === 'ArrowLeft' ? -1 : 1)
      else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') moves.current.toggleSide()
      else return
      e.preventDefault()
    }
    // The back and forward buttons on a mouse.
    const mouse = (e: MouseEvent) => { if (e.button === 3 || e.button === 4) { e.preventDefault(); moves.current.step(e.button === 3 ? -1 : 1) } }
    addEventListener('keydown', key)
    addEventListener('mouseup', mouse)
    return () => { removeEventListener('keydown', key); removeEventListener('mouseup', mouse) }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.shiftKey || e.altKey) return
      const tab = NAV[Number(e.key) - 1]
      if (tab) setView({ tab })
      else if (e.key.toLowerCase() === 'n') { if (!busy) { fresh(); setView({ tab: 'chat' }) } }
      else if (e.key.toLowerCase() === 'k') { if (aside) showAsk(true); requestAnimationFrame(() => document.querySelector<HTMLElement>('.composer textarea')?.focus()) }
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [fresh, busy, aside, showAsk, setView])

  // The minimized sidebar opens over the page while the pointer rests on it. The short wait keeps a pointer that is only passing from opening it.
  const [peek, setPeek] = useState(false)
  const peeking = useRef(0)
  const rest = () => { clearTimeout(peeking.current); peeking.current = window.setTimeout(() => setPeek(true), 120) }
  const leave = () => { clearTimeout(peeking.current); setPeek(false) }
  useEffect(() => () => clearTimeout(peeking.current), [])

  const docked = asking && aside
  return (
    <div className={`app ${docked ? 'docked' : ''} ${side ? '' : `mini-side ${peek ? 'peek' : ''}`}`}>
      <header className="bar">
        <button onClick={toggleSide} aria-label={side ? 'Minimize sidebar' : 'Expand sidebar'} aria-expanded={side} title={`${side ? 'Minimize' : 'Expand'} sidebar (Ctrl+B)`}><Icon name="sidebar" /></button>
        <button onClick={() => step(-1)} disabled={!reach(-1)} aria-label="Back" title="Back (Alt+Left)"><Icon name="back" /></button>
        <button onClick={() => step(1)} disabled={!reach(1)} aria-label="Forward" title="Forward (Alt+Right)"><Icon name="forward" /></button>
        <span className="bar-title">{view.tab === 'chat' && s.list.find((c) => c.id === s.id)?.title}</span>
        {aside && <button onClick={() => showAsk(!asking)} aria-label={asking ? 'Minimize the AI chat' : 'Expand the AI chat'} aria-expanded={asking} title={asking ? 'Minimize the AI chat' : 'Expand the AI chat (Ctrl+K)'}><Icon name="panel" /></button>}
      </header>
      <nav aria-label="Main" onPointerEnter={(e) => { if (!side && e.pointerType === 'mouse') rest() }} onPointerLeave={leave}>
        <div className="brand"><MascotButton size={28} /><span>Alune</span><button className="new-chat" onClick={newChat} disabled={s.busy} aria-label="New chat" title="New chat (Ctrl+N)"><Icon name="edit" /></button></div>
        {NAV.map((t, i) => (
          <button key={t} className={`tab ${t === view.tab ? 'on' : ''}`} aria-current={t === view.tab ? 'page' : undefined} title={`${LABEL[t]} (Ctrl+${i + 1})`} onClick={() => setView({ tab: t })}>
            <Icon name={t as IconName} /><span>{LABEL[t]}</span>{t === 'live' && playing && <i className="dot" aria-label="Happening now" />}
          </button>
        ))}
        <ChatList s={s} open={view.tab === 'chat'} onOpen={openChat} onHome={newChat} onRemove={(chat) => setTrail((t) => forget(t, chat))} />
        <button className="theme" onClick={toggleTheme} title="Light or dark"><Icon name="contrast" /><span>Light or dark</span></button>
        <OverlaySwitch />
        <AccountButton profile={profile} onOpen={() => setAccount(true)} />
      </nav>
      <main ref={page} className={view.tab === 'chat' ? 'chat-tab' : ''}>
        {view.tab === 'home' && <Home ask={<HomeAsk s={s} playing={playing} last={profile?.games[0]} name={profile?.name} onOpen={openChat} />} profile={profile} game={game} draft={draft} arena={arena} ready={s.ready && !s.busy} go={go} onLink={() => setAccount(true)} />}
        {view.tab === 'live' && <Live game={game} draft={draft} rulesPatch={rulesPatch} busy={s.busy || !s.ready} ask={ask} go={go} profile={profile} />}
        {view.tab === 'champions' && <Champions view={view} go={go} ask={ask} profile={profile} />}
        {view.tab === 'tiers' && <Tiers view={view} go={go} profile={profile} />}
        {view.tab === 'matches' && <Matches profile={profile} view={view} go={go} ask={ask} onLink={() => setAccount(true)} />}
        {view.tab === 'chat' && <Chat s={s} view={view} playing={playing} onOpen={openChat} />}
      </main>
      {docked && (
        <aside className="ask-panel" aria-label="Ask the AI">
          <header><b>Ask</b>
            <button className="quiet" onClick={s.fresh} disabled={s.busy || !s.messages.length} aria-label="New chat" title="New chat (Ctrl+N)"><Icon name="plus" /></button>
            <button className="quiet" onClick={() => openChat(s.id)} disabled={!s.messages.length} aria-label="Open full chat" title="Open full chat"><Icon name="expand" /></button>
            <button className="quiet" onClick={() => showAsk(false)} aria-label="Minimize the AI chat" title="Minimize"><Icon name="minus" /></button></header>
          <Chat s={s} view={view} playing={playing} side />
        </aside>
      )}
      {!docked && aside && <button className="ask-open primary" onClick={() => showAsk(true)} title="Ask the AI (Ctrl+K)"><Icon name="chat" />{s.busy ? 'Answering…' : 'Ask'}</button>}
      <AccountDialog profile={profile} open={account} onClose={() => setAccount(false)} onMatches={() => { setAccount(false); setView({ tab: 'matches' }) }} />
    </div>
  )
}
