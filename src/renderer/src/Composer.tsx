import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'
import { type Picker, VOICE_KEY } from '../../shared/types'
import { Icon } from './icons'
import { ModelPicker } from './ModelPicker'
import { SPRING } from './motion'
import { useVoice } from './useVoice'

const icon = { initial: { opacity: 0, scale: 0.25 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.25 }, transition: SPRING }

interface Props { autoFocus?: boolean; draft: string; picker?: Picker; busy: boolean; ready: boolean; onDraft(v: string): void; onAsk(): void; onStop(): void; /** Words from the microphone, to send as a question. */ onSpoken(text: string): void | Promise<void> }
const LABEL = { idle: 'Ask by voice', recording: 'Stop and send', working: 'Writing down what you said' }

export function Composer({ autoFocus = false, draft, picker, busy, ready, onDraft, onAsk, onStop, onSpoken }: Props) {
  // While an answer is coming, the words wait in the box instead of being lost.
  const voice = useVoice((text) => (busy || !ready ? onDraft(draft ? `${draft} ${text}` : text) : onSpoken(text)))
  const { toggle } = voice
  // During a game the overlay owns this key, wherever you are. Otherwise it works while this window is in front.
  useEffect(() => {
    const press = (e: KeyboardEvent) => { if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyV' && !e.repeat) { e.preventDefault(); toggle() } }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [toggle])
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); if (busy) onStop(); else onAsk() }}>
      <textarea value={draft} rows={1} autoFocus={autoFocus} placeholder={voice.state === 'recording' ? 'Listening…' : 'Ask about a matchup, build, item or rule'} aria-label="Your question" onChange={(e) => onDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy) onAsk() } }} />
      {voice.note && <p className="muted voice-note" role="status">{voice.note}</p>}
      <div className="composer-row">
        {picker && <ModelPicker picker={picker} />}
        {voice.state === 'recording' && <button type="button" className="quiet" onClick={voice.cancel}>Cancel</button>}
        <button type="button" className={`talk ${voice.state}`} disabled={voice.state === 'working'} aria-pressed={voice.state === 'recording'} onClick={toggle} aria-label={LABEL[voice.state]} title={`${LABEL[voice.state]} (${VOICE_KEY.replaceAll('+', ' ')})`}><Icon name={voice.state === 'recording' ? 'stop' : 'mic'} /></button>
        <button className="send" aria-label={busy ? 'Stop' : 'Ask'} disabled={!busy && (!draft.trim() || !ready)}>
          <AnimatePresence mode="popLayout" initial={false}><motion.span key={busy ? 'stop' : 'ask'} {...icon}><Icon name={busy ? 'stop' : 'up'} /></motion.span></AnimatePresence>
        </button>
      </div>
    </form>
  )
}
