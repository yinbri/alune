import { type ChampSelect, type PicksCard, type Profile, type Rate, type Role, ROLES, type Seat } from '../../shared/types'
import type { Champion, DataDragon } from '../data/ddragon'
import type { LaneRow, Opgg } from '../data/opgg'
import type { Cards } from '../tools/cards'
import type { Picks } from './client'
import { rankPicks, shapeOf } from './picks'

/** Enemy roles are hidden, so guess them all at once: the split where everyone is as close as possible to their usual role. */
export function guessRoles(enemies: Champion[], lanes: Map<Role, LaneRow[]>, sure?: { champion: string; role: Role }): Map<string, Role> {
  const play = (c: Champion, r: Role) => lanes.get(r)?.find((x) => x.champion === c.name)?.play ?? 0
  // Champions nobody plays in any known role can't be guessed.
  const known = enemies.filter((c) => c.name === sure?.champion || ROLES.some((r) => play(c, r)))
  let best = { score: -Infinity, roles: new Map<string, Role>() }
  const place = (i: number, score: number, roles: Map<string, Role>) => {
    const c = known[i]
    if (!c) { if (score > best.score) best = { score, roles }; return }
    const all = ROLES.reduce((n, r) => n + play(c, r), 0)
    for (const r of ROLES) {
      if ([...roles.values()].includes(r) || (sure && (c.name === sure.champion) !== (r === sure.role))) continue
      place(i + 1, score + Math.log((all ? play(c, r) / all : 0) + 0.001), new Map(roles).set(c.name, r))
    }
  }
  place(0, 0, new Map())
  return best.roles
}

const order = (s: Seat) => (s.role ? ROLES.indexOf(s.role) : ROLES.length)

/** Turns picks into cards, loading each matchup as soon as it's known. */
export class ChampSelectHelper {
  current: ChampSelect | null = null
  private picks: Picks | null = null
  private chosen: string | null = null
  private turn = 0

  constructor(private dd: DataDragon, private opgg: Opgg, private cards: Cards, private onChange: (c: ChampSelect | null) => void, private profile: () => Promise<Profile | null> = async () => null) {}

  update(picks: Picks | null): void {
    if (!picks) this.chosen = null
    this.picks = picks
    void this.refresh()
  }
  /** Your own games changed, so the picks from them may have too. */
  again(): void { if (this.picks) void this.refresh() }
  /** You can correct the guessed opponent. */
  choose(champion: string): void { this.chosen = champion; void this.refresh() }

  private publish(c: ChampSelect | null) { this.current = c; this.onChange(c) }

  /** What you could pick: one list from your own champions, one from everyone's results. */
  private async offer(role: Role, lane: LaneRow[], byKey: Map<number, Champion>, taken: Champion[], opponent: Champion | undefined, mates: { champion: Champion; role: Role }[]): Promise<PicksCard | null> {
    const byName = new Map([...byKey.values()].map((c) => [c.name, c]))
    const rated = <T extends { play: number; win: number }>(list: T[], key: (x: T) => number) => new Map(list.flatMap((x): [string, Rate][] => { const c = byKey.get(key(x)); return c && x.play ? [[c.name, { winRate: x.win / x.play, games: x.play }]] : [] }))
    // OP.GG sends a champion's whole matchup list with any one matchup, so one call covers every candidate.
    const other = opponent && lane.find((r) => r.champion !== opponent.name && byName.has(r.champion))
    const [guide, withMates, profile] = await Promise.all([
      opponent && other ? this.opgg.matchup(opponent, byName.get(other.champion)!, role).catch(() => null) : null,
      Promise.all(mates.map(async (m) => ({ ...m, with: rated(m.role === role ? [] : await this.opgg.teammates(m.champion, m.role, role).catch(() => []), (x) => x.synergy_champion_id) }))),
      this.profile().catch(() => null),
    ])
    // The list is the opponent's win rate into each champion, so the candidate's is what's left.
    const against = new Map([...rated(guide?.counters ?? [], (x) => x.champion_id)].map(([name, r]) => [name, { winRate: 1 - r.winRate, games: r.games }]))
    const mine = new Map<string, { games: number; wins: number; mastery?: number }>()
    for (const c of profile?.champions ?? []) mine.set(c.name, { games: c.games, wins: c.wins })
    for (const m of profile?.mastery ?? []) mine.set(m.name, { games: 0, wins: 0, ...mine.get(m.name), mastery: m.level })
    const { suggested, optimal } = rankPicks({
      role, taken: new Set(taken.map((c) => c.name)), mine,
      candidates: lane.flatMap((r) => { const c = byName.get(r.champion); return c && r.play ? [{ name: c.name, winRate: r.win / r.play, games: r.play, tier: r.tier, ...shapeOf(c) }] : [] }),
      ...(opponent && against.size && { lane: { name: opponent.name, against } }),
      allies: withMates.map((m) => ({ name: m.champion.name, with: m.with, ...shapeOf(m.champion) })),
    })
    if (!optimal.length) return null
    const icon = async <T extends { name: string }>(list: T[]) => Promise.all(list.map(async (x) => ({ ...x, icon: (await this.dd.championIcon(byName.get(x.name)!)).icon })))
    return { type: 'picks', role, opponent: opponent?.name ?? null, ...(await this.cards.meta()), suggested: await icon(suggested), optimal: await icon(optimal) }
  }

