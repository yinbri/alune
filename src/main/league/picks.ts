import type { PickChoice, Rate, Role } from '../../shared/types'

export type Damage = 'physical' | 'magic' | 'mixed'
export interface Shape { damage: Damage; frontline: boolean }
/** Riot rates each champion's attack and magic from 1 to 10. A clear gap says which damage they mostly deal. */
export const shapeOf = (c: { tags: string[]; info: { attack: number; magic: number } }): Shape =>
  ({ damage: c.info.magic >= c.info.attack + 2 ? 'magic' : c.info.attack >= c.info.magic + 2 ? 'physical' : 'mixed', frontline: c.tags.includes('Tank') })

export interface Candidate extends Rate, Shape { name: string; tier: number }
export interface Draft {
  role: Role
  /** Everyone played in this role, from the tier list. */
  candidates: Candidate[]
  /** Picked or banned, so not on offer. */
  taken: Set<string>
  /** The lane opponent, and how each candidate does against them. */
  lane?: { name: string; against: Map<string, Rate> }
  /** Teammates who have picked, and how each candidate does beside them. */
  allies: (Shape & { name: string; with: Map<string, Rate> })[]
  /** Your own results, by champion. */
  mine: Map<string, { games: number; wins: number; mastery?: number }>
}

const SHOWN = 3
/** Too rarely played in the role to trust the numbers. */
const FEW = 300
/** A sample counts for half at 500 games, which is where the app starts calling a number solid. */
const trust = (games: number) => games / (games + 500)
const pct = (n: number) => `${(n * 100).toFixed(1)}%`
const count = (n: number) => n.toLocaleString('en-US')
const ROLE: Record<Role, string> = { top: 'top', jungle: 'jungle', mid: 'mid', adc: 'bot', support: 'support' }

interface Scored extends PickChoice { score: number }

/**
 * Ranks what you could pick. Every number is a real win rate, and the score only adds them up:
 * how the champion does in the role, into your lane opponent, beside your teammates, and whether it gives the team something it lacks.
 * "Suggested" keeps to champions you've played and adds your own results. Nothing here is a prediction of this game.
 */
export function rankPicks(d: Draft): { suggested: PickChoice[]; optimal: PickChoice[] } {
  const team = d.allies
  const lacks = team.length >= 2 ? {
    magic: team.every((a) => a.damage === 'physical'), physical: team.every((a) => a.damage === 'magic'),
    frontline: team.every((a) => !a.frontline) && d.role !== 'mid' && d.role !== 'adc',
  } : { magic: false, physical: false, frontline: false }

  const score = (c: Candidate): Scored => {
    const parts: { points: number; text: string }[] = []
    let points = (c.winRate - 0.5) * 100
    const versus = d.lane?.against.get(c.name)
    if (d.lane && versus && versus.games >= 50) {
      const gain = (versus.winRate - c.winRate) * 100 * trust(versus.games)
      points += gain
      parts.push({ points: Math.abs(gain) + 1, text: `${versus.winRate >= 0.5 ? 'Wins' : 'Wins only'} ${pct(versus.winRate)} of games into ${d.lane.name} (${count(versus.games)} games).` })
    }
    for (const a of team) {
      const r = a.with.get(c.name)
      if (!r || r.games < 50) continue
      const gain = (r.winRate - c.winRate) * 100 * trust(r.games) * 0.5
      points += gain
      if (Math.abs(r.winRate - c.winRate) >= 0.01) parts.push({ points: Math.abs(gain), text: `${pct(r.winRate)} win rate beside ${a.name}, ${r.winRate > c.winRate ? 'above' : 'below'} their usual ${pct(c.winRate)}.` })
    }
    if (lacks.magic && c.damage === 'magic') { points += 1.5; parts.push({ points: 1.5, text: 'Adds the magic damage your team is missing, so the enemy can’t just build armor.' }) }
    if (lacks.physical && c.damage === 'physical') { points += 1.5; parts.push({ points: 1.5, text: 'Adds the physical damage your team is missing, so the enemy can’t just build magic resist.' }) }
    if (lacks.frontline && c.frontline) { points += 1.5; parts.push({ points: 1.5, text: 'Gives your team the frontline it doesn’t have yet.' }) }
    const reasons = [...parts.sort((a, b) => b.points - a.points).map((p) => p.text), `${pct(c.winRate)} win rate ${ROLE[d.role]} this patch over ${count(c.games)} games.`]
    return { name: c.name, icon: '', winRate: c.winRate, games: c.games, tier: c.tier, reasons: reasons.slice(0, 3), ...(versus && versus.games >= 50 && { versus }), score: points }
  }

  const open = d.candidates.filter((c) => !d.taken.has(c.name))
  const best = (list: Scored[]) => list.sort((a, b) => b.score - a.score).slice(0, SHOWN).map(({ score: _, ...p }) => p)
  const optimal = best(open.filter((c) => c.games >= FEW).map(score))
  const suggested = best(open.flatMap((c) => {
    const me = d.mine.get(c.name)
    if (!me || (!me.games && !me.mastery)) return []
    const s = score(c)
    // Your own win rate is pulled towards even, so three lucky games don't outrank thirty good ones.
    const won = me.games ? ((me.wins + 1) / (me.games + 2) - 0.5) * 100 * (me.games / (me.games + 10)) : 0
    const own = me.games ? `You’ve won ${me.wins} of your ${me.games} saved ${me.games === 1 ? 'game' : 'games'} on ${c.name}.` : `One of your most played champions (mastery ${me.mastery}).`
    return [{ ...s, yours: me, reasons: [own, ...s.reasons].slice(0, 3), score: s.score + won * 0.5 + Math.min(me.games, 20) * 0.15 + (me.mastery ? 1 : 0) }]
  }))
  return { suggested, optimal }
}
