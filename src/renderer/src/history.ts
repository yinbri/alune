import type { View } from '../../shared/types'

/** Somewhere you've been: a page, or one open chat. */
export interface Place extends View { chat?: string }
export interface Trail { places: Place[]; at: number }

export const here = (t: Trail): Place => t.places[t.at] ?? { tab: 'home' }
const same = (a: Place, b: Place) => a.tab === b.tab && a.champion === b.champion && a.game === b.game && a.chat === b.chat

/** Goes to a new place. Changing only the role updates the page you're on instead of adding a step. */
export function visit(trail: Trail, to: Place): Trail {
  const { places, at } = trail
  if (same(here(trail), to)) return { places: places.map((p, i) => (i === at ? to : p)), at }
  const next = [...places.slice(0, at + 1), to].slice(-50)
  return { places: next, at: next.length - 1 }
}

/** Drops a deleted chat, so Back never lands on it. If it was open, you end up on Home. */
export function forget(before: Trail, chat: string): Trail {
  const { places, at } = before
  const open = here(before).chat === chat
  const kept: Place[] = []
  let now = 0
  places.forEach((p, i) => {
    const last = kept.at(-1)
    if (p.chat !== chat && !(last && same(last, p))) kept.push(p)
    if (i === at) now = Math.max(0, kept.length - 1)
  })
  const trail = { places: kept.length ? kept : [{ tab: 'home' as const }], at: now }
  return open ? visit(trail, { tab: 'home' }) : trail
}
