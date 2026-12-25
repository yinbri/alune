import { OPEN, WALLS_SIZE as N } from './walls'

/** Summoner's Rift: where things are, by name, and how to walk between them. Points run 0 to 1 from the top left. */
export type Point = [x: number, y: number]
export type Side = 'your' | 'their'
export interface Turret { side: Side; lane: string; tier: 'outer' | 'inner' | 'inhib' | 'nexus'; at: Point }

/** The game counts from the bottom left. */
const WIDE = 14820, TALL = 14881
const at = (x: number, y: number): Point => [x / WIDE, 1 - y / TALL]
/** How far a turret shoots, as a share of the map's width. */
export const RANGE = 750 / WIDE

const SPOTS: [Side, string, Turret['tier'], number, number][] = [
  ['your', 'top', 'outer', 981, 10441], ['your', 'top', 'inner', 1512, 6699], ['your', 'top', 'inhib', 1169, 4287],
  ['your', 'mid', 'outer', 5846, 6396], ['your', 'mid', 'inner', 5048, 4812], ['your', 'mid', 'inhib', 3651, 3696],
  ['your', 'bot', 'outer', 10504, 1029], ['your', 'bot', 'inner', 6919, 1483], ['your', 'bot', 'inhib', 4281, 1253],
  ['your', 'top', 'nexus', 1748, 2270], ['your', 'bot', 'nexus', 2177, 1807],
  ['their', 'top', 'outer', 4318, 13875], ['their', 'top', 'inner', 7943, 13411], ['their', 'top', 'inhib', 10481, 13650],
  ['their', 'mid', 'outer', 8955, 8510], ['their', 'mid', 'inner', 9767, 10113], ['their', 'mid', 'inhib', 11134, 11207],
  ['their', 'bot', 'outer', 13866, 4505], ['their', 'bot', 'inner', 13327, 8226], ['their', 'bot', 'inhib', 13624, 10572],
  ['their', 'top', 'nexus', 12611, 13084], ['their', 'bot', 'nexus', 13052, 12612],
]
export const TURRETS: Turret[] = SPOTS.map(([side, lane, tier, x, y]) => ({ side, lane, tier, at: at(x, y) }))
export const INHIBITORS: { side: Side; at: Point }[] = [['your', 1171, 3571], ['your', 3203, 3208], ['your', 3452, 1236], ['their', 11261, 13676], ['their', 11598, 11667], ['their', 13604, 11316]].map(([side, x, y]) => ({ side: side as Side, at: at(x as number, y as number) }))
export const NEXUS: { side: Side; at: Point }[] = [{ side: 'your', at: at(1551, 1659) }, { side: 'their', at: at(13239, 13237) }]

const PLACES: Record<string, Point> = {
  'your base': at(1551, 1659), 'their base': at(13239, 13237), dragon: at(9866, 4414), baron: at(4985, 10475), herald: at(4985, 10475), grubs: at(4985, 10475),
  'top lane': at(2150, 12650), 'mid lane': at(7410, 7440), 'bot lane': at(12650, 2150), 'top river': at(3500, 11150), 'bot river': at(11300, 3750), 'top scuttle': at(4400, 9600), 'bot scuttle': at(10500, 5170),
  'your blue buff': at(3821, 7901), 'your gromp': at(2110, 8450), 'your wolves': at(3780, 6443), 'your raptors': at(6823, 5507), 'your red buff': at(7765, 4020), 'your krugs': at(8482, 2705),
  'their blue buff': at(11031, 6990), 'their gromp': at(12702, 6443), 'their wolves': at(11008, 8387), 'their raptors': at(7852, 9562), 'their red buff': at(7101, 10900), 'their krugs': at(6317, 12146),
  'your top jungle': at(3000, 7600), 'your bot jungle': at(7600, 3200), 'their top jungle': at(7200, 11600), 'their bot jungle': at(11900, 7300),
}
const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
for (const side of ['your', 'their'] as const) for (const lane of ['top', 'mid', 'bot']) {
  const [outer, inner, inhib] = ['outer', 'inner', 'inhib'].map((tier) => TURRETS.find((t) => t.side === side && t.lane === lane && t.tier === tier)!.at) as [Point, Point, Point]
  Object.assign(PLACES, { [`${side} ${lane} outer turret`]: outer, [`${side} ${lane} inner turret`]: inner, [`${side} ${lane} inhib turret`]: inhib, [`${side} ${lane} gap`]: between(outer, inner, 0.5) })
  PLACES[`front of ${side} ${lane} outer turret`] = between(outer, PLACES[`${lane} lane`]!, lane === 'mid' ? 0.35 : 0.3)
}
export const PLACE_NAMES = Object.keys(PLACES)

