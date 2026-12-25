import { expect, test } from 'vitest'
import { AREAS, area, fit, PLACE_NAMES, place, type Point, RANGE, route, TURRETS, walkable } from '../src/renderer/src/map/rift'

const length = (r: Point[]) => r.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - r[i]![0], p[1] - r[i]![1]), 0)
/** Many points along a route, leaving out its two ends. */
const along = (r: Point[]) => r.slice(1).flatMap((p, i) => Array.from({ length: 40 }, (_, k): Point => [r[i]![0] + (p[0] - r[i]![0]) * k / 40, r[i]![1] + (p[1] - r[i]![1]) * k / 40])).slice(8, -8)
const danger = (r: Point[], side: string) => along(r).filter((p) => TURRETS.some((t) => t.side === side && Math.hypot(p[0] - t.at[0], p[1] - t.at[1]) < RANGE * 0.95)).length

test('every place is on the map, and on or beside open ground', () => {
  for (const n of PLACE_NAMES) {
    const [x, y] = place(n)!
    const near = [-3, -2, -1, 0, 1, 2, 3].some((a) => [-3, -2, -1, 0, 1, 2, 3].some((b) => walkable([x + a / 128, y + b / 128])))
    expect(near, n).toBe(true)
  }
})
test('places are found however they are worded', () => {
  expect(place('enemy top outer tower')).toEqual(place('their top outer turret'))
  expect(place("the enemy's bottom gap")).toEqual(place('their bot gap'))
  expect(place('Dragon pit')).toEqual(place('dragon'))
  expect(place([50, 25])).toEqual([0.5, 0.25])
  for (const bad of ['the moon', '', undefined, 7, [1], [NaN, 2], [200, 1], {}, 'constructor']) expect(place(bad)).toBeUndefined()
  expect(area('top lane')).toBe(AREAS.top)
  expect(area('constructor')).toBe(AREAS.map)
})
test('close-ups center on the place and stay on the map', () => {
  const pit = area('Baron pit', true), [x, y] = place('baron')!
  expect(pit.size).toBeLessThan(AREAS.baron!.size)
  expect([pit.x + pit.size / 2, pit.y + pit.size / 2].map((n) => n.toFixed(6))).toEqual([x, y].map((n) => n.toFixed(6)))
  for (const n of [...PLACE_NAMES, 'top', 'mid', 'bot']) { const a = area(n, true); expect(a.size, n).toBe(pit.size); expect(Math.min(a.x, a.y, 1 - a.x - a.size, 1 - a.y - a.size), n).toBeGreaterThanOrEqual(-1e-9) }
  expect(area([50, 25], true).x).toBeCloseTo(0.5 - pit.size / 2)
  for (const bad of ['the moon', '', undefined, 'map']) expect(area(bad, true)).toBe(AREAS.map)
})
test('a proxy route goes around the turret, on open ground', () => {
  const r = route(place('top lane')!, place('their top gap')!, 'your')
  expect(danger(r, 'their')).toBe(0)
  expect(along(r).filter((p) => !walkable(p)).length / along(r).length).toBeLessThan(0.05)
  // Their own team walks straight past it.
  expect(length(route(place('top lane')!, place('their top gap')!, 'their'))).toBeLessThan(length(r))
})
test('routes between all places are quick and mostly on open ground', () => {
  const some = PLACE_NAMES.filter((_, i) => i % 3 === 0), t = performance.now()
  let n = 0, worst = 0
  for (const a of some) for (const b of some) if (a !== b) { const p = along(route(place(a)!, place(b)!, 'your')); n++; if (p.length) worst = Math.max(worst, p.filter((x) => !walkable(x)).length / p.length) }
  expect((performance.now() - t) / n).toBeLessThan(25)
  expect(worst).toBeLessThan(0.4)
})
test('the view widens only when something would be cut off', () => {
  expect(fit(AREAS.top!, [place('their top gap')!])).toBe(AREAS.top)
  const red = place('your red buff')!, wide = fit(AREAS.top!, [red])
  expect(wide.size).toBeGreaterThan(AREAS.top!.size)
  expect(red[0] > wide.x && red[0] < wide.x + wide.size && red[1] > wide.y && red[1] < wide.y + wide.size).toBe(true)
  expect(fit(AREAS.top!, [place('their base')!, place('your base')!])).toBe(AREAS.map)
})
