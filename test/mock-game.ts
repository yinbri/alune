import http from 'node:http'

const names = [['Ahri', 'MIDDLE'], ['Garen', 'TOP'], ['Vi', 'JUNGLE'], ['Jinx', 'BOTTOM'], ['Thresh', 'UTILITY'], ['Zed', 'MIDDLE'], ['Darius', 'TOP'], ['Lee Sin', 'JUNGLE'], ['Caitlyn', 'BOTTOM'], ['Lulu', 'UTILITY']] as const
export type Scenario = 'early' | 'even' | 'ahead' | 'behind'
const kill = (EventTime: number, KillerName: string, VictimName: string, Assisters: string[] = []) => ({ EventName: 'ChampionKill', EventTime, KillerName, VictimName, Assisters })
const drake = (EventTime: number, KillerName: string, DragonType: string) => ({ EventName: 'DragonKill', EventTime, KillerName, DragonType, Stolen: 'False', Assisters: [] })

/** Fake live game data in Riot's format. "Player0" is you, on Ahri. */
export function game(kind: Scenario) {
  const time = { early: 200, even: 900, ahead: 1100, behind: 1100 }[kind]
  const events = {
    early: [],
    even: [kill(400, 'Player0', 'Player5'), kill(600, 'Player5', 'Player0')],
    ahead: [kill(300, 'Player0', 'Player5'), kill(500, 'Player0', 'Player7', ['Player2']), kill(700, 'Player0', 'Player5'), kill(900, 'Player0', 'Player8'), drake(420, 'Player2', 'Fire'), drake(800, 'Player2', 'Earth')],
    behind: [kill(300, 'Player5', 'Player0'), kill(500, 'Player5', 'Player0', ['Player7']), kill(700, 'Player7', 'Player0'), drake(420, 'Player7', 'Fire')],
  }[kind]
  const item = (itemID: number, displayName: string) => ({ itemID, displayName, count: 1, price: 0, slot: 0 })
  const strong = [item(3118, 'Malignance'), item(3020, "Sorcerer's Shoes"), item(4645, 'Shadowflame')]
  const weak = [item(1056, "Doran's Ring"), item(3020, "Sorcerer's Shoes")]
  const tally = (i: number) => ({
    kills: events.filter((e) => e.EventName === 'ChampionKill' && e.KillerName === `Player${i}`).length,
    deaths: events.filter((e) => 'VictimName' in e && e.VictimName === `Player${i}`).length,
    assists: events.filter((e) => 'VictimName' in e && e.Assisters.includes(`Player${i}`)).length,
    creepScore: Math.round((time / 60) * (i % 5 === 4 ? 1 : 7)), wardScore: 5,
  })
  return {
    activePlayer: {
      championStats: { abilityPower: 212.4, armor: 61.7, attackDamage: 78, attackSpeed: 0.79, abilityHaste: 35, critChance: 0, currentHealth: 610.2, maxHealth: 1730, magicResist: 42, moveSpeed: 375, resourceType: 'MANA', resourceValue: 402, resourceMax: 1108, magicPenetrationFlat: 12, physicalLethality: 0, lifeSteal: 0 },
      abilities: { Passive: { displayName: 'Essence Theft' }, Q: { abilityLevel: 5 }, W: { abilityLevel: 3 }, E: { abilityLevel: 1 }, R: { abilityLevel: 2 } },
      fullRunes: { generalRunes: ['Electrocute', 'Taste of Blood', 'Eyeball Collection', 'Ultimate Hunter', 'Manaflow Band', 'Transcendence'].map((displayName) => ({ displayName })) },
      currentGold: 1340.6, level: kind === 'early' ? 3 : 11, riotId: 'Player0#NA1', summonerName: 'Player0#NA1' },
    allPlayers: names.map(([championName, position], i) => ({
      championName, position, team: i < 5 ? 'ORDER' : 'CHAOS', level: kind === 'early' ? 3 : 11, isDead: kind === 'ahead' && i === 7, respawnTimer: kind === 'ahead' && i === 7 ? 14.2 : 0,
      riotId: `Player${i}#NA1`, riotIdGameName: `Player${i}`, summonerName: `Player${i}#NA1`, scores: tally(i),
      runes: { keystone: { displayName: 'Electrocute' }, primaryRuneTree: { displayName: 'Domination' }, secondaryRuneTree: { displayName: 'Sorcery' } },
      summonerSpells: { summonerSpellOne: { displayName: 'Flash' }, summonerSpellTwo: { displayName: position === 'JUNGLE' ? 'Smite' : i === 5 ? 'Ignite' : i === 9 ? 'Exhaust' : 'Teleport' } },
      items: kind === 'early' ? [item(1056, "Doran's Ring")] : kind === 'even' || (kind === 'ahead') === i < 5 ? strong : weak,
    })),
    events: { Events: events.map((e, EventID) => ({ EventID, ...e })) },
    gameData: { gameMode: 'CLASSIC', gameTime: time, mapName: 'Map11', mapNumber: 11, mapTerrain: 'Default' },
  }
}

