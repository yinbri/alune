// Talks to the real OP.GG and Data Dragon. Run with: npm run test:live
import fs from 'node:fs'
import { expect, test } from 'vitest'
import { DataDragon } from '../src/main/data/ddragon'
import { Opgg } from '../src/main/data/opgg'
import { Store } from '../src/main/store'
import { digest } from '../src/main/league/digest'
import { rulesSchema } from '../src/main/league/rules'
import { snapshotSchema } from '../src/main/league/snapshot'
import { Cards, describe as tell } from '../src/main/tools/cards'
import { championFacts, playerFacts, teammateFacts, tierFacts } from '../src/main/tools/facts'
import { describeData } from '../src/shared/answer'
import { ROLES } from '../src/shared/types'
import { PlayerProfile } from '../src/main/league/profile'
import { rawGame } from './mock-client'
import { game } from './mock-game'

const store = new Store(':memory:')
const dd = new DataDragon(store)
const opgg = new Opgg(store, dd)
const cards = new Cards(dd, opgg)

test.runIf(process.env.LIVE)('real cards build from live data', async () => {
  const all = await Promise.all([
    cards.matchup('ahri', 'zed', 'mid'), cards.build('Kaisa', 'adc'), cards.build('ahri', 'mid', 'zed'), cards.champions(['ahri', 'zed', 'tf'], 'mid'),
    cards.items(["zhonya's", 'banshee']), cards.tierList('jungle'),
  ])
  expect(all[0].headToHead!.games).toBeGreaterThan(500)
  fs.mkdirSync('spike/work', { recursive: true })
  fs.writeFileSync('spike/work/cards.json', JSON.stringify(all))
  const gold = new Map((await dd.items()).map((i) => [i.id, i.gold]))
  const g = digest(snapshotSchema.parse(game('ahead')), gold, rulesSchema.parse(JSON.parse(fs.readFileSync('knowledge/rules.json', 'utf8'))))!
  fs.writeFileSync('spike/work/game.json', JSON.stringify(g))
  console.log(all.map((c) => tell(c).length), tell(all[4]))
}, 60_000)

test.runIf(process.env.LIVE)('awkward champion names work', async () => {
  const names: [string, (typeof ROLES)[number]][] = [["Kai'Sa", 'adc'], ["K'Sante", 'top'], ['Nunu', 'jungle'], ['Dr. Mundo', 'top'], ['Wukong', 'jungle'], ['Renata', 'support'], ['LeBlanc', 'mid'], ['Jarvan', 'jungle'], ["Bel'Veth", 'jungle'], ['Aurelion Sol', 'mid']]
  const failed: string[] = []
  await Promise.all(names.map(async ([n, r]) => { try { const a = await opgg.analysis(await dd.champion(n), r); if (!a.core_items) failed.push(`${n}: no items`) } catch (e) { failed.push(`${n}: ${(e as Error).message}`) } }))
  // Tier list names must match Riot's names, or comparisons would miss champions.
  await Promise.all(ROLES.map(async (r) => { for (const row of await opgg.lane(r)) await dd.champion(row.champion).then((c) => { if (c.name !== row.champion) failed.push(`${row.champion} != ${c.name}`) }, (e) => failed.push(e.message)) }))
  expect(failed).toEqual([])
}, 60_000)

