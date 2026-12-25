import type { GameState, PlayerState } from '../../shared/types'
import { clock } from './clock'
import { type LiveEvent, type LivePlayer, namesOf } from './snapshot'

/** Riot's name for Arena. */
export const ARENA = 'CHERRY'
/** Everyone gets this trinket, so it says nothing. */
export const SWEEPER = 3348

/** Players on a team, by how many are in the game. Null for a size this app doesn't know. */
const teamSize = (players: number) => ({ 16: 2, 18: 3 } as Record<number, number>)[players] ?? null

/**
 * Works out Arena's teams. League lists everyone on one side, but only teammates share a kill.
 * Players are told apart by their place in the list, because two can play the same champion.
 */
export function arenaTeams(players: LivePlayer[], events: LiveEvent[]): number[][] {
  const at = new Map<string, number | null>()
  // A short name that two players share can't be trusted.
  players.forEach((p, i) => namesOf(p).forEach((n) => at.set(n, at.has(n) ? null : i)))
  const size = teamSize(players.length)
  const team = players.map((_, i) => [i])
  for (const e of events) {
    if (e.EventName !== 'ChampionKill') continue
    const together = [e.KillerName, ...(e.Assisters ?? [])].map((n) => at.get(n ?? '')).filter((i) => i !== undefined && i !== null)
    for (const i of together.slice(1)) {
      const [a, b] = [team[together[0]!]!, team[i]!]
      if (a === b || (size && a.length + b.length > size)) continue
      a.push(...b)
      for (const j of b) team[j] = a
    }
  }
  return [...new Set(team)].map((t) => t.sort((a, b) => a - b))
}

export function arenaState(players: LivePlayer[], events: LiveEvent[], me: LivePlayer, state: (p: LivePlayer) => PlayerState) {
  const teams = arenaTeams(players, events)
  const you = players.indexOf(me)
  const mine = teams.find((t) => t.includes(you))!
  const states = players.map(state)
  const pick = (t: number[]) => t.map((i) => states[i]!)
  const others = teams.filter((t) => t !== mine)
  return {
    you: states[you]!, yours: [states[you]!, ...pick(mine.filter((i) => i !== you))], others: others.flatMap(pick),
    arena: { teamSize: teamSize(players.length), teams: others.filter((t) => t.length > 1).map(pick), unplaced: others.filter((t) => t.length === 1).flatMap(pick) },
  }
}

/** An Arena game as short text for the AI. `augments` are the ones the player told the app about. */
export function arenaText(g: GameState, augments: string[]): string {
  const a = g.arena!
  const line = (p: PlayerState) => `${p.champion} L${p.level} ${p.kills}/${p.deaths}/${p.assists} ${p.itemGold}g items${p.respawnIn ? ' DEAD' : ''} [${p.items.join(', ')}]${p.spells ? `, ${p.spells.join('/')}` : ''}`
  const missing = a.teamSize ? a.teamSize - g.yours.players.length : 0
  return [
    `LIVE ARENA GAME at ${clock(g.time)}${a.teamSize ? `, teams of ${a.teamSize}` : ''}. Item gold is the value of visible items, not total gold.`,
    `YOU: ${line(g.you)}. Unspent gold ${g.unspent}.`,
    ...(g.detail?.stats.length ? [`YOUR STATS: ${g.detail.stats.join(', ')}.`] : []),
    ...(g.detail?.abilities ? [`YOUR ABILITY RANKS: ${g.detail.abilities}.`] : []),
    `YOUR AUGMENTS: ${augments.length ? `${augments.join(', ')} (entered by the player, may be incomplete)` : 'not known. The player has not entered any'}.`,
    `YOUR TEAMMATES: ${g.yours.players.length > 1 ? '' : 'none known yet'}${missing > 0 ? ` (${missing} not known yet, because teams are worked out from shared kills)` : ''}`, ...g.yours.players.slice(1).map((p) => `- ${line(p)}`),
    ...a.teams.flatMap((t, i) => [`OTHER TEAM ${i + 1}${a.teamSize && t.length < a.teamSize ? ' (someone missing)' : ''}:`, ...t.map((p) => `- ${line(p)}`)]),
    ...(a.unplaced.length ? ['TEAM NOT KNOWN YET (any of these could be on any team, yours too if it has gaps):', ...a.unplaced.map((p) => `- ${line(p)}`)] : []),
    'NOT VISIBLE TO THE APP: the round, team health, who you fight next, which augments are on offer, and other players’ augments.',
  ].join('\n')
}
