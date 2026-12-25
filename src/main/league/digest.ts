import type { GameState, PlayerState, Role, TeamState, YourDetail } from '../../shared/types'
import { ARENA, arenaState, arenaText, SWEEPER } from './arena-game'
import { estimateWorth, objectives, structureTeam } from './calc'
import { clock } from './clock'
import type { Rules } from './rules'
import { findYou, type LivePlayer, namesOf, type Snapshot, type Stats } from './snapshot'

const ROLE: Record<string, Role> = { TOP: 'top', JUNGLE: 'jungle', MIDDLE: 'mid', BOTTOM: 'adc', UTILITY: 'support' }
/** In Arena, League adds "(on cooldown)" to everyone's spells. That isn't passed on. */
const spellName = (s: string) => s.replace(/<i>.*?<\/i>/g, '').replace(/<[^>]+>/g, '').trim()

/** Your stats as short phrases, without the ones you have none of. */
function yourStats(s: Stats): string[] {
  const whole = (x: number) => String(Math.round(x)), percent = (x: number) => `${Math.round(x * 100)}%`
  const some = (x: number, text: string) => (x > 0.001 ? [text] : [])
  return [
    `health ${whole(s.currentHealth)}/${whole(s.maxHealth)}`, ...some(s.resourceMax, `${s.resourceType.toLowerCase() || 'resource'} ${whole(s.resourceValue)}/${whole(s.resourceMax)}`),
    `AD ${whole(s.attackDamage)}`, `AP ${whole(s.abilityPower)}`, `armor ${whole(s.armor)}`, `magic resist ${whole(s.magicResist)}`, `attack speed ${s.attackSpeed.toFixed(2)}`, `move speed ${whole(s.moveSpeed)}`,
    ...some(s.abilityHaste, `ability haste ${whole(s.abilityHaste)}`), ...some(s.critChance, `crit ${percent(s.critChance)}`), ...some(s.physicalLethality, `lethality ${whole(s.physicalLethality)}`),
    ...some(s.magicPenetrationFlat, `flat magic pen ${whole(s.magicPenetrationFlat)}`), ...some(s.lifeSteal, `life steal ${percent(s.lifeSteal)}`), ...some(s.omnivamp, `omnivamp ${percent(s.omnivamp)}`),
  ]
}

/** Turns Riot's raw data into the summary used by the overlay and the AI. Player names are left out on purpose. */
export function digest(s: Snapshot, itemGold: Map<number, number>, r: Rules): GameState | null {
  const me = findYou(s)
  if (!me) return null
  const time = s.gameData.gameTime
  const events = s.events.Events
  const teams = new Map(s.allPlayers.flatMap((p) => [...namesOf(p)].map((n) => [n, p.team] as const)))
  const teamOf = (n?: string) => teams.get(n ?? '')

  const player = (p: LivePlayer): PlayerState => ({
    champion: p.championName, role: ROLE[p.position] ?? null, level: p.level, kills: p.scores.kills, deaths: p.scores.deaths, assists: p.scores.assists, cs: p.scores.creepScore,
    items: p.items.filter((i) => i.itemID !== SWEEPER).map((i) => i.displayName), itemGold: p.items.reduce((sum, i) => sum + (itemGold.get(i.itemID) ?? i.price) * i.count, 0),
    respawnIn: p.isDead ? Math.ceil(p.respawnTimer) : 0, vision: Math.round(p.scores.wardScore),
    ...(p.summonerSpells && { spells: [spellName(p.summonerSpells.summonerSpellOne.displayName), spellName(p.summonerSpells.summonerSpellTwo.displayName)] }),
    ...(p.runes && { runes: `${p.runes.keystone.displayName} + ${p.runes.secondaryRuneTree.displayName}` }),
  })
  const firstBlood = teamOf(events.find((e) => e.EventName === 'ChampionKill' && teamOf(e.KillerName))?.KillerName)
  const inhibitorsBack = (side: 'ORDER' | 'CHAOS') => events.filter((e) => e.EventName === 'InhibKilled' && structureTeam(e.InhibKilled ?? '') === side
    && !events.some((x) => x.EventName === 'InhibRespawned' && x.InhibRespawned === e.InhibKilled && x.EventTime > e.EventTime)).map((e) => e.EventTime + r.timers.inhibitor.respawn).filter((back) => back > time)
  const team = (side: 'ORDER' | 'CHAOS'): TeamState => {
    const players = s.allPlayers.filter((p) => p.team === side).map(player)
    return {
      players, itemGold: players.reduce((a, p) => a + p.itemGold, 0), kills: players.reduce((a, p) => a + p.kills, 0),
      dragons: events.filter((e) => e.EventName === 'DragonKill' && teamOf(e.KillerName) === side).map((e) => e.DragonType ?? 'Dragon'),
      barons: events.filter((e) => e.EventName === 'BaronKill' && teamOf(e.KillerName) === side).length,
      turrets: events.filter((e) => e.EventName === 'TurretKilled' && structureTeam(e.TurretKilled ?? '') !== side).length,
      inhibitorsBack: s.gameData.gameMode === 'CLASSIC' ? inhibitorsBack(side) : [],
      steals: events.filter((e) => e.Stolen === 'True' && teamOf(e.KillerName) === side).length, aces: events.filter((e) => e.EventName === 'Ace' && e.AcingTeam === side).length, firstBlood: firstBlood === side,
    }
  }
  const yours = team(me.team)
  const enemy = team(me.team === 'ORDER' ? 'CHAOS' : 'ORDER')
  // Other modes use different numbers, so timers and bounties are only given for the normal map.
  const standard = s.gameData.gameMode === 'CLASSIC'
  const { championStats, abilities, fullRunes } = s.activePlayer
  const detail: YourDetail = {
    stats: championStats ? yourStats(championStats) : [], runes: fullRunes?.generalRunes.map((x) => x.displayName) ?? [],
    abilities: abilities ? (['Q', 'W', 'E', 'R'] as const).map((k) => `${k}${abilities[k]?.abilityLevel ?? 0}`).join(' ') : null,
  }
  if (s.gameData.gameMode === ARENA) {
    const a = arenaState(s.allPlayers, events, me, player)
    const side = (players: PlayerState[]): TeamState => ({ players, itemGold: players.reduce((n, p) => n + p.itemGold, 0), kills: players.reduce((n, p) => n + p.kills, 0), dragons: [], barons: 0, turrets: 0 })
    return { mode: ARENA, standard: false, time, unspent: Math.floor(s.activePlayer.currentGold), you: a.you, detail, yours: side(a.yours), enemy: side(a.others), objectives: [], worth: null, arena: a.arena }
  }
  const lead = (yours.itemGold - enemy.itemGold) / Math.max(1, enemy.itemGold)
  return {
    mode: s.gameData.gameMode, standard, time, unspent: Math.floor(s.activePlayer.currentGold), you: player(me), detail, yours, enemy,
    objectives: standard ? objectives(events, time, r, teamOf) : [],
    worth: standard ? estimateWorth(me, s.allPlayers, events, time, lead, r) : null,
  }
}