test.runIf(process.env.LIVE)('real pages build from live data', async () => {
  const [list, page, versus, tiers, rare] = await Promise.all([
    cards.championList(), cards.championPage('Ahri'), Promise.all([cards.matchup('Ahri', 'Zed', 'mid'), cards.build('Ahri', 'mid', 'Zed')]),
    Promise.all(ROLES.map((r) => cards.tierList(r, 100))), cards.championPage('Yuumi', 'top').catch((e: Error) => e.message),
  ])
  expect(list.length).toBeGreaterThan(160)
  expect(list.filter((c) => !c.roles.length).map((c) => c.name)).toEqual([])
  expect(page).toMatchObject({ role: 'mid', champion: { name: 'Ahri' } })
  expect(page.matchups.length).toBeGreaterThan(20)
  expect(page.lengths.length && page.trends.length && page.place && page.build.spells?.icons.length).toBeTruthy()
  expect(page.build.runes?.page?.trees.map((x) => x.rows.flat().filter((r) => r.on).length)).toEqual([4, 2])
  expect(page.build.runes?.page?.shards.map((x) => x.filter((r) => r.on).length)).toEqual([1, 1, 1])
  expect(page.build.skillPath?.order).toHaveLength(15)
  expect(page.abilities.map((a) => a.key)).toEqual(['Passive', 'Q', 'W', 'E', 'R'])
  expect(tiers.every((t) => t.rows.length > 30)).toBe(true)
  console.log('an odd role gives', typeof rare === 'string' ? rare : [rare.role, rare.stats, rare.build.core.length])

  const [weak, mates, gold] = await Promise.all([cards.counterPicks('Ahri', 'mid'), cards.teammates('Ahri', 'mid', 'jungle'), cards.championPage('Ahri', 'mid', 'gold')])
  expect(weak.length && mates.length).toBeTruthy()
  expect(gold.stats!.games).not.toBe(page.stats!.games)
  expect([page.build.source, gold.build.source]).toEqual(['OP.GG, ranked, Emerald and above', 'OP.GG, ranked, Gold'])

  const [deep, into, ladder] = await Promise.all([cards.deep('Ahri', 'mid'), cards.deep('Ahri', 'mid', 'Zed'), cards.ladderGames('Ahri', 'NA')])
  expect(page.split[0]).toMatchObject({ role: 'mid' })
  expect(page.matchups.filter((m) => m.delta !== undefined && m.normal !== undefined).length).toBeGreaterThan(20)
  expect(deep.against.length).toBeGreaterThan(4)
  expect(deep.games).toBeGreaterThan(into.games)
  expect(deep.slots.length).toBeGreaterThan(3)
  expect(deep.spells.length && deep.skills.length && deep.starters.length && deep.boots.length && deep.paths.length && deep.pages.length).toBeTruthy()
  expect(deep.slots[0]!.reduce((a, s) => a + s.pickRate, 0)).toBeLessThanOrEqual(1.01)
  expect(deep.pages[0]).toMatchObject({ keystone: { name: deep.pages[0]!.names[0] }, ids: { runes: { length: 6 } } })
  expect(deep.grid!.primary.map((t) => t.rows.length)).toEqual([4, 4, 4, 4, 4])
  expect(deep.grid!.primary.flatMap((t) => t.rows.flat()).filter((r) => r.games).length).toBeGreaterThan(20)
  expect(into).toMatchObject({ single: true, against: ['Zed'] })
  expect(ladder.length).toBeGreaterThan(3)
  expect(ladder.every((g) => g.items.length && g.player)).toBe(true)

  // A made-up player, for screenshots.
  const ids = new Map((await dd.champions()).map((c) => [c.name, c.key]))
  const key = (n: string) => ids.get(n)!
  const others = ['Garen', 'Lee Sin', 'Jinx', 'Thresh', 'Darius', 'Viego', 'Zed', "Kai'Sa", 'Nautilus'].map(key)
  const played = ['Ahri', 'Ahri', 'Syndra', 'Ahri', 'Orianna', 'Syndra', 'Ahri', 'Viktor']
  const now = Date.now()
  const read = async (url: string): Promise<unknown> => {
    if (url.includes('match-history') && url.includes('/games/')) {
      const n = Number(url.split('/').pop())
      const raw = rawGame(n, n === 6, { win: n % 3 !== 2, champion: key(played[n - 1]!), kills: 3 + ((n * 5) % 9), deaths: 1 + ((n * 3) % 6), others, items: [3118, 4645, 3157, 3020, 3089, 3363] })
      return { ...raw, gameCreation: now - n * 5.3 * 3_600_000, queueId: n % 4 === 0 ? 400 : 420 }
    }
    if (url.includes('match-history')) return { games: { games: played.map((_, i) => ({ gameId: i + 1, gameType: 'MATCHED_GAME' })) } }
    if (url.includes('current-summoner')) return { puuid: 'me', gameName: 'Sample Player', tagLine: 'NA1', profileIconId: 29, summonerLevel: 214 }
    if (url.includes('ranked')) return { queueMap: { RANKED_SOLO_5x5: { tier: 'GOLD', division: 'II', leaguePoints: 47, wins: 38, losses: 33 } } }
    if (url.includes('mastery')) return ['Ahri', 'Syndra', 'Orianna', 'Viktor', 'Lux'].map((n, i) => ({ championId: key(n), championLevel: 12 - i, championPoints: 214_300 - i * 38_400 }))
    return [{ id: 420, name: 'Ranked Solo/Duo' }, { id: 400, name: 'Normal' }]
  }
  const p = new PlayerProfile(new Store(':memory:'), dd, () => {}, read)
  await p.sync()
  const facts = await Promise.all([championFacts(cards, 'Ahri', 'mid', undefined, ['Zed']), championFacts(cards, 'Ahri', 'mid', 'gold'), teammateFacts(cards, 'Ahri', 'mid', 'jungle'), tierFacts(cards, 'mid')])
  facts.push(playerFacts((await p.current())!))
  expect(facts.map((f) => f.name)).toEqual(['ahri_mid', 'ahri_mid_gold', 'ahri_mid_with_jungle', 'mid_tiers', 'my_games'])
  expect(facts[0]!.data).toMatchObject({ hardest: { length: 6 }, easiest: { length: 6 }, versus: [{ name: 'Zed' }], patches: { length: 10 } })
  for (const f of facts) expect(describeData(f.name, f.data).length, f.name).toBeLessThan(6500)
  expect(JSON.stringify(facts)).not.toMatch(/Sample Player/)
  fs.writeFileSync('spike/work/facts.json', JSON.stringify({ facts, pictures: await cards.pictures() }))
  fs.writeFileSync('spike/work/pages.json', JSON.stringify({ list, page, versus, tiers, weak, mates, deep, into, ladder: ladder.map((g, i) => ({ ...g, player: `Player ${(i % 6) + 1}` })), profile: await p.current(), detail: await p.detail(1) }))
}, 60_000)
