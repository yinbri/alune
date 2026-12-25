import type { GameRow, PlayedChampion } from './types'

export interface Tag { text: string; tone: 'good' | 'bad' | 'plain'; why: string }
const ENOUGH = 5

/** Short labels for how someone has been playing, only from games the app has saved. Newest game first. */
export function tagsFor(games: GameRow[], champions: PlayedChampion[]): Tag[] {
  const real = games.filter((g) => g.result !== 'remake')
  const tags: Tag[] = []
  const first = real[0]?.result
  const end = real.findIndex((g) => g.result !== first)
  const streak = end < 0 ? real.length : end
  if (streak >= 3) tags.push(first === 'win' ? { text: 'Hot streak', tone: 'good', why: `${streak} wins in a row` } : { text: 'Cold streak', tone: 'bad', why: `${streak} losses in a row` })
  if (real.length < ENOUGH) return tags
  const top = [...champions].sort((a, b) => b.games - a.games)[0]
  if (top && top.games / real.length >= 0.5) tags.push({ text: `${top.name} lover`, tone: 'plain', why: `${top.games} of ${real.length} games` })
  for (const c of champions.filter((x) => x.games >= ENOUGH)) {
    const won = c.wins / c.games, why = `${c.wins}W ${c.games - c.wins}L`
    if (won >= 0.6) tags.push({ text: `Good with ${c.name}`, tone: 'good', why })
    else if (won <= 0.4) tags.push({ text: `Bad with ${c.name}`, tone: 'bad', why })
  }
  const sum = (f: (g: GameRow) => number) => real.reduce((n, g) => n + f(g), 0)
  const kda = sum((g) => g.kills + g.assists) / Math.max(1, sum((g) => g.deaths))
  if (kda >= 4) tags.push({ text: 'High KDA', tone: 'good', why: `${kda.toFixed(1)} KDA` })
  const cs = sum((g) => g.cs) / Math.max(1, sum((g) => g.duration) / 60)
  if (cs >= 8) tags.push({ text: 'Great farmer', tone: 'good', why: `${cs.toFixed(1)} CS a minute` })
  const share = sum((g) => g.killShare) / real.length
  if (share >= 0.6) tags.push({ text: 'Team player', tone: 'good', why: `In on ${Math.round(share * 100)}% of team kills` })
  return tags.slice(0, 6)
}
