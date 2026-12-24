import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { DataDragon } from '../src/main/data/ddragon'
import type { Imports } from '../src/main/league/imports'
import { itemsOf, runesOf } from '../src/shared/import'
import type { BuildCard, ItemSet } from '../src/shared/types'
import { serveClient } from './client-server'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'league-import-'))
let league: Awaited<ReturnType<typeof serveClient>>
let imports: Imports

const row = (...ids: number[]) => ({ runes: ids.map((id) => ({ id, name: String(id), icon: 'x' })) })
const files: Record<string, unknown> = {
  runes: [{ id: 8100, name: 'Domination', icon: 'x', slots: [row(1, 2), row(3, 4), row(5, 6), row(7, 8)] }, { id: 8200, name: 'Sorcery', icon: 'x', slots: [row(11), row(12, 13), row(14), row(15)] }],
  item: Object.fromEntries([[2003, true], [3004, true], [3042, false, 3004], [3118, true], [9999, false]].map(([id, purchasable, specialRecipe]) => [id, { gold: { purchasable }, specialRecipe, maps: { 11: true } }])),
  champion: { Ahri: { id: 'Ahri', key: '103', name: 'Ahri' } },
}
const store = { cached: async (key: string) => (key === 'dd:versions' ? ['16.24.1'] : files[key.split(':').pop()!]) }
const dd = new DataDragon(store as never)

beforeAll(async () => {
  vi.stubEnv('LEAGUE_DIR', dir)
  league = await serveClient(dir)
  imports = new (await import('../src/main/league/imports')).Imports(dd)
})
afterAll(() => { league.close(); fs.rmSync(dir, { recursive: true, force: true }) })

const set = (...ids: number[]): ItemSet => ({ items: ids.map((id) => ({ name: String(id), icon: `https://x/img/item/${id}.png` })), winRate: 0.5, games: 900, pickRate: 0.1 })
const card = {
  type: 'build', role: 'mid', patch: '26.24', source: 'OP.GG', champion: { name: 'Ahri', icon: 'x' }, against: { name: 'Zed', icon: 'x' }, skillOrder: [], starter: set(2003, 2003), boots: null,
  core: [set(3042, 3118)], later: [{ slot: '4th item', options: [set(9999), set(3118)] }],
  // Out of order on purpose: the client wants them row by row.
  runes: { primary: 'Domination', secondary: 'Sorcery', names: [], winRate: 0.5, games: 9, ids: { primary: 8100, secondary: 8200, runes: [7, 1, 5, 3, 14, 12], shards: [5008, 5010, 5011] } },
} as BuildCard

test('importing runes replaces only the page the app made', async () => {
  const runes = runesOf(card, 'Mid')!
  await imports.runes(runes)
  await imports.runes(runes)
  expect(league.pages().map((p) => p.name)).toEqual(['My page', 'Companion: Ahri Mid into Zed'])
  expect(league.pages()[1]).toMatchObject({ primaryStyleId: 8100, subStyleId: 8200, current: true, selectedPerkIds: [1, 3, 5, 7, 12, 14, 5008, 5010, 5011] })
  expect(league.writes).not.toContain('DELETE /lol-perks/v1/pages/1')
  await expect(imports.runes({ ...runes, runes: [1, 3] })).rejects.toThrow('incomplete')
})

test('with no free rune page it says so and deletes none of yours', async () => {
  const own = new (await import('../src/main/league/imports')).Imports(dd, async (method, url) => {
    if (method === 'GET') return [{ id: 1, name: 'My page', isDeletable: true }]
    if (method === 'POST') throw new Error('Max pages reached')
    throw new Error(`Must not ${method} ${url}`)
  })
  await expect(own.runes(runesOf(card, 'Mid')!)).rejects.toThrow('All your rune pages are in use')
})

test('importing items writes one file and leaves your sets alone', async () => {
  const folder = path.join(dir, 'Config', 'Champions', 'Ahri', 'Recommended')
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, 'RIOT_ItemSet_7.json'), 'mine')
  await imports.items(itemsOf(card, 'Mid')!)
  expect(fs.readdirSync(folder).sort()).toEqual(['LeagueCompanion.json', 'RIOT_ItemSet_7.json'])
  expect(fs.readFileSync(path.join(folder, 'RIOT_ItemSet_7.json'), 'utf8')).toBe('mine')
  const saved = JSON.parse(fs.readFileSync(path.join(folder, 'LeagueCompanion.json'), 'utf8'))
  expect(saved).toMatchObject({ title: 'Companion: Ahri Mid into Zed', associatedChampions: [103] })
  // Muramana can't be bought, so the shop gets Manamune. Items nobody can buy are left out.
  expect(saved.blocks.map((b: { items: { id: string }[] }) => b.items.map((i) => i.id))).toEqual([['2003'], ['3004', '3118'], ['3118']])
  expect(saved.blocks[0].items).toEqual([{ id: '2003', count: 2 }])
})
