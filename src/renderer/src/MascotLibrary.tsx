import { useEffect, useState } from 'react'
import { Mascot, type Mood } from './Mascot'

// Thinking and sleep mean something, so they are never picked at random.
const RANDOM: Mood[] = ['idle', 'curious', 'march', 'hop', 'guard', 'cast', 'dance', 'victory', 'workout']
const other = (now?: Mood) => { const rest = RANDOM.filter((m) => m !== now); return rest[Math.floor(Math.random() * rest.length)]! }

/** The mascot. While it has nothing to say it plays a random animation, and moves on to another every so often. */
export function MascotButton({ size, mood = 'idle' }: { size: number; mood?: Mood }) {
  const [move, setMove] = useState<Mood>(() => other())
  useEffect(() => {
    if (mood !== 'idle') return
    const next = setInterval(() => setMove(other), 9000)
    return () => clearInterval(next)
  }, [mood])
  const playing = mood === 'idle' ? move : mood
  return <span className="mascot-button" aria-hidden="true"><Mascot key={playing} size={size} mood={playing} /></span>
}
