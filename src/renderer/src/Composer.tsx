import { AnimatePresence, motion } from 'motion/react'
import type { Picker } from '../../shared/types'
import { Icon } from './icons'
import { ModelPicker } from './ModelPicker'
import { SPRING } from './motion'

const icon = { initial: { opacity: 0, scale: 0.25 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.25 }, transition: SPRING }

interface Props { autoFocus?: boolean; draft: string; picker?: Picker; busy: boolean; ready: boolean; onDraft(v: string): void; onAsk(): void; onStop(): void }

export const Composer = ({ autoFocus = false, draft, picker, busy, ready, onDraft, onAsk, onStop }: Props) => (
  <form className="composer" onSubmit={(e) => { e.preventDefault(); if (busy) onStop(); else onAsk() }}>
    <textarea value={draft} rows={1} autoFocus={autoFocus} placeholder="Ask about a matchup, build, item or rule" aria-label="Your question" onChange={(e) => onDraft(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!busy) onAsk() } }} />
    <div className="composer-row">
      {picker && <ModelPicker picker={picker} />}
      <button className="send" aria-label={busy ? 'Stop' : 'Ask'} disabled={!busy && (!draft.trim() || !ready)}>
        <AnimatePresence mode="popLayout" initial={false}><motion.span key={busy ? 'stop' : 'ask'} {...icon}><Icon name={busy ? 'stop' : 'up'} /></motion.span></AnimatePresence>
      </button>
    </div>
  </form>
)