const SAME: Record<string, string> = { enemy: 'their', enemys: 'their', red: 'red', my: 'your', our: 'your', ally: 'your', allied: 'your', bottom: 'bot', middle: 'mid', tower: 'turret', inhibitor: 'inhib', drake: 'dragon', wolf: 'wolves', raptor: 'raptors', krug: 'krugs', nashor: 'baron', grub: 'grubs' }
const DROP = new Set(['the', 'of', 'in', 'at', 'a', 'pit', 'camp', 'side', 's'])
const plain = (name: string) => name.toLowerCase().replace(/['’]/g, '').split(/[^a-z]+/).map((w) => SAME[w] ?? w).filter((w) => w && !DROP.has(w)).sort().join(' ')
const FOUND = new Map(PLACE_NAMES.map((n) => [plain(n), PLACES[n]!]))
/** A place by name, in any word order, or a point as percentages from the left and top. */
export function place(x: unknown): Point | undefined {
  if (typeof x === 'string') return FOUND.get(plain(x))
  if (Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === 'number' && n >= 0 && n <= 100)) return [x[0] / 100, x[1] / 100]
  return undefined
}

/** A square part of the map: its left, top and width. */
export interface Area { x: number; y: number; size: number }
const around = ([x, y]: Point, size: number): Area => ({ x: Math.min(1 - size, Math.max(0, x - size / 2)), y: Math.min(1 - size, Math.max(0, y - size / 2)), size })
const CLOSE = 0.2
export const AREAS: Record<string, Area> = {
  map: { x: 0, y: 0, size: 1 }, top: { x: 0.02, y: 0.02, size: 0.58 }, mid: around([0.5, 0.5], 0.46), bot: { x: 0.4, y: 0.4, size: 0.58 },
  baron: around(PLACES.baron!, 0.42), dragon: around(PLACES.dragon!, 0.42),
}
/** A part of the map by name, or around a point. Close is about one screen of the game. */
export function area(x: unknown, close = false): Area {
  if (typeof x !== 'string' || !x) { const p = place(x); return p ? around(p, close ? CLOSE : 0.38) : AREAS.map! }
  const name = plain(x)
  if (close) { const p = FOUND.get(name) ?? FOUND.get(plain(`${x} lane`)); if (p) return around(p, CLOSE) }
  if (Object.hasOwn(AREAS, name)) return AREAS[name]!
  const lane = /^lane (top|mid|bot)$/.exec(name)?.[1]
  if (lane) return AREAS[lane]!
  const p = FOUND.get(name)
  return p ? around(p, 0.38) : AREAS.map!
}

/** The same area, or a wider one when something would be cut off. */
export function fit(a: Area, points: Point[], room = 0.05): Area {
  if (!points.some(([x, y]) => x < a.x || y < a.y || x > a.x + a.size || y > a.y + a.size)) return a
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
  const left = Math.min(a.x, ...xs.map((x) => x - room)), top = Math.min(a.y, ...ys.map((y) => y - room)), right = Math.max(a.x + a.size, ...xs.map((x) => x + room)), bottom = Math.max(a.y + a.size, ...ys.map((y) => y + room))
  const size = Math.max(right - left, bottom - top)
  return size >= 0.9 ? AREAS.map! : around([(left + right) / 2, (top + bottom) / 2], size)
}

// Walking
const open = Uint8Array.from(OPEN.replace(/\s/g, '').split('').flatMap((h) => [8, 4, 2, 1].map((b) => (parseInt(h, 16) & b ? 1 : 0))))
const cell = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v * N)))
const mid = (i: number): Point => [((i % N) + 0.5) / N, (Math.floor(i / N) + 0.5) / N]
const isOpen = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && open[y * N + x] === 1
/** Squares beside a wall cost a little more, so routes keep to the middle of a path. */
const tight = Float32Array.from(open, (_, i) => { let walls = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (!isOpen((i % N) + x, Math.floor(i / N) + y)) walls++; return walls * 0.15 })
const danger = Object.fromEntries((['your', 'their'] as const).map((side) => [side, Uint8Array.from(open, (_, i) => { const [x, y] = mid(i); return TURRETS.some((t) => t.side !== side && Math.hypot(x - t.at[0], y - t.at[1]) < RANGE * 1.1) ? 1 : 0 })])) as Record<Side, Uint8Array>

