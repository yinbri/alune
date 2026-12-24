import { useEffect, useState } from 'react'
import type { ChampSelect, RulesStatus, RulesUpdate } from '../../shared/types'
import { CardView } from './cards/CardView'
import { message } from './ui'

const api = window.companion

export function ChampSelectPanel({ c }: { c: ChampSelect }) {
  return (
    <section className="panel" aria-label="Champ select">
      <h2>{c.you ? c.you.name : 'Champ select'}{c.opponent && ` vs ${c.opponent}`}</h2>
      {c.enemies.length > 0 ? (
        <p className="pickers"><span className="muted">{c.guessed ? 'Guessed lane opponent. Wrong? Pick theirs:' : 'Lane opponent:'}</span>
          {c.enemies.map((e) => <button key={e.name} className={e.name === c.opponent ? 'on' : ''} aria-pressed={e.name === c.opponent} onClick={() => void api.chooseOpponent(e.name)}><img src={e.icon} alt="" width={24} height={24} />{e.name}</button>)}</p>
      ) : <p className="muted">Enemy picks appear here as they are shown.</p>}
      {!c.role && <p className="muted">No role assigned in this queue, so ask the AI about your matchup.</p>}
      {c.error && <p className="error">{c.error}</p>}
      {c.cards.map((card, i) => <CardView key={i} card={card} />)}
    </section>
  )
}

export function RulesPanel({ ready }: { ready: boolean }) {
  const [s, setS] = useState<RulesStatus | null>(null)
  const [update, setUpdate] = useState<RulesUpdate | null>(null)
  const [state, setState] = useState<'idle' | 'working' | 'done'>('idle')
  const [error, setError] = useState('')
  useEffect(() => { void api.rulesStatus().then(setS) }, [])
  if (!s?.outdated && state !== 'done') return null

  const run = async (job: () => Promise<void>, next: 'idle' | 'done') => {
    setState('working')
    setError('')
    try { await job(); setState(next) } catch (e) { setError(message(e)); setState('idle') }
  }
  if (state === 'done') return <section className="panel"><p>Rules updated. New chats will use them.</p></section>
  return (
    <section className="panel" aria-label="Rules update">
      {update ? <>
        <h2>Rule changes for {update.patch}</h2>
        {update.changes.length === 0 && <p>No changes to general rules found.</p>}
        <ul className="changes">{update.changes.map((c, i) => <li key={i}><del>{c.before}</del><ins>{c.after}</ins><span className="muted">Riot: "{c.quote}"</span></li>)}</ul>
        {update.skipped > 0 && <p className="muted">{update.skipped} suggested {update.skipped === 1 ? 'change was' : 'changes were'} dropped because the notes didn't back {update.skipped === 1 ? 'it' : 'them'} up.</p>}
        <p><a href={update.url} target="_blank" rel="noreferrer">Read Riot's notes</a></p>
        <p className="pickers"><button disabled={state === 'working'} onClick={() => void run(() => api.approveRules(), 'done')}>Approve</button><button onClick={() => setUpdate(null)}>Not now</button></p>
      </> : (
        <p className="pickers"><span>Rules are from {s!.rules}. The live patch is {s!.live}.</span>
          <button disabled={!ready || state === 'working'} onClick={() => void run(async () => setUpdate(await api.proposeRules()), 'idle')}>{state === 'working' ? 'Reading the notes…' : 'Check for changes'}</button></p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
