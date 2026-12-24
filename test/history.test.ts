import { expect, test } from 'vitest'
import { forget, type Trail, visit } from '../src/renderer/src/history'

const start: Trail = { places: [{ tab: 'home' }], at: 0 }

test('a new place drops what was ahead', () => {
  const t = visit(visit(start, { tab: 'tiers' }), { tab: 'champions', champion: 'Ahri' })
  expect(visit({ ...t, at: 1 }, { tab: 'matches' })).toEqual({ places: [{ tab: 'home' }, { tab: 'tiers' }, { tab: 'matches' }], at: 2 })
})
test('changing role stays on the same step', () => {
  expect(visit(visit(start, { tab: 'tiers' }), { tab: 'tiers', role: 'top' })).toEqual({ places: [{ tab: 'home' }, { tab: 'tiers', role: 'top' }], at: 1 })
})
test('a deleted chat leaves the trail', () => {
  const t = visit(visit(visit(start, { tab: 'chat', chat: 'a' }), { tab: 'home' }), { tab: 'chat', chat: 'b' })
  expect(forget(t, 'a')).toEqual({ places: [{ tab: 'home' }, { tab: 'chat', chat: 'b' }], at: 1 })
  expect(forget(t, 'b')).toEqual({ places: [{ tab: 'home' }, { tab: 'chat', chat: 'a' }, { tab: 'home' }], at: 2 })
})