const LOBBY = ['Katarina', 'Talon', 'Akali', 'Illaoi', 'Blitzcrank', 'Draven', 'Aatrox', 'Rell', 'Singed', 'Illaoi', 'Master Yi', 'Braum', 'Ezreal', 'Swain', 'Jhin', 'Mordekaiser', 'Caitlyn', 'Lulu']
/**
 * An Arena game, laid out like a real one: 18 players all on one side, two of them on the same champion.
 * "Player0" is you, on Katarina, with Jhin and Mordekaiser. Nobody has shared a kill with Lulu yet.
 */
export function arenaGame() {
  const kills = [kill(101, 'Player1', 'Player3', ['Player2', 'Player16']), kill(105, 'Player4', 'Player16', ['Player3', 'Player8']), kill(106, 'Player7', 'Player17', ['Player5', 'Player6']), kill(109, 'Player0', 'Player11', ['Player14', 'Player15']),
    kill(118, 'Player10', 'Player5', ['Player9']), { ...kill(132, '', 'Player16'), KillerName: 'RingOfFire' }, kill(266, 'Player13', 'Player9', ['Player11', 'Player12'])]
  const item = (itemID: number, displayName: string, price: number) => ({ itemID, displayName, count: 1, price, slot: 0 })
  const base = game('early')
  return {
    ...base,
    activePlayer: { ...base.activePlayer, fullRunes: {}, currentGold: 750, level: 11 },
    allPlayers: LOBBY.map((championName, i) => ({
      championName, position: 'NONE', team: 'ORDER', level: i ? 9 : 11, isDead: false, respawnTimer: 0, riotId: `Player${i}#NA1`, riotIdGameName: `Player${i}`, summonerName: `Player${i}#NA1`, runes: null,
      scores: { kills: kills.filter((k) => k.KillerName === `Player${i}`).length, deaths: kills.filter((k) => k.VictimName === `Player${i}`).length, assists: kills.filter((k) => k.Assisters.includes(`Player${i}`)).length, creepScore: 0, wardScore: 0 },
      summonerSpells: { summonerSpellOne: { displayName: i === 13 ? 'Vanish' : 'Flee' }, summonerSpellTwo: { displayName: 'Flash <i>(on cooldown)</i>' } },
      items: [item(223020, "Sorcerer's Shoes", 500), item(446671, 'Galeforce', 2750), item(3348, 'Arcane Sweeper', 0)],
    })),
    events: { Events: kills.map((e, EventID) => ({ EventID, ...e })) },
    gameData: { gameMode: 'CHERRY', gameTime: 420, mapName: 'Map30', mapNumber: 30, mapTerrain: 'Default' },
  }
}

export function serveGame(kind: () => Scenario, port = 0): Promise<{ url: string; close(): void }> {
  const server = http.createServer((_q, r) => r.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(game(kind()))))
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}/liveclientdata/allgamedata`, close: () => server.close() })))
}
