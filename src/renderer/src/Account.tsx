import { type FormEvent, useEffect, useRef, useState } from 'react'
import { type Profile, REGIONS, type Region } from '../../shared/types'
import { Crest } from './cards/CardView'
import { Icon } from './icons'
import { ago } from './pages/games'
import { Menu } from './Menu'
import { message } from './ui'

const api = window.companion
const TOP = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])
export const rankName = (r: { tier: string; division: string }) => (r.tier ? `${r.tier[0]}${r.tier.slice(1).toLowerCase()}${TOP.has(r.tier) ? '' : ` ${r.division}`}` : 'Unranked')

/** You, at the bottom of the sidebar. */
export function AccountButton({ profile: p, onOpen }: { profile: Profile | null; onOpen(): void }) {
  const label = p ? `${p.name}#${p.tag}` : 'Link Riot account'
  return (
    <button className="account" onClick={onOpen} title={label} aria-haspopup="dialog">
      {p ? <img src={p.icon} alt="" width={32} height={32} /> : <span className="no-face"><Icon name="person" /></span>}
      <span className="two"><b>{p ? p.name : 'Link Riot account'}</b>{p && <span className="muted role-tag">{!p.link?.checking && <Crest tier={p.ranks[0]?.tier ?? ''} size={16} />}{p.link?.checking ? 'Updating…' : rankName(p.ranks[0] ?? { tier: '', division: '' })}</span>}</span>
    </button>
  )
}

function LinkForm({ profile: p, onDone, onCancel }: { profile: Profile | null; onDone(): void; onCancel?(): void }) {
  // Filled in for you when the League client already said who you are.
  const [id, setId] = useState(p && !p.link ? `${p.name}#${p.tag}` : '')
  const [region, setRegion] = useState<Region>(p?.region ?? REGIONS.find((r) => r === localStorage.getItem('region')) ?? 'NA')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try { await api.linkAccount(id, region); localStorage.setItem('region', region); onDone() } catch (x) { setError(message(x)) } finally { setBusy(false) }
  }
  return (
    <form className="link-form" onSubmit={submit}>
      <div className="link-fields">
        <label><span className="label">Riot ID</span><input className="find" autoFocus value={id} onChange={(e) => setId(e.target.value)} placeholder="Name#NA1" maxLength={60} spellCheck={false} autoComplete="off" aria-invalid={!!error} /></label>
        <div className="field"><span className="label">Region</span><Menu label="Region" value={region} onChange={setRegion} options={REGIONS.map((r) => ({ id: r, label: r }))} /></div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="muted">No Riot login or password. The app sends this ID to OP.GG to look up your public rank and games.</p>
      <div className="dialog-end">{onCancel && <button type="button" onClick={onCancel}>Cancel</button>}<button className="primary" disabled={busy || !id.trim()}>{busy ? 'Looking you up…' : 'Link account'}</button></div>
    </form>
  )
}

export function AccountDialog({ profile: p, open, onClose, onMatches }: { profile: Profile | null; open: boolean; onClose(): void; onMatches(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [changing, setChanging] = useState(false)
  useEffect(() => {
    if (open) { setChanging(false); box.current?.showModal() } else box.current?.close()
  }, [open])
  const form = !p?.link || changing
  return (
    <dialog ref={box} className="account-box" aria-labelledby="account-title" onClose={onClose} onClick={(e) => { if (e.target === box.current) onClose() }}>
      {open && <div className="dialog-in">
        <header><h2 id="account-title">{form ? (changing ? 'Link another account' : 'Link your Riot account') : 'Your account'}</h2><button className="quiet" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        {p && !changing && (
          <div className="who"><img src={p.icon} alt="" width={56} height={56} /><div><b>{p.name} <span className="muted">#{p.tag}</span></b><p className="muted">{[p.region, `Level ${p.level}`, rankName(p.ranks[0] ?? { tier: '', division: '' })].filter(Boolean).join(' · ')}</p></div></div>
        )}
        {form ? (
          <>
            {p && !changing && <p>The app reads this account from your League client. Link it to also get games from OP.GG, even while the client is closed.</p>}
            <LinkForm profile={p} onDone={() => setChanging(false)} onCancel={changing ? () => setChanging(false) : undefined} />
          </>
        ) : p?.link && (
          <>
            <p className="muted" role="status">{p.link.checking ? 'Getting your latest games…' : p.link.error ?? `${p.games.length} ${p.games.length === 1 ? 'game' : 'games'} saved${p.link.checkedAt ? ` · checked ${ago(p.link.checkedAt)}` : ''}`}</p>
            <p className="muted">Missing games? Update your page on op.gg, then check again.</p>
            <div className="dialog-end">
              <button className="quiet" onClick={() => void api.unlinkAccount()} title="Stops tracking. Saved games stay on this PC.">Unlink</button>
              <button className="quiet" onClick={() => setChanging(true)}>Change account</button>
              <button onClick={() => void api.refreshAccount()} disabled={p.link.checking}>{p.link.checking ? 'Checking…' : 'Check now'}</button>
              <button className="primary" onClick={onMatches}>See matches</button>
            </div>
          </>
        )}
      </div>}
    </dialog>
  )
}
