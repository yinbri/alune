import type { Augment } from '../../shared/types'
import type { Store } from '../store'
import type { DataDragon } from './ddragon'

// Riot's own data files, as unpacked by CommunityDragon. Data Dragon has no augments.
const CDN = 'https://raw.communitydragon.org/latest'
const DAY = 24 * 3_600_000
const RARITY: Record<number, Augment['rarity']> = { 0: 'Silver', 1: 'Gold', 2: 'Prismatic', 4: 'Event' }
export interface RawAugment { id: number; name: string; desc: string; tooltip: string; rarity: number; iconSmall: string; dataValues: Record<string, number[]> }

const squash = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
const number = (n: number) => String(Math.round(n * 100) / 100)

/** Fills in an augment's numbers. Ones that are only worked out in game are left out. */
export function augmentText(a: RawAugment): string {
  const values = new Map(Object.entries(a.dataValues).map(([k, v]) => [k.toLowerCase(), v]))
  const levels = values.get('maxlevel')?.[1] ?? 1
  const fill = (_: string, name: string, times?: string) => {
    const v = values.get(name.toLowerCase())
    if (!v?.length) return '@'
    // The first entry is level 0, which nobody has.
    // Where the short version shows the same number as it is, the long one multiplies it by mistake.
    const shown = (x: number) => number(times && a.desc.includes(`@${name}@`) ? x : x * Number(times ?? 1))
    const by = v.slice(1, 1 + Math.max(1, levels)).map(shown)
    return [...new Set(by.length ? by : [shown(v[0]!)])].join('/')
  }
  const read = (text: string) => text
    .replace(/%i:\w+%/g, '').replace(/\{\{\s*Item_Keyword_OnHit\s*\}\}/gi, 'on-hit').replace(/\{\{[^}]*\}\}/g, '')
    .replace(/<br\s*\/?>|<\/?li>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/@(\w+)(?:\*(-?[\d.]+))?@/g, fill).replace(/@[^@\s]+@/g, '@')
    .replace(/\([^()]*@[^()]*\)/g, '').replace(/[^.\n]*-@[^.\n]*\.?/g, '')
    // Running totals, such as "Damage dealt: 0".
    .split('\n').filter((l) => !/:\s*@%?\.?\s*$/.test(l)).join(' ')
    .replace(/\b(an additional|additional|an?) @%?/g, '$1').replace(/@%?/g, 'some').replace(/\(\s*\)/g, '').replace(/\s+([.,%])/g, '$1').replace(/\.{2}$/, '.').replace(/\s+/g, ' ').trim()
  // The short version is better when the long one is mostly numbers the app can't know.
  const long = read(a.tooltip)
  return !long || /\bYour some\b/.test(long) ? read(a.desc) || long : long
}

/** How many letters have to change to get from one word to the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j ? Math.min(up + 1, next[j - 1]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1])) : i], [])
  return row[b.length]!
}

/** Names get typed in a hurry mid-game, so small slips are fine. */
export function findAugment(all: Augment[], query: string): Augment | undefined {
  const q = squash(query)
  if (!q) return undefined
  const only = (l: Augment[]) => (l.length === 1 ? l[0] : undefined)
  const key = (a: Augment) => squash(a.name)
  return all.find((a) => key(a) === q || key(a) === `quest${q}`) ?? (q.length >= 4 ? only(all.filter((a) => key(a).startsWith(q))) ?? only(all.filter((a) => key(a).includes(q))) : undefined)
    ?? (q.length >= 5 ? only(all.filter((a) => distance(key(a), q) <= (q.length > 8 ? 2 : 1))) : undefined)
}

/** What Arena's augments do. Never how often they win: Riot doesn't allow apps to show that. */
export class ArenaData {
  constructor(private store: Store, private dd: DataDragon, private load: () => Promise<{ augments: RawAugment[] }> = fetchAugments) {}

  async augments(): Promise<Augment[]> {
    const raw = await this.store.cached(`arena:${await this.dd.patch()}`, DAY, this.load)
    return raw.augments.flatMap((a) => (RARITY[a.rarity] ? [{ name: a.name, icon: `${CDN}/game/${a.iconSmall}`, rarity: RARITY[a.rarity]!, text: augmentText(a) || 'Riot’s data has no description for this one.' }] : [])).sort((a, b) => a.name.localeCompare(b.name))
  }
}

async function fetchAugments(): Promise<{ augments: RawAugment[] }> {
  const res = await fetch(`${CDN}/cdragon/arena/en_us.json`, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`Augment data returned ${res.status}`)
  return res.json() as Promise<{ augments: RawAugment[] }>
}
