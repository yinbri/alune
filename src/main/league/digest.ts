import type { GameState, PlayerState, Role, TeamState } from '../../shared/types'
import { estimateWorth, objectives, structureTeam } from './calc'
import type { Rules } from './rules'
import { findYou, type LivePlayer, namesOf, type Snapshot } from './snapshot'

const ROLE: Record<string, Role> = { TOP: 'top', JUNGLE: 'jungle', MIDDLE: 'mid', BOTTOM: 'adc', UTILITY: 'support' }
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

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
    items: p.items.map((i) => i.displayName), itemGold: p.items.reduce((sum, i) => sum + (itemGold.get(i.itemID) ?? i.price) * i.count, 0),
    respawnIn: p.isDead ? Math.ceil(p.respawnTimer) : 0,
  })
  const team = (side: 'ORDER' | 'CHAOS'): TeamState => {
    const players = s.allPlayers.filter((p) => p.team === side).map(player)
    return {
      players, itemGold: players.reduce((a, p) => a + p.itemGold, 0), kills: players.reduce((a, p) => a + p.kills, 0),
      dragons: events.filter((e) => e.EventName === 'DragonKill' && teamOf(e.KillerName) === side).map((e) => e.DragonType ?? 'Dragon'),
      barons: events.filter((e) => e.EventName === 'BaronKill' && teamOf(e.KillerName) === side).length,
      turrets: events.filter((e) => e.EventName === 'TurretKilled' && structureTeam(e.TurretKilled ?? '') !== side).length,
    }
  }
  const yours = team(me.team)
  const enemy = team(me.team === 'ORDER' ? 'CHAOS' : 'ORDER')
  // Other modes use different numbers, so timers and bounties are only given for the normal map.
  const standard = s.gameData.gameMode === 'CLASSIC'
  const lead = (yours.itemGold - enemy.itemGold) / Math.max(1, enemy.itemGold)
  return {
    mode: s.gameData.gameMode, standard, time, unspent: Math.floor(s.activePlayer.currentGold), you: player(me), yours, enemy,
    objectives: standard ? objectives(events, time, r, teamOf) : [],
    worth: standard ? estimateWorth(me, s.allPlayers, events, time, lead, r) : null,
  }
}

/** The live game as short text for the AI. */
export function gameText(g: GameState): string {
  const line = (p: PlayerState) => `${p.champion}${p.role ? ` ${p.role}` : ''} L${p.level} ${p.kills}/${p.deaths}/${p.assists} ${p.cs}cs ${p.itemGold}g items${p.respawnIn ? ` DEAD ${p.respawnIn}s` : ''} [${p.items.join(', ')}]`
  const team = (t: TeamState) => `${t.itemGold} item gold, ${t.kills} kills, ${t.turrets} turrets, dragons: ${t.dragons.join(', ') || 'none'}, barons: ${t.barons}`
  return [
    `LIVE GAME at ${clock(g.time)}, mode ${g.mode}. Item gold is the value of visible items, not total gold.`,
    `YOU: ${line(g.you)}. Unspent gold ${g.unspent}.`,
    g.worth ? `Estimated gold for killing you: ${g.worth.low === g.worth.high ? g.worth.low : `${g.worth.low} to ${g.worth.high}, leaning ${g.worth.leaning}`}.` : 'Bounties and timers are not calculated in this mode.',
    `YOUR TEAM: ${team(g.yours)}`, ...g.yours.players.filter((p) => p.champion !== g.you.champion).map((p) => `- ${line(p)}`),
    `ENEMY TEAM: ${team(g.enemy)}`, ...g.enemy.players.map((p) => `- ${line(p)}`),
    ...(g.objectives.length ? [`OBJECTIVES: ${g.objectives.map((o) => `${o.name} ${o.up ? 'can be up now' : `at ${clock(o.at)}`}`).join('; ')}`] : []),
  ].join('\n')
}
