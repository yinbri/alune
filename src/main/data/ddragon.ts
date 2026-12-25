import type { Ability, AbilityPiece, Icon } from '../../shared/types'
import type { KitShape } from './cdragon'
import { flatten } from './spells'
import type { Store } from '../store'

const CDN = 'https://ddragon.leagueoflegends.com'
const HOUR = 3_600_000

interface RawChampion { id: string; key: string; name: string; tags?: string[]; info?: { attack: number; defense: number; magic: number } }
interface RawItem {
  name: string; description: string; from?: string[]; into?: string[]
  gold: { base: number; total: number; purchasable: boolean }; specialRecipe?: number; maps: Record<string, boolean>
}
interface RawSpell { image: { full: string }; name: string; description: string; cooldownBurn: string; costBurn: string; maxrank?: number }
interface RawKit { partype?: string; passive: Omit<RawSpell, 'cooldownBurn' | 'costBurn'>; spells: RawSpell[] }
export interface Champion { id: string; key: number; name: string; opgg: string; /** Riot's classes, such as Tank or Mage. */ tags: string[]; /** Riot's own 1 to 10 ratings. */ info: { attack: number; defense: number; magic: number } }
export interface Item { id: number; name: string; gold: number; stats: string[]; effects: string }

const squash = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
const plain = (html: string) => html.replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()