  private async refresh(): Promise<void> {
    const turn = ++this.turn
    const p = this.picks
    if (!p) return this.publish(null)
    try {
      const byKey = new Map((await this.dd.champions()).map((c) => [c.key, c]))
      const pick = (id: number | null) => (id ? (byKey.get(id) ?? null) : null)
      const you = pick(p.you)
      const enemies = p.enemies.map(pick).filter((c): c is Champion => !!c)
      const banned = p.banned.map(pick).filter((c): c is Champion => !!c)
      const role: Role | null = p.role
      // Modes without roles have no lanes to compare.
      const lanes = new Map(role ? await Promise.all(ROLES.map(async (r) => [r, await this.opgg.lane(r).catch(() => [])] as const)) : [])
      const chosen = enemies.find((e) => e.name === this.chosen)
      const roles = role ? guessRoles(enemies, lanes, chosen && { champion: chosen.name, role }) : new Map<string, Role>()
      const row = (c: Champion | null, r: Role | null) => (c && r ? lanes.get(r)?.find((x) => x.champion === c.name) : undefined)
      const opponent = chosen ?? enemies.find((e) => roles.get(e.name) === role && row(e, role)?.play)
      const seat = async (c: Champion | null, r: Role | null, mine = false): Promise<Seat> => {
        const l = row(c, r)
        return { role: r, champion: c && (await this.dd.championIcon(c)), you: mine, rate: l && l.play ? { winRate: l.win / l.play, games: l.play, tier: l.tier } : null }
      }
      const team = (await Promise.all(p.team.map((t) => seat(pick(t.champion), t.role, t.you)))).sort((a, b) => order(a) - order(b))
      const foes = (await Promise.all(enemies.map((e) => seat(e, roles.get(e.name) ?? null)))).sort((a, b) => order(a) - order(b))
      while (foes.length < p.foes) foes.push({ role: null, champion: null, you: false, rate: null })
      const state: ChampSelect = {
        role, you: you && (await this.dd.championIcon(you)), opponent: opponent?.name ?? null, guessed: opponent?.name !== this.chosen, locked: p.locked,
        team, foes, allies: team.flatMap((t) => (t.champion && !t.you ? [t.champion] : [])),
        enemies: await Promise.all(enemies.map((c) => this.dd.championIcon(c))), bans: await Promise.all(banned.map((c) => this.dd.championIcon(c))), cards: [],
      }
      if (turn !== this.turn) return
      this.publish(state)
      if (!role) return
      const taken = [...p.team.map((t) => pick(t.champion)), ...enemies, ...banned].filter((c): c is Champion => !!c && c !== you)
      const mates = p.team.flatMap((t) => { const c = pick(t.champion); return c && !t.you && t.role ? [{ champion: c, role: t.role }] : [] })
      const cards = await Promise.all([
        // Once your pick is locked there is nothing left to choose.
        p.locked ? null : this.offer(role, lanes.get(role) ?? [], byKey, taken, opponent, mates).catch(() => null),
        you && opponent ? this.cards.matchup(you.name, opponent.name, role) : null, you ? this.cards.build(you.name, role, opponent?.name) : null,
      ])
      if (turn === this.turn) this.publish({ ...state, cards: cards.filter((c) => c !== null) })
    } catch (e) {
      if (turn === this.turn && this.current) this.publish({ ...this.current, error: (e as Error).message })
    }
  }
}

export function champSelectText(c: ChampSelect): string {
  const picks = c.cards.find((x) => x.type === 'picks')
  const line = (label: string, list: PicksCard['suggested']) => (list.length ? ` ${label}: ${list.map((x) => `${x.name} (${x.reasons.join(' ')})`).join('; ')}.` : '')
  const offered = picks ? `\nPICKS THE APP IS SHOWING, worked out from win rates only.${line('From champions the player has played', picks.suggested)}${line('Best fit for this draft by the numbers', picks.optimal)} Add what the numbers can't see: how the champions' abilities work together and against the enemy.` : ''
  const names = (l: { name: string }[]) => l.map((x) => x.name).join(', ') || 'none yet'
  return `CHAMP SELECT. You: ${c.you?.name ?? 'not picked'} ${c.role ?? 'role unknown'}. Allies: ${names(c.allies)}. Enemies shown so far: ${names(c.enemies)}.${c.bans?.length ? ` Banned: ${names(c.bans)}.` : ''}${c.opponent ? ` Likely lane opponent: ${c.opponent}${c.guessed ? ' (a guess)' : ''}.` : ''}${offered}`
}
