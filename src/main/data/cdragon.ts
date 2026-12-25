import type { AbilityPiece } from '../../shared/types'
import type { Store } from '../store'
import { fill } from './spells'

const RAW = 'https://raw.communitydragon.org'
const DAY = 86_400_000
const RETRY = 5 * 60_000
const READER = 3

/** What the reader needs to know about a champion that Riot's public data already has. */
export interface KitShape { id: string; key: number; resource: string; ranks: number[] }
export interface GameFiles { champion: unknown; spells: unknown }

async function getJson(url: string): Promise<unknown> {
  // Short, because the champion page and the AI's ability lookup wait on this.
  const res = await fetch(url, { signal: AbortSignal.timeout(6_000) })
  if (!res.ok) throw new Error(`CommunityDragon returned ${res.status}`)
  return res.json()
}
/** The two game files for one champion on one patch: its tooltips, and the numbers behind them. */
const fetchFiles = async (c: KitShape, patch: string): Promise<GameFiles> => {
  const [champion, spells] = await Promise.all([
    getJson(`${RAW}/${patch}/plugins/rcp-be-lol-game-data/global/default/v1/champions/${c.key}.json`),
    getJson(`${RAW}/${patch}/game/data/characters/${c.id.toLowerCase()}/${c.id.toLowerCase()}.bin.json`),
  ])
  return { champion, spells }
}

type Json = Record<string, unknown>
const isObject = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x)
const numbers = (x: unknown) => (Array.isArray(x) && x.every((n) => typeof n === 'number') ? (x as number[]) : undefined)

/** Q, W, E and R in order: each the game's tooltip with its numbers in, or null where it couldn't be read for certain. */
export function readKit(c: KitShape, files: GameFiles): (AbilityPiece[] | null)[] {
  const champion = isObject(files.champion) ? files.champion : {}, all = isObject(files.spells) ? files.spells : {}
  const record = Object.values(all).find((x) => isObject(x) && x.__type === 'CharacterRecord')
  const paths = isObject(record) && Array.isArray(record.spells) ? record.spells : []
  const body = (x: unknown) => (isObject(x) ? x.mSpell : undefined)
  const other = (name: string) => body(Object.entries(all).find(([k, v]) => k.toLowerCase().endsWith(`/${name.toLowerCase()}`) && isObject(v) && v.__type === 'SpellObject')?.[1])
  const listed = Array.isArray(champion.spells) ? champion.spells : []
  return c.ranks.map((ranks, i) => {
    const s = listed.find((x) => isObject(x) && x.spellKey === 'qwer'[i]), path = paths[i]
    if (!isObject(s) || typeof s.dynamicDescription !== 'string' || typeof path !== 'string') return null
    const effects = isObject(s.effectAmounts) ? Object.fromEntries(Object.entries(s.effectAmounts).flatMap(([k, v]) => { const n = numbers(v); return n ? [[k, n]] : [] })) : {}
    return fill({
      tooltip: s.dynamicDescription, ranks, resource: c.resource, effects, cost: numbers(s.costCoefficients), cooldown: numbers(s.cooldownCoefficients),
      recharge: isObject(s.ammo) ? numbers(s.ammo.ammoRechargeTime) : undefined, spell: body(all[path]), other,
    })
  })
}

/** Ability tooltips with real numbers, read from the game's own files as CommunityDragon publishes them. */
export class GameData {
  constructor(private store: Store, private patch: () => Promise<string>, private load: (c: KitShape, patch: string) => Promise<GameFiles> = fetchFiles) {}

  private failed = new Map<string, number>()

  /** Never throws: without the files, the app keeps its short descriptions. */
  async kit(c: KitShape): Promise<(AbilityPiece[] | null)[]> {
    const none = c.ranks.map(() => null)
    // After a failed download, don't make every lookup wait on another one.
    if (Date.now() - (this.failed.get(c.id) ?? 0) < RETRY) return none
    try {
      const patch = await this.patch()
      // Only what was read is kept, since the files run to megabytes. Raise READER whenever the reader changes, or old results stay for a month.
      return await this.store.cached(`cd:${patch}:kit:${READER}:${c.id}`, 30 * DAY, async () => readKit(c, await this.load(c, patch)))
    } catch {
      this.failed.set(c.id, Date.now())
      return none
    }
  }
}