const NICKNAMES: Record<string, string> = {
  mf: 'missfortune', tf: 'twistedfate', j4: 'jarvaniv', jarvan: 'jarvaniv', yi: 'masteryi', mundo: 'drmundo', lee: 'leesin', asol: 'aurelionsol',
  tk: 'tahmkench', xin: 'xinzhao', nunu: 'nunuwillump', renata: 'renataglasc', kass: 'kassadin', cass: 'cassiopeia', kat: 'katarina', trynd: 'tryndamere',
  ww: 'warwick', gp: 'gangplank', blitz: 'blitzcrank', heimer: 'heimerdinger', morg: 'morgana', vlad: 'vladimir', voli: 'volibear', lb: 'leblanc', ez: 'ezreal',
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Data Dragon returned ${res.status}`)
  return res.json() as Promise<T>
}

/** Splits an item description into its stat lines and its passive or active text. */
export function splitItem(description: string): { stats: string[]; effects: string } {
  const stats = /<stats>(.*?)<\/stats>/s.exec(description)?.[1] ?? ''
  return { stats: stats.split(/<br\s*\/?>/).map(plain).filter(Boolean), effects: plain(description.replace(/<stats>.*?<\/stats>/s, '')) }
}

/** The small stat bonuses under a rune page. Riot's data has their pictures but not a list of them. */
const SHARDS: Record<number, [name: string, file: string]> = {
  5008: ['Adaptive force', 'AdaptiveForce'], 5005: ['Attack speed', 'AttackSpeed'], 5007: ['Ability haste', 'CDRScaling'], 5010: ['Move speed', 'MovementSpeed'],
  5001: ['Health per level', 'HealthScaling'], 5011: ['Health', 'HealthPlus'], 5013: ['Tenacity and slow resist', 'Tenacity'],
}
export const SHARD_ROWS = [[5008, 5005, 5007], [5008, 5010, 5001], [5011, 5013, 5001]]
export const shard = (id: number): Icon => ({ name: SHARDS[id]?.[0] ?? 'Stat bonus', icon: `${CDN}/cdn/img/perk-images/StatMods/StatMods${SHARDS[id]?.[1] ?? 'AdaptiveForce'}Icon.png` })

export class DataDragon {
  constructor(private store: Store) {}
  /** Fills ability tooltips with the game's numbers, where it can. Set once the app has a source for them. */
  details: (c: KitShape) => Promise<(AbilityPiece[] | null)[]> = async (c) => c.ranks.map(() => null)
  private detailed(c: Champion, d: RawKit) {
    return this.details({ id: c.id, key: c.key, resource: d.partype ?? '', ranks: d.spells.map((s) => s.maxrank ?? 5) })
  }

  private async version(): Promise<string> {
    return (await this.store.cached('dd:versions', HOUR, () => getJson<string[]>(`${CDN}/api/versions.json`)))[0]!
  }
  /** Patch in the client's numbering, for example "16.24". */
  async patch(): Promise<string> { return (await this.version()).split('.').slice(0, 2).join('.') }

  private async file<T>(name: string): Promise<T> {
    const v = await this.version()
    return this.store.cached(`dd:${v}:${name}`, 30 * 24 * HOUR, async () => (await getJson<{ data: T }>(`${CDN}/cdn/${v}/data/en_US/${name}.json`)).data)
  }

  async champions(): Promise<Champion[]> {
    const raw = await this.file<Record<string, RawChampion>>('champion')
    return Object.values(raw).map((c) => ({ id: c.id, key: Number(c.key), name: c.name, opgg: c.name.toUpperCase().replace(/[.']/g, '').replace(/[^A-Z]+/g, '_'), tags: c.tags ?? [], info: c.info ?? { attack: 5, defense: 5, magic: 5 } }))
  }
  async champion(query: string): Promise<Champion> {
    const q = NICKNAMES[squash(query)] ?? squash(query)
    const all = await this.champions()
    const exact = all.find((c) => squash(c.name) === q || squash(c.id) === q)
    const partial = q.length >= 3 ? all.filter((c) => squash(c.name).startsWith(q)) : []
    const found = exact ?? (partial.length === 1 ? partial[0] : undefined)
    if (!found) throw new Error(`Unknown champion "${query}".`)
    return found
  }
  async championIcon(c: Champion): Promise<Icon> { return { name: c.name, icon: `${CDN}/cdn/${await this.version()}/img/champion/${c.id}.png` } }
  async abilities(c: Champion) {
    const raw = await this.file<Record<string, RawKit>>(`champion/${c.id}`)
    const d = raw[c.id]!
    const detail = await this.detailed(c, d)
    return {
      passive: `${d.passive.name}: ${plain(d.passive.description)}`,
      // The full tooltip with its real numbers by rank when the game's files gave them, else the short description.
      ...Object.fromEntries(d.spells.map((s, i) => ['QWER'[i]!, `${s.name}: ${detail[i] ? flatten(detail[i]) : plain(s.description)} Base cooldown ${s.cooldownBurn}s by rank.${s.costBurn && s.costBurn !== '0' ? ` Cost ${s.costBurn}.` : ''}`])),
    }
  }

  /** Passive and abilities with icons, for the champion page. */
  async kit(c: Champion): Promise<Ability[]> {
    const raw = await this.file<Record<string, RawKit>>(`champion/${c.id}`)
    const d = raw[c.id]!
    const detail = await this.detailed(c, d)
    const img = `${CDN}/cdn/${await this.version()}/img`
    return [
      { key: 'Passive', name: d.passive.name, icon: `${img}/passive/${d.passive.image.full}`, text: plain(d.passive.description), cooldown: '' },
      ...d.spells.map((s, i) => ({ key: 'QWER'[i]!, name: s.name, icon: `${img}/spell/${s.image.full}`, text: plain(s.description), cooldown: s.cooldownBurn, ...(s.costBurn && s.costBurn !== '0' && { cost: s.costBurn }), ...(detail[i] && { detail: detail[i] }) })),
    ]
  }
  /** Every champion's passive and four abilities with their pictures, by champion name in lower case. */
  async allKits(): Promise<Record<string, Icon[]>> {
    const v = await this.version()
    return this.store.cached(`dd:${v}:kits`, 30 * 24 * HOUR, async () => {
      const raw = (await getJson<{ data: Record<string, RawKit & { name: string }> }>(`${CDN}/cdn/${v}/data/en_US/championFull.json`)).data
      return Object.fromEntries(Object.values(raw).map((d) => [d.name.toLowerCase(), [{ name: d.passive.name, icon: `${CDN}/cdn/${v}/img/passive/${d.passive.image.full}` }, ...d.spells.map((s) => ({ name: s.name, icon: `${CDN}/cdn/${v}/img/spell/${s.image.full}` }))]]))
    })
  }
  async allSummonerSpells(): Promise<Icon[]> {
    const all = Object.values(await this.file<Record<string, { name: string; image: { full: string } }>>('summoner'))
    const v = await this.version()
    return all.filter((s) => s.name).map((s) => ({ name: s.name, icon: `${CDN}/cdn/${v}/img/spell/${s.image.full}` }))
  }
  async summonerSpells(ids: number[]): Promise<Icon[]> {
    const all = Object.values(await this.file<Record<string, { key: string; name: string; image: { full: string } }>>('summoner'))
    const v = await this.version()
    return ids.flatMap((id) => all.filter((s) => Number(s.key) === id).map((s) => ({ name: s.name, icon: `${CDN}/cdn/${v}/img/spell/${s.image.full}` })))
  }
  /** Every rune tree, so a page can show what's picked next to what isn't. */
  async runeTrees() {
    const v = await this.version()
    const raw = await this.store.cached(`dd:${v}:runes`, 30 * 24 * HOUR, () => getJson<{ id: number; name: string; icon: string; slots: { runes: { id: number; name: string; icon: string }[] }[] }[]>(`${CDN}/cdn/${v}/data/en_US/runesReforged.json`))
    const at = <T extends { icon: string }>(x: T) => ({ ...x, icon: `${CDN}/cdn/img/${x.icon}` })
    return raw.map((t) => ({ ...at(t), slots: t.slots.map((s) => s.runes.map(at)) }))
  }
  /** Nine rune ids in the order the client wants: four from the first tree, two from the second, then three shards. */
  async runeOrder(r: { primary: number; secondary: number; runes: number[]; shards: number[] }): Promise<number[]> {
    const trees = await this.runeTrees()
    const picked = (tree: number, skip: number) => (trees.find((t) => t.id === tree)?.slots.slice(skip) ?? []).flatMap((row) => row.filter((x) => r.runes.includes(x.id)).map((x) => x.id))
    const [first, second] = [picked(r.primary, 0), picked(r.secondary, 1)]
    if (first.length !== 4 || second.length !== 2 || r.shards.length !== 3 || !r.shards.every((s, i) => SHARD_ROWS[i]!.includes(s))) throw new Error('This rune page is incomplete, so it was not imported.')
    return [...first, ...second, ...r.shards]
  }
  async profileIcon(id: number): Promise<string> { return `${CDN}/cdn/${await this.version()}/img/profileicon/${id}.png` }

  async items(): Promise<Item[]> {
    const raw = await this.file<Record<string, RawItem>>('item')
    return Object.entries(raw).filter(([, i]) => i.maps['11']).map(([id, i]) => ({ id: Number(id), name: plain(i.name), gold: i.gold.total, ...splitItem(i.description) }))
  }
  /** Arena's own shop. Its items share names with the normal ones, but cost and do different things. */
  async arenaItems(): Promise<Item[]> {
    const raw = await this.file<Record<string, RawItem>>('item')
    return Object.entries(raw).filter(([, i]) => i.maps['30'] && i.gold.purchasable && i.name).map(([id, i]) => ({ id: Number(id), name: plain(i.name), gold: i.gold.total, ...splitItem(i.description) }))
  }
  /** Items as the shop sells them: ones that only upgrade from another, like Muramana, become the one you buy. */
  async buyable(ids: number[]): Promise<number[]> {
    const raw = await this.file<Record<string, RawItem>>('item')
    return ids.flatMap((id) => {
      let at = id, item = raw[at]
      for (let i = 0; i < 3 && item && !item.gold.purchasable; i++) { at = item.specialRecipe ?? 0; item = raw[at] }
      return item?.gold.purchasable ? [at] : []
    })
  }
  async item(query: string, arena = false): Promise<Item> {
    const q = squash(query)
    // Special modes reuse item names under long ids, so prefer the shortest id.
    const all = (await (arena ? this.arenaItems() : this.items())).sort((a, b) => a.id - b.id)
    const found = all.find((i) => squash(i.name) === q) ?? (q.length >= 4 ? all.find((i) => squash(i.name).startsWith(q)) ?? all.find((i) => squash(i.name).includes(q)) : undefined)
    if (!found) throw new Error(`Unknown item "${query}"${arena ? ' in Arena' : ''}.`)
    return found
  }
  async itemIcon(id: number, name: string): Promise<Icon> { return { name, icon: `${CDN}/cdn/${await this.version()}/img/item/${id}.png` } }
}