/** The live game as short text for the AI. */
export function gameText(g: GameState, augments: string[] = []): string {
  if (g.arena) return arenaText(g, augments)
  const line = (p: PlayerState) => `${p.champion}${p.role ? ` ${p.role}` : ''} L${p.level} ${p.kills}/${p.deaths}/${p.assists} ${p.cs}cs ${p.itemGold}g items${p.respawnIn ? ` DEAD ${p.respawnIn}s` : ''} [${p.items.join(', ')}]${[p.spells?.join('/'), p.runes, p.vision !== undefined && `vision ${p.vision}`].filter(Boolean).map((x) => `, ${x}`).join('')}`
  const team = (t: TeamState) => `${t.itemGold} item gold, ${t.kills} kills, ${t.turrets} turrets, dragons: ${t.dragons.join(', ') || 'none'}, barons: ${t.barons}${t.steals ? `, objective steals: ${t.steals}` : ''}${t.aces ? `, aces: ${t.aces}` : ''}${t.firstBlood ? ', got first blood' : ''}${t.inhibitorsBack?.length ? `, OWN INHIBITOR DOWN, back at ${t.inhibitorsBack.map(clock).join(' and ')}` : ''}`
  return [
    `LIVE GAME at ${clock(g.time)}, mode ${g.mode}. Item gold is the value of visible items, not total gold.`,
    `YOU: ${line(g.you)}. Unspent gold ${g.unspent}.`,
    ...(g.detail?.stats.length ? [`YOUR STATS: ${g.detail.stats.join(', ')}.`] : []),
    ...(g.detail?.abilities ? [`YOUR ABILITY RANKS: ${g.detail.abilities}.`] : []),
    ...(g.detail?.runes.length ? [`YOUR RUNES: ${g.detail.runes.join(', ')}.`] : []),
    g.worth ? `Estimated gold for killing you: ${g.worth.low === g.worth.high ? g.worth.low : `${g.worth.low} to ${g.worth.high}, leaning ${g.worth.leaning}`}.` : 'Bounties and timers are not calculated in this mode.',
    `YOUR TEAM: ${team(g.yours)}`, ...g.yours.players.filter((p) => p.champion !== g.you.champion).map((p) => `- ${line(p)}`),
    `ENEMY TEAM: ${team(g.enemy)}`, ...g.enemy.players.map((p) => `- ${line(p)}`),
    ...(g.objectives.length ? [`OBJECTIVES: ${g.objectives.map((o) => `${o.name} ${o.up ? 'is up now' : `at ${clock(o.at)}`}`).join('; ')}`] : []),
  ].join('\n')
}
