import { AnimatePresence, motion } from 'motion/react'
import { Mascot } from './Mascot'
import { swap } from './motion'

/** What the AI is doing right now, with the mascot thinking beside it. */
export const Status = ({ text }: { text: string }) => (
  <div className="status" role="status">
    <Mascot mood="thinking" size={36} />
    <AnimatePresence mode="popLayout" initial={false}><motion.span key={text} {...swap}>{text}…</motion.span></AnimatePresence>
  </div>
)
