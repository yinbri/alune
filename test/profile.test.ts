import { expect, test } from 'vitest'
import { PlayerProfile, trimGame, trimTimeline } from '../src/main/league/profile'
import { Store } from '../src/main/store'
import { rolesOf } from '../src/main/tools/cards'
import { rawGame } from './mock-client'

const dd = {
  champions: async () => [{ id: 'Ahri', key: 103, name: 'Ahri', opgg: 'AHRI' }, { id: 'Zed', key: 238, name: 'Zed', opgg: 'ZED' }],
  items: async () => [{ id: 3118, name: 'Malignance', gold: 2700, stats: [], effects: '' }],
  championIcon: async (c: any) => ({ name: c.name, icon: `${c.id}.png` }), itemIcon: async (id: number, name: string) => ({ name, icon: `${id}.png` }), profileIcon: async () => 'me.png',
} as any

/** A pretend League client. `list` is what its short match history holds right now. */
const client = (list: { value: { gameId: number; gameType: string }[] }, reads: string[] = []) => async (url: string) => {
  reads.push(url)
  if (url.includes('current-summoner') && !url.includes('match-history')) return { puuid: 'me', gameName: 'Tester', tagLine: 'NA1', profileIconId: 1, summonerLevel: 50 }
  if (url.includes('ranked')) return { queueMap: { RANKED_SOLO_5x5: { tier: 'GOLD', division: 'II', leaguePoints: 40, wins: 10, losses: 8 }, RANKED_FLEX_SR: { tier: '', division: 'NA' } } }
  if (url.includes('mastery')) return [{ championId: 238, championLevel: 5, championPoints: 100 }, { championId: 103, championLevel: 9, championPoints: 900 }]
  if (url.includes('queues')) return [{ id: 420, name: 'Ranked Solo/Duo' }]
  if (url.includes('/games/')) return rawGame(Number(url.split('/').pop()))
  return { games: { games: list.value } }
}

test('saves finished games and keeps them after the client forgets', async () => {
  const list = { value: [{ gameId: 1, gameType: 'MATCHED_GAME' }, { gameId: 9, gameType: 'CUSTOM_GAME' }] }
  const reads: string[] = []
  const p = new PlayerProfile(new Store(':memory:'), dd, () => {}, client(list, reads))
  expect(await p.current()).toBeNull()
  await p.sync()
  list.value = [{ gameId: 2, gameType: 'MATCHED_GAME' }]
  await p.sync()
  await p.sync()
  expect(reads.filter((r) => r.includes('/games/'))).toHaveLength(2)
  const now = (await p.current())!
  expect(now.games.map((g) => g.id)).toEqual([2, 1])
  expect(now.ranks).toEqual([{ queue: 'Solo/Duo', tier: 'GOLD', division: 'II', lp: 40, wins: 10, losses: 8 }])
  expect(now.mastery.map((m) => m.name)).toEqual(['Ahri', 'Zed'])
  expect(now.games[1]).toMatchObject({ champion: { name: 'Ahri' }, queue: 'Ranked Solo/Duo', ranked: true, result: 'win', kills: 7, deaths: 2, assists: 5, cs: 200, killShare: 12 / 15 })
  expect(now.champions).toEqual([{ name: 'Ahri', icon: 'Ahri.png', games: 2, wins: 2, kills: 7, deaths: 2, assists: 5, csPerMinute: 200 / 30 }])
})

test('shows your team first and never keeps or shares other names', async () => {
  const p = new PlayerProfile(new Store(':memory:'), dd, () => {}, client({ value: [{ gameId: 1, gameType: 'MATCHED_GAME' }] }))
  await p.sync()
  const d = (await p.detail(1))!
  expect(d.teams.map((t) => [t.yours, t.won, t.players.length])).toEqual([[true, true, 5], [false, false, 5]])
  expect(d.teams[0]!.players.filter((x) => x.you)).toHaveLength(1)
  const said = JSON.stringify(trimGame(rawGame(1), 'me', 'x')) + (await p.text()) + (await p.gameText(1))
  expect(said).not.toMatch(/Stranger|Tester|puuid/)
  expect(await p.detail(404)).toBeNull()
})

/** You are player 1. Player 7 shares your lane, player 6 is their jungler. */
const timeline = () => ({ frames: [0, 1, 2, 3].map((m) => ({
  timestamp: m * 60_000,
  participantFrames: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i + 1, { participantId: i + 1, totalGold: 500 + m * 100 * (i + 1), minionsKilled: i === 5 ? 0 : m * 6, jungleMinionsKilled: i === 5 ? m * 8 : 0, level: m + 1, position: { x: [0, 5, 6].includes(i) ? 100 : 9000 + i * 500, y: 100 } }])),
  events: m === 2 ? [{ type: 'CHAMPION_KILL', killerId: 1, victimId: 7, assistingParticipantIds: [2] }, { type: 'CHAMPION_KILL', killerId: 0, victimId: 1 }, { type: 'BUILDING_KILL', killerId: 1, victimId: 0 }] : m === 3 ? [{ type: 'CHAMPION_KILL', killerId: 2, victimId: 7, assistingParticipantIds: null }] : [],
})) })

test('turns a timeline into running totals and finds your lane opponent', () => {
  const t = trimTimeline(timeline(), trimGame(rawGame(1), 'me', 'x').players)
  expect(t.minutes).toEqual([0, 1, 2, 3])
  expect(t.rival).toBe(6)
  expect(t.players[0]).toEqual({ gold: [500, 600, 700, 800], cs: [0, 6, 12, 18], level: [1, 2, 3, 4], takedowns: [0, 0, 1, 1], deaths: [0, 0, 1, 1], share: [0, 0, 1, 0.5] })
  expect(t.players[6]!.deaths).toEqual([0, 0, 1, 2])
})

test('reads a timeline once and keeps it after the client closes', async () => {
  let open = true
  const reads: string[] = []
  const base = client({ value: [{ gameId: 1, gameType: 'MATCHED_GAME' }] })
  const p = new PlayerProfile(new Store(':memory:'), dd, () => {}, async (u) => { reads.push(u); if (!open) throw new Error('closed'); return u.includes('timeline') ? timeline() : base(u) })
  await p.sync()
  expect(reads.some((r) => r.includes('timeline'))).toBe(false)
  open = false
  expect(await p.timeline(1)).toBeNull()
  open = true
  expect((await p.timeline(1))!.players).toHaveLength(10)
  open = false
  expect((await p.timeline(1))!.players).toHaveLength(10)
  expect(await p.timeline(404)).toBeNull()
})

test('remakes count for neither side', async () => {
  const p = new PlayerProfile(new Store(':memory:'), dd, () => {}, async (u) => (u.includes('/games/') ? rawGame(1, true) : client({ value: [{ gameId: 1, gameType: 'MATCHED_GAME' }] })(u)))
  await p.sync()
  const now = (await p.current())!
  expect(now.games[0]!.result).toBe('remake')
  expect(now.champions).toEqual([])
})

test('lists the roles a champion is really played in', () => {
  const row = (champion: string, play: number) => ({ champion, play, win: 1, pick_rate: 0, ban_rate: 0, tier: 1, rank: 1 })
  const lanes = [{ role: 'top' as const, rows: [row('Pyke', 3)] }, { role: 'mid' as const, rows: [row('Pyke', 20)] }, { role: 'support' as const, rows: [row('Pyke', 100)] }]
  expect(rolesOf('Pyke', lanes)).toEqual(['support', 'mid'])
  expect(rolesOf('Nobody', lanes)).toEqual([])
})
