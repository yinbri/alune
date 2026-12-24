import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { ItemsToImport, RunesToImport } from '../../shared/types'
import type { DataDragon } from '../data/ddragon'
import { callClient, DIR } from './client'

/** Marks what the app made. Pages without it are yours and are never changed. */
const MARK = 'Companion: '
const FILE = 'LeagueCompanion.json'
const CLOSED = 'Open the League client first, then try again.'
/** Two potions become one entry with a 2 on it, like in the shop. */
const counted = (ids: number[]) => [...new Set(ids)].map((id) => ({ id: String(id), count: ids.filter((x) => x === id).length }))
const pages = z.array(z.object({ id: z.number(), name: z.string(), isDeletable: z.boolean().default(false) }))

/** Puts a build into League. It only runs when you press a button, and the AI has no way to call it. */
export class Imports {
  constructor(private dd: Pick<DataDragon, 'champion' | 'runeOrder' | 'buyable'>, private call: typeof callClient = callClient, private dir = DIR) {}

  /** Makes a rune page and selects it, replacing only the page made by the last import. */
  async runes(r: RunesToImport): Promise<void> {
    const selectedPerkIds = await this.dd.runeOrder(r)
    const raw = await this.call('GET', '/lol-perks/v1/pages').catch(() => { throw new Error(CLOSED) })
    if (!raw) throw new Error('Log in to the League client first, then try again.')
    const old = pages.parse(raw).filter((p) => p.isDeletable && p.name.startsWith(MARK))
    for (const p of old) await this.call('DELETE', `/lol-perks/v1/pages/${p.id}`)
    const page = { name: `${MARK}${r.title}`, primaryStyleId: r.primary, subStyleId: r.secondary, selectedPerkIds, current: true }
    await this.call('POST', '/lol-perks/v1/pages', page).catch((e: Error) => {
      throw new Error(/max/i.test(e.message) ? 'All your rune pages are in use. Delete one in the client, then try again.' : `League didn't accept the rune page. ${e.message}`)
    })
  }

  /** Writes one item set for the champion, beside the sets League keeps there. Only this file is ever replaced. */
  async items(s: ItemsToImport): Promise<void> {
    const champion = await this.dd.champion(s.champion)
    const blocks = (await Promise.all(s.blocks.map(async (b) => ({
      type: b.title, hideIfSummonerSpell: '', showIfSummonerSpell: '', items: counted(await this.dd.buyable(b.items)),
    })))).filter((b) => b.items.length)
    if (!blocks.length) throw new Error('This build has no items to import.')
    if (!(await fs.stat(this.dir).catch(() => null))?.isDirectory()) throw new Error("Couldn't find League of Legends on this PC.")
    const folder = path.join(this.dir, 'Config', 'Champions', champion.id, 'Recommended')
    await fs.mkdir(folder, { recursive: true })
    await fs.writeFile(path.join(folder, FILE), JSON.stringify({
      uid: 'LeagueCompanion', title: `${MARK}${s.title}`, type: 'custom', map: 'any', mode: 'any', startedFrom: 'blank', sortrank: 0,
      associatedChampions: [champion.key], associatedMaps: [11], preferredItemSlots: [], blocks,
    }))
  }
}
