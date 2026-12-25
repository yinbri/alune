import { expect, test } from 'vitest'
import { type Candidate, type Draft, rankPicks, shapeOf } from '../src/main/league/picks'

const c = (name: string, winRate: number, more: Partial<Candidate> = {}): Candidate => ({ name, winRate, games: 5000, tier: 2, damage: 'magic', frontline: false, ...more })
const rate = (winRate: number, games = 2000) => ({ winRate, games })
const draft = (d: Partial<Draft>): Draft => ({ role: 'mid', candidates: [], taken: new Set(), allies: [], mine: new Map(), ...d })

test('a champion is read as physical, magic or mixed, and as a frontline', () => {
  expect(shapeOf({ tags: ['Mage', 'Assassin'], info: { attack: 3, magic: 8 } })).toEqual({ damage: 'magic', frontline: false })
  expect(shapeOf({ tags: ['Fighter', 'Tank'], info: { attack: 6, magic: 5 } })).toEqual({ damage: 'mixed', frontline: true })
})

test('the best fit beats the lane opponent, and taken champions are never offered', () => {
  const candidates = [c('Ahri', 0.51), c('Lissandra', 0.5), c('Zed', 0.53), c('Yasuo', 0.52)]
  const against = new Map([['Ahri', rate(0.47)], ['Lissandra', rate(0.56)], ['Yasuo', rate(0.5)]])
  const { optimal } = rankPicks(draft({ candidates, taken: new Set(['Zed', 'Yasuo']), lane: { name: 'Zed', against } }))
  expect(optimal.map((p) => p.name)).toEqual(['Lissandra', 'Ahri'])
  expect(optimal[0]!.reasons[0]).toBe('Wins 56.0% of games into Zed (2,000 games).')
  expect(optimal[0]!.versus).toEqual(rate(0.56))
})

test('a tiny sample barely moves a pick, and rarely played champions are left out', () => {
  const { optimal } = rankPicks(draft({ candidates: [c('Ahri', 0.51), c('Vex', 0.505), c('Garen', 0.6, { games: 120 })], lane: { name: 'Zed', against: new Map([['Vex', rate(0.6, 60)]]) } }))
  expect(optimal.map((p) => p.name)).toEqual(['Vex', 'Ahri'])
  expect(rankPicks(draft({ candidates: [c('Ahri', 0.52), c('Vex', 0.505)], lane: { name: 'Zed', against: new Map([['Vex', rate(0.6, 60)]]) } })).optimal[0]!.name).toBe('Ahri')
})

test('a team of one damage type is offered the other, with the reason', () => {
  const physical = { damage: 'physical' as const, frontline: true, with: new Map() }
  const allies = [{ name: 'Garen', ...physical }, { name: 'Vi', ...physical }]
  const { optimal } = rankPicks(draft({ candidates: [c('Zed', 0.515, { damage: 'physical' }), c('Ahri', 0.51)], allies }))
  expect(optimal[0]!.name).toBe('Ahri')
  expect(optimal[0]!.reasons[0]).toMatch(/magic damage your team is missing/)
  // One teammate isn't a team yet.
  expect(rankPicks(draft({ candidates: [c('Zed', 0.515, { damage: 'physical' }), c('Ahri', 0.51)], allies: allies.slice(0, 1) })).optimal[0]!.name).toBe('Zed')
})

test('teammates who win more with a pick count for it', () => {
  const allies = [{ name: 'Vi', damage: 'physical' as const, frontline: false, with: new Map([['Ahri', rate(0.55)], ['Vex', rate(0.49)]]) }]
  const { optimal } = rankPicks(draft({ candidates: [c('Vex', 0.515), c('Ahri', 0.51)], allies }))
  expect(optimal[0]!.name).toBe('Ahri')
  expect(optimal[0]!.reasons[0]).toBe('55.0% win rate beside Vi, above their usual 51.0%.')
})

test('suggested picks keep to what you play, and many good games beat a few lucky ones', () => {
  const candidates = [c('Lissandra', 0.53), c('Ahri', 0.51), c('Vex', 0.51), c('Syndra', 0.5)]
  const mine = new Map([['Ahri', { games: 30, wins: 19 }], ['Vex', { games: 2, wins: 2 }], ['Syndra', { games: 0, wins: 0, mastery: 7 }], ['Darius', { games: 40, wins: 30 }]])
  const { suggested, optimal } = rankPicks(draft({ candidates, mine }))
  expect(optimal[0]!.name).toBe('Lissandra')
  expect(suggested.map((p) => p.name)).toEqual(['Ahri', 'Vex', 'Syndra'])
  expect(suggested[0]!.reasons[0]).toBe('You’ve won 19 of your 30 saved games on Ahri.')
  expect(suggested[2]!.reasons[0]).toMatch(/mastery 7/)
  expect(rankPicks(draft({ candidates })).suggested).toEqual([])
})
