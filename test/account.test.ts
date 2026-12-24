import { expect, test, vi } from 'vitest'
import { parseRiotId, PlayerProfile, regionOf } from '../src/main/league/profile'
import { Store } from '../src/main/store'
import { rawGame } from './mock-client'

const dd = {
  champions: async () => [{ id: 'Ahri', key: 103, name: 'Ahri', opgg: 'AHRI' }], items: async () => [],
  championIcon: async (c: any) => ({ name: c.name, icon: '' }), itemIcon: async (id: number, name: string) => ({ name, icon: `${id}` }), profileIcon: async (id: number) => `${id}.png`,
} as any
const closed = async () => { throw new Error('closed') }
const client = (name: string, puuid: string, ids: number[]) => async (url: string) => {
  if (url.includes('/matches')) return { games: { games: ids.map((gameId) => ({ gameId, gameType: 'MATCHED_GAME' })) } }
  if (url.includes('current-summoner')) return { puuid, gameName: name, tagLine: 'NA1', profileIconId: 1, summonerLevel: 50 }
  if (url.includes('region')) return { region: 'NA' }
  if (url.includes('/games/')) return JSON.parse(JSON.stringify(rawGame(Number(url.split('/').pop()))).replaceAll('"me"', `"${puuid}"`))
  if (url.includes('ranked')) return { queueMap: {} }
  return []
}
const stats = (kill: number, death: number, assist: number, result = 'WIN') => ({ kill, death, assist, result, champion_level: 15, minion_kill: 150, neutral_minion_kill: 10, gold_earned: 12000, total_damage_dealt_to_champions: 20000 })
/** A pretend OP.GG that knows one player. `at` holds each game's start. */
const opgg = (games: { id: string; at: number; kda: [number, number, number]; result?: string }[], calls: { name: string; args: any }[] = []) => async (name: string, args: any) => {
  calls.push({ name, args })
  if (args.game_name && args.game_name.toLowerCase() !== 'tester') throw new Error('OP.GG: Summoner not found')
  if (name === 'lol_get_summoner_profile') return { data: { summoner: { puuid: 'enc', game_name: 'Tester', tagline: 'NA1', level: 60, profile_image_url: 'https://x/profileIcon7.jpg', updated_at: '2026-01-01T00:00:00+09:00', league_stats: [{ game_type: 'SOLORANKED', win: 5, lose: 4, tier_info: { tier: 'GOLD', division: 2, lp: 40 } }, { game_type: 'FLEXRANKED', win: null, lose: null, tier_info: { tier: null, division: null, lp: null } }] } } }
  if (name === 'lol_list_summoner_matches') return { data: { game_history: games.map((g) => ({ id: g.id, created_at: new Date(g.at).toISOString(), game_type: 'SOLORANKED', participants: [{ champion_id: 103, stats: stats(...g.kda) }] })) } }
  const g = games.find((x) => x.id === args.game_id)!
  const team = (key: string, target: boolean) => ({ key, game_stat: { dragon_kill: 1, baron_kill: 0, tower_kill: 5 }, participants: [{ is_target: target, champion_id: 103, items: [0, 3118], stats: stats(...g.kda, g.result ?? (target ? 'WIN' : 'LOSE')) }] })
  return { data: { game_detail: { created_at: new Date(g.at).toISOString(), game_length_second: 1800, game_type: 'SOLORANKED', teams: [team('BLUE', true), team('RED', false)] } } }
}
const at = Date.parse('2026-12-20T10:00:00Z')
const make = (read: (u: string) => Promise<unknown>, call: any, store = new Store(':memory:')) => new PlayerProfile(store, dd, () => {}, read, call)
const settled = (p: PlayerProfile) => vi.waitFor(async () => { const c = await p.current(); expect(c?.link?.checking).toBe(false); expect(c?.link?.checkedAt).toBeTruthy(); return c! })

test('reads Riot IDs and regions', () => {
  expect(parseRiotId(' Hide on bush #KR1 ')).toEqual({ name: 'Hide on bush', tag: 'KR1' })
  expect(parseRiotId('강 철#샤 넬')).toEqual({ name: '강 철', tag: '샤 넬' })
  for (const bad of ['Tester', 'Tester#', '#NA1', 'a#b#c', 'Tester#toolong']) expect(parseRiotId(bad)).toBeNull()
  expect(['NA', 'EUN1', 'LA1', 'OC1', 'SG2', 'EUNE', 'moon'].map(regionOf)).toEqual(['NA', null, 'LAN', 'OCE', 'SG', 'EUNE', null])
})

