import { type CSSProperties, useId, useState } from 'react'
import type { Choice, Picker } from '../../shared/types'
import { Icon } from './icons'

const EFFORT: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra' }
const effortName = (e: string) => EFFORT[e] ?? e

/** Which model answers, and how hard it thinks. Works like the picker in the Codex app. */
export function ModelPicker({ picker: { models, choice, standard } }: { picker: Picker }) {
  const id = useId()
  const [listing, setListing] = useState(false)
  const model = models.find((m) => m.id === choice.model)
  if (!model) return null
  const set = (c: Partial<Choice> | null) => void window.companion.chooseModel(c && { ...choice, ...c })
  const pick = (c: Partial<Choice> | null) => { set(c); setListing(false) }
  const at = Math.max(0, model.efforts.indexOf(choice.effort)), last = model.efforts.length - 1
  const usual = choice.model === standard.model && choice.effort === standard.effort && !choice.fast
  const note = [choice.fast && 'Twice as fast', (choice.fast || choice.effort === 'ultra') && 'Uses your limit faster'].filter(Boolean).join(' · ')
  return (
    <>
      <button type="button" className="model-button" popoverTarget={id} aria-label={`Model: ${model.name}, ${effortName(choice.effort)}${choice.fast ? ', fast' : ''}`}>
        {choice.fast && <Icon name="bolt" size={13} />}{model.name} <span className="muted">{effortName(choice.effort)}</span>
      </button>
      <div id={id} popover="auto" className="model-pop" onToggle={(e) => { if (e.newState === 'closed') setListing(false) }}>
        {listing ? (
          <div className="model-list" role="group" aria-label="Select model">
            <span className="muted">Select model</span>
            <button type="button" onClick={() => pick(null)}><span>Default<small className="muted">{models.find((m) => m.id === standard.model)?.name}, {effortName(standard.effort)}</small></span></button>
            {models.map((m) => <button type="button" key={m.id} aria-pressed={m.id === model.id} onClick={() => pick({ model: m.id })}>{m.name}{m.id === model.id && <Icon name="check" />}</button>)}
          </div>
        ) : (
          <div className="model-effort">
            <button type="button" className="icon-only" aria-label="Fast mode" title="Twice as fast. Uses your limit faster." aria-pressed={choice.fast} disabled={!model.fast} onClick={() => set({ fast: !choice.fast })}><Icon name="bolt" /></button>
            <span className="model-now"><strong>{effortName(choice.effort)}</strong><button type="button" onClick={() => setListing(true)}>{model.name}<Icon name="forward" size={12} /></button></span>
            <button type="button" className="icon-only" aria-label="Back to default" title="Back to default" disabled={usual} onClick={() => set(null)}><Icon name="reset" /></button>
            {note && <span className="muted model-note">{note}</span>}
            <div className="effort" style={{ '--at': last ? at / last : 0 } as CSSProperties}>
              <span className="effort-fill" />
              <span className="effort-dots">{model.efforts.map((e, i) => <i key={e} className={i < at ? 'under' : ''} />)}</span>
              <input type="range" min={0} max={last} step={1} value={at} aria-label="Effort" aria-valuetext={effortName(choice.effort)} onChange={(e) => set({ effort: model.efforts[Number(e.target.value)]! })} />
            </div>
          </div>
        )}
      </div>
    </>
  )
}
