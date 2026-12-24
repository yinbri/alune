import fs from 'node:fs'
import { describe as group, expect, test } from 'vitest'
import { baseKillGold, estimateWorth, objectives } from '../src/main/league/calc'
import { digest, gameText } from '../src/main/league/digest'
import { rulesSchema } from '../src/main/league/rules'
import { type LiveEvent, snapshotSchema } from '../src/main/league/snapshot'
import { game, type Scenario } from './mock-game'

const rules = rulesSchema.parse(JSON.parse(fs.readFileSync('knowledge/rules.json', 'utf8')))
const gold = new Map([[3118, 2700], [3020, 1100], [4645, 3200], [1056, 400]])
const state = (k: Scenario) => digest(snapshotSchema.parse(game(k)), gold, rules)!

test('base kill gold follows level', () => {
  expect([1, 6, 7, 12, 18, 20].map((l) => baseKillGold(l, rules))).toEqual([300, 300, 310, 360, 420, 420])
})

group('worth', () => {
  const s = snapshotSchema.parse(game('early'))
  const me = { ...s.allPlayers[0]!, level: 1, scores: { kills: 0, deaths: 0, assists: 0, creepScore: 0, wardScore: 0 } }
  const players = [me, ...s.allPlayers.slice(1).map((p) => ({ ...p, level: 1 }))]
  const worth = (events: LiveEvent[], lead = 0) => estimateWorth(me, players, events, 1000, lead, rules)
  const kill = (EventTime: number, KillerName: string, VictimName: string, Assisters: string[] = []) => ({ EventName: 'ChampionKill', EventTime, KillerName, VictimName, Assisters })

  test('fresh player is worth the base', () => expect(worth([])).toMatchObject({ low: 300, high: 300, bounty: 0 }))
  test('a 300 gold solo death makes the next worth about 214', () => expect(worth([kill(100, 'Player5', 'Player0')])).toMatchObject({ low: 210, high: 210 }))
  test('kills raise the top of the range only', () => {
    // 400 + 300 + 300 gold from kills = 333 bounty, minus the unpaid 100.
    expect(worth([kill(100, 'Player0', 'Player5'), kill(200, 'Player0', 'Player6'), kill(300, 'Player0', 'Player7')], 0.2)).toMatchObject({ low: 300, high: 530, bounty: 230, leaning: 'high' })
  })
  test('an execute changes nothing', () => expect(worth([kill(100, 'Turret_T2_L_03_A', 'Player0')])).toMatchObject({ low: 300, high: 300 }))
  test('value never drops below the floor', () => expect(worth([1, 2, 3, 4, 5, 6, 7, 8].map((t) => kill(t, 'Player5', 'Player0'))).low).toBeGreaterThanOrEqual(100))
})

group('objectives', () => {
  const at = (events: LiveEvent[], time: number) => Object.fromEntries(objectives(events, time, rules, (n) => (n === 'a' ? 'ORDER' : n === 'b' ? 'CHAOS' : undefined)).map((o) => [o.name, o.at]))
  const drake = (EventTime: number, KillerName: string, DragonType = 'Fire') => ({ EventName: 'DragonKill', EventTime, KillerName, DragonType })
  test('starting timers', () => expect(at([], 0)).toEqual({ Dragon: 300, Voidgrubs: 480, 'Rift Herald': 900, Baron: 1200 }))
  test('dragon and baron respawn', () => expect(at([drake(400, 'a'), { EventName: 'BaronKill', EventTime: 1300, KillerName: 'b' }], 1400)).toMatchObject({ Dragon: 700, Baron: 1660 }))
  test('fourth drake for one team starts Elder', () => {
    const mixed = [drake(300, 'a'), drake(600, 'b'), drake(900, 'a'), drake(1200, 'a')]
    expect(at(mixed, 1300)).toHaveProperty('Dragon', 1500)
    expect(at([...mixed, drake(1500, 'a')], 1600)).toHaveProperty('Elder Dragon', 1860)
    expect(at([...mixed, drake(1500, 'a'), drake(1900, 'b', 'Elder')], 2000)).toHaveProperty('Elder Dragon', 2260)
  })
})

group('digest', () => {
  test('adds up item gold per team', () => {
    expect(state('even').yours.itemGold).toBe(state('even').enemy.itemGold)
    expect(state('ahead').yours.itemGold).toBe(5 * 7000)
    expect(state('ahead').enemy.itemGold).toBe(5 * 1500)
    expect(state('ahead').unspent).toBe(1340)
  })
  test('being ahead is worth more than being behind', () => expect(state('ahead').worth!.high).toBeGreaterThan(state('behind').worth!.high))
  test('never passes player names on', () => { expect(JSON.stringify(state('ahead'))).not.toContain('Player'); expect(gameText(state('ahead'))).not.toContain('Player') })
  test('the AI gets your stats, ranks and runes, and everyone\'s spells', () => {
    const said = gameText(state('ahead'))
    expect(said).toContain('health 610/1730, mana 402/1108')
    expect(said).toContain('armor 62')
    expect(said).toContain('Q5 W3 E1 R2')
    expect(said).toContain('Taste of Blood')
    expect(said).toMatch(/- Zed mid .*Flash\/Ignite, Electrocute \+ Sorcery, vision 5/)
    // Stats you have none of are left out.
    expect(said).not.toMatch(/lethality|crit/)
  })
  test('counts steals, aces, first blood and inhibitors that are down', () => {
    const raw = game('ahead')
    const more = [{ EventName: 'InhibKilled', EventTime: 1000, InhibKilled: 'Barracks_T2_R1', KillerName: 'Player0' }, { EventName: 'InhibKilled', EventTime: 700, InhibKilled: 'Barracks_T2_L1', KillerName: 'Player0' }, { EventName: 'Ace', EventTime: 1010, Acer: 'Player0', AcingTeam: 'ORDER' }, { EventName: 'HeraldKill', EventTime: 1020, KillerName: 'Player7', Stolen: 'True' }]
    const g = digest(snapshotSchema.parse({ ...raw, events: { Events: [...raw.events.Events, ...more] } }), gold, rules)!
    // The one from 11:40 is already back.
    expect(g.enemy).toMatchObject({ inhibitorsBack: [1300], steals: 1, firstBlood: false })
    expect(g.yours).toMatchObject({ inhibitorsBack: [], aces: 1, firstBlood: true })
    expect(gameText(g)).toMatch(/ENEMY TEAM: .*OWN INHIBITOR DOWN, back at 21:40/)
  })
  test('missing or odd extra detail never stops the rest', () => {
    const raw = game('ahead')
    const odd = { ...raw, activePlayer: { ...raw.activePlayer, championStats: 'soon', abilities: undefined, fullRunes: {} }, allPlayers: raw.allPlayers.map((p) => ({ ...p, runes: {}, summonerSpells: undefined })) }
    const g = digest(snapshotSchema.parse(odd), gold, rules)!
    expect(g.yours.itemGold).toBe(5 * 7000)
    expect(gameText(g)).not.toMatch(/YOUR STATS|YOUR RUNES|undefined/)
  })
  test('other modes get no timers or bounty', () => {
    const s = snapshotSchema.parse({ ...game('even'), gameData: { gameMode: 'ARAM', gameTime: 900 } })
    expect(digest(s, gold, rules)).toMatchObject({ standard: false, worth: null, objectives: [] })
  })
})
