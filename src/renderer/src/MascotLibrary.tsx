import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons'
import { Mascot, moves, type Mood } from './Mascot'

export function MascotButton({ size, mood = 'idle' }: { size: number; mood?: Mood }) {
  const [open, setOpen] = useState(false)
  return <>
    <button className="mascot-button" title="Minion animations" aria-label="Minion animations" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Mascot size={size} mood={mood} />
    </button>
    {open && createPortal(<Library onClose={() => setOpen(false)} />, document.body)}
  </>
}

function Library({ onClose }: { onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [move, setMove] = useState<Mood>('cast')
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => { box.current?.showModal() }, [])
  return (
    <dialog ref={box} className="account-box move-library" aria-label="Minion animations" onClose={onClose}
      onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.close() }}
      onClick={(e) => { if (e.target === box.current) box.current.close() }}>
      <div className="dialog-in">
        <header>
          <h2>Minion animations</h2>
          <button className="quiet" aria-label="Close" onClick={() => box.current?.close()}><Icon name="close" /></button>
        </header>
        <div className="move-stage" aria-label={moves[move]}>
          <Mascot key={move} mood={move} size={120} preview paused={paused} />
        </div>
        <div className="move-list">
          {(Object.keys(moves) as Mood[]).map((id) => (
            <button key={id} aria-pressed={id === move} onClick={() => setMove(id)}>{moves[id]}</button>
          ))}
          <button className="primary" onClick={() => setPaused(!paused)}>{paused ? 'Play' : 'Pause'}</button>
        </div>
      </div>
    </dialog>
  )
}
