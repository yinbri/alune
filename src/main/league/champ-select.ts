import type { ChampSelect, Role } from '../../shared/types'
import type { Champion, DataDragon } from '../data/ddragon'
import type { LaneRow, Opgg } from '../data/opgg'
import type { Cards } from '../tools/cards'
import type { Picks } from './client'

/** Enemy roles are hidden, so guess your lane opponent: the pick most often played in your role. */
export function guessOpponent(enemies: Champion[], lane: LaneRow[]): Champion | null {
  const games = (c: Champion) => lane.find((r) => r.champion === c.name)?.play ?? 0
  const best = [...enemies].sort((a, b) => games(b) - games(a))[0]
  return best && games(best) > 0 ? best : null
}

/** Turns picks into cards, loading each matchup as soon as it's known. */
export class ChampSelectHelper {
  current: ChampSelect | null = null
  private picks: Picks | null = null
  private chosen: string | null = null
  private turn = 0

  constructor(private dd: DataDragon, private opgg: Opgg, private cards: Cards, private onChange: (c: ChampSelect | null) => void) {}

  update(picks: Picks | null): void {
    if (!picks) this.chosen = null
    this.picks = picks
    void this.refresh()
  }
  /** You can correct the guessed opponent. */
  choose(champion: string): void { this.chosen = champion; void this.refresh() }

  private publish(c: ChampSelect | null) { this.current = c; this.onChange(c) }

  private async refresh(): Promise<void> {
    const turn = ++this.turn
    const p = this.picks
    if (!p) return this.publish(null)
    try {
      const byKey = new Map((await this.dd.champions()).map((c) => [c.key, c]))
      const pick = (id: number | null) => (id ? (byKey.get(id) ?? null) : null)
      const you = pick(p.you)
      const enemies = p.enemies.map(pick).filter((c): c is Champion => !!c)
      const role: Role | null = p.role
      const lane = role ? await this.opgg.lane(role).catch(() => []) : []
      const opponent = enemies.find((e) => e.name === this.chosen) ?? guessOpponent(enemies, lane)
      const state: ChampSelect = {
        role, you: you && (await this.dd.championIcon(you)), opponent: opponent?.name ?? null, guessed: opponent?.name !== this.chosen,
        allies: await Promise.all(p.allies.map(pick).filter((c): c is Champion => !!c).map((c) => this.dd.championIcon(c))),
        enemies: await Promise.all(enemies.map((c) => this.dd.championIcon(c))), cards: [],
      }
      if (turn !== this.turn) return
      this.publish(state)
      if (!you || !role) return
      const cards = await Promise.all([
        opponent ? this.cards.matchup(you.name, opponent.name, role) : null, this.cards.build(you.name, role, opponent?.name),
      ])
      if (turn === this.turn) this.publish({ ...state, cards: cards.filter((c) => c !== null) })
    } catch (e) {
      if (turn === this.turn && this.current) this.publish({ ...this.current, error: (e as Error).message })
    }
  }
}

export function champSelectText(c: ChampSelect): string {
  const names = (l: { name: string }[]) => l.map((x) => x.name).join(', ') || 'none yet'
  return `CHAMP SELECT. You: ${c.you?.name ?? 'not picked'} ${c.role ?? 'role unknown'}. Allies: ${names(c.allies)}. Enemies shown so far: ${names(c.enemies)}.${c.opponent ? ` Likely lane opponent: ${c.opponent}${c.guessed ? ' (a guess)' : ''}.` : ''}`
}