function nearest([x, y]: Point): number {
  let best = 0, far = Infinity
  for (let i = 0; i < open.length; i++) if (open[i]) { const [a, b] = mid(i), d = Math.hypot(a - x, b - y); if (d < far) { far = d; best = i } }
  return best
}
/** Nothing but open ground between two squares, and no turret unless one end is already under it. */
function clear(a: number, b: number, risk: Uint8Array): boolean {
  const ax = a % N, ay = Math.floor(a / N), dx = (b % N) - ax, dy = Math.floor(b / N) - ay, steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2
  const allowed = risk[a] || risk[b]
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(ax + (dx * s) / steps), y = Math.round(ay + (dy * s) / steps)
    if (!isOpen(x, y) || (!allowed && risk[y * N + x])) return false
  }
  return true
}
/** The way there on foot: along real paths, and around the other team's turrets where there is a way around. */
export function route(from: Point, to: Point, side: Side): Point[] {
  const start = nearest(from), end = nearest(to), risk = danger[side]
  if (start === end) return [from, to]
  const cost = new Float32Array(N * N).fill(Infinity), came = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N)
  const heap: [number, number][] = [[0, start]]
  cost[start] = 0
  const [ex, ey] = [end % N, Math.floor(end / N)]
  const pop = () => {
    const top = heap[0]!, last = heap.pop()!
    if (heap.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1]![0] < heap[k]![0]) k++; if (heap[k]![0] >= last[0]) break; heap[i] = heap[k]!; i = k } heap[i] = last }
    return top[1]
  }
  const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i > 0) { const up = (i - 1) >> 1; if (heap[up]![0] <= e[0]) break; heap[i] = heap[up]!; i = up } heap[i] = e }
  while (heap.length) {
    const i = pop()
    if (done[i]) continue
    if (i === end) break
    done[i] = 1
    const x = i % N, y = Math.floor(i / N)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || !isOpen(x + dx, y + dy) || !isOpen(x + dx, y) || !isOpen(x, y + dy)) continue
      const j = (y + dy) * N + x + dx, c = cost[i]! + Math.hypot(dx, dy) * (1 + tight[j]! + risk[j]! * 12)
      if (c < cost[j]!) { cost[j] = c; came[j] = i; push([c + Math.hypot(x + dx - ex, y + dy - ey), j]) }
    }
  }
  if (came[end] === -1) return [from, to]
  const squares = [end]
  while (squares[0] !== start) squares.unshift(came[squares[0]!]!)
  const kept = [start]
  for (let i = 0; i < squares.length - 1;) { let k = squares.length - 1; while (k > i + 1 && !clear(squares[i]!, squares[k]!, risk)) k--; kept.push(squares[k]!); i = k }
  return [from, ...kept.slice(1, -1).map(mid), to]
}
/** Whether a point is on ground you can stand on. */
export const walkable = ([x, y]: Point) => isOpen(cell(x), cell(y))