test('links by Riot ID with the client closed, once per game', async () => {
  const calls: { name: string; args: any }[] = []
  const p = make(closed, opgg([{ id: 'a', at, kda: [1, 2, 3] }, { id: 'b', at: at - 9e6, kda: [4, 5, 6], result: 'UNKNOWN' }], calls))
  await p.link('tester#na1', 'NA')
  const c = await settled(p)
  expect(c).toMatchObject({ name: 'Tester', tag: 'NA1', region: 'NA', level: 60, icon: '7.png', ranks: [{ queue: 'Solo/Duo', tier: 'GOLD', division: 'II', lp: 40, wins: 5, losses: 4 }] })
  expect(c.games.map((g) => [g.result, g.kills, g.ranked, g.vision, g.items.length])).toEqual([['win', 1, true, null, 1], ['remake', 4, true, null, 1]])
  expect((await p.detail(c.games[0]!.id))!.teams.map((t) => [t.yours, t.won, t.turrets])).toEqual([[true, true, 5], [false, false, 5]])
  await p.refresh()
  expect(calls.filter((x) => x.name.includes('detail'))).toHaveLength(2)
  // OP.GG is never told what the player asks, and never asked for other names.
  expect(JSON.stringify(calls)).not.toMatch(/user_intent|participants\[\]\.summoner/)
  expect(await p.text()).not.toMatch(/Tester/)
})

test('an unknown or broken Riot ID changes nothing', async () => {
  const p = make(closed, opgg([]))
  await expect(p.link('Nobody#NA1', 'NA')).rejects.toThrow('OP.GG has no Nobody#NA1 on NA')
  await expect(p.link('Tester', 'NA')).rejects.toThrow('full Riot ID')
  expect(await p.current()).toBeNull()
})

test('the client and OP.GG share one history without doubles', async () => {
  const raw = rawGame(1) as any
  const store = new Store(':memory:')
  const call = opgg([{ id: 'same', at: raw.gameCreation + 60_000, kda: [7, 2, 5] }, { id: 'old', at: raw.gameCreation - 9e7, kda: [1, 1, 1] }])
  const p = make(closed, call, store)
  await p.link('Tester#NA1', 'NA')
  expect((await settled(p)).games).toHaveLength(2)
  const open = make(client('Tester', 'real', [1]), call, store)
  await open.sync()
  const c = (await open.current())!
  expect(c.games).toHaveLength(2)
  expect(c.games[0]).toMatchObject({ id: 1, kills: 7 })
  expect(c.games[0]!.vision).not.toBeNull()
})

test('a linked account stays up while another one is logged in', async () => {
  const p = make(client('Smurf', 'other', [5]), opgg([]))
  await p.link('Tester#NA1', 'NA')
  await p.sync()
  expect(await settled(p)).toMatchObject({ name: 'Tester', games: [] })
})

test('unlinking stops tracking, and linking again brings the games back', async () => {
  const p = make(client('Tester', 'real', [1]), opgg([]))
  await p.link('Tester#NA1', 'NA')
  await p.sync()
  expect((await settled(p)).games).toHaveLength(1)
  await p.unlink()
  await p.sync()
  expect(await p.current()).toBeNull()
  await p.link('Tester#NA1', 'NA')
  expect((await settled(p)).games).toHaveLength(1)
})

test('keeps what it has when OP.GG is down', async () => {
  let up = true
  const good = opgg([{ id: 'a', at, kda: [1, 2, 3] }])
  const p = make(closed, async (n: string, a: any) => { if (!up) throw new Error('OP.GG returned 500'); return good(n, a) })
  await p.link('Tester#NA1', 'NA')
  await settled(p)
  up = false
  await p.refresh()
  expect(await p.current()).toMatchObject({ games: [{ kills: 1 }], link: { error: expect.stringContaining('Couldn’t reach OP.GG') } })
  await expect(p.link('Tester#NA1', 'NA')).rejects.toThrow('Couldn’t reach OP.GG')
})
