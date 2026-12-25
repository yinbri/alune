import { expect, test } from 'vitest'
import { ArenaWatch, readArena } from '../src/main/league/arena'

const queue = (id: number, name: string, on: boolean, more = {}) => ({ id, name, gameMode: 'CHERRY', queueAvailability: on ? 'Available' : 'PlatformDisabled', isVisible: on, isEnabled: on, isCustom: false, ...more })
const ranked = queue(420, 'Ranked Solo/Duo', true, { gameMode: 'CLASSIC' })
/** Arena's queues as the League client really lists them, old versions included. */
const arena = (on: boolean) => [ranked, queue(1700, 'Arena', false), queue(1704, 'Arena (PBE 2v2)', false), queue(1710, 'Arena', false), queue(1740, 'Bravery Arena', false), queue(1750, 'Arena 3x6', on)]

test('tells whether Arena can be queued', () => {
  expect(readArena(arena(true))).toEqual({ open: true, names: ['Arena 3x6'] })
  expect(readArena(arena(false))).toEqual({ open: false, names: [] })
  expect(readArena([ranked])).toEqual({ open: false, names: [] })
})

test('hidden and custom Arena queues do not count', () => {
  expect(readArena([queue(1, 'Arena', true, { isVisible: false }), queue(2, 'Arena', true, { isCustom: true })])).toEqual({ open: false, names: [] })
})

test('does not call Arena closed when the client gives no answer', () => {
  for (const raw of [null, [], {}, 'x']) expect(readArena(raw)).toBeNull()
})

test('reports changes once and forgets them when the client closes', async () => {
  const seen: unknown[] = []
  let answer: () => unknown = () => arena(false)
  const w = new ArenaWatch((a) => seen.push(a), async () => answer())
  await w.check()
  await w.check()
  answer = () => arena(true)
  await w.check()
  answer = () => { throw new Error('closed') }
  await w.check()
  expect(seen).toEqual([{ open: false, names: [] }, { open: true, names: ['Arena 3x6'] }, null])
  expect(w.current).toBeNull()
})
