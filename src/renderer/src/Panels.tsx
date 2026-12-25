import { useEffect, useState } from 'react'
import type { RulesStatus, RulesUpdate } from '../../shared/types'
import { message } from './ui'

const api = window.companion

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
