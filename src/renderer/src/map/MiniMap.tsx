import { type CSSProperties, type KeyboardEvent, type PointerEvent, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Pics } from '../Answer'
import { Segments } from '../ui'
import { AREAS, area, fit, INHIBITORS, NEXUS, place, type Point, RANGE, route, type Side, TURRETS } from './rift'

export interface PinSpec { key: string; of: string; at: unknown; side: string; label: string }
export interface PathSpec { key: string; via: unknown; side: string; label: string }
export interface ZoneSpec { key: string; at: unknown; tone: string; label: string }

const CD = 'https://raw.communitydragon.org/latest'
const ART = `${CD}/game/assets/maps/info/map11/2dlevelminimap_base_baron1.png`
const icon = (name: string) => `${CD}/game/assets/ux/minimap/icons/${name}.png`
const built = (name: string, side: Side) => `${CD}/plugins/rcp-fe-lol-match-history/global/default/${name}-${side === 'your' ? 100 : 200}.png`
/** Markers that aren't champions. */
const MARKS: Record<string, string> = {
  dragon: 'dragon', 'infernal dragon': 'dragon_infernal', 'ocean dragon': 'dragon_ocean', 'mountain dragon': 'dragon_mountain', 'cloud dragon': 'dragon_cloud', 'hextech dragon': 'dragon_hextech', 'chemtech dragon': 'dragon_chemtech', 'elder dragon': 'dragon_elder',
  baron: 'baron', herald: 'riftherald', grubs: 'grub', camp: 'camp',
}
const isSide = (x: string): Side => (/their|enemy|foe|red/i.test(x) ? 'their' : 'your')
const TABS = [['map', 'Map'], ['top', 'Top'], ['mid', 'Mid'], ['bot', 'Bot'], ['baron', 'Baron'], ['dragon', 'Dragon']].map(([id, label]) => ({ id: id!, label: label! }))
/** The map is drawn about this wide, which keeps lines and icons the same size at every zoom. */
const WIDTH = 440
const inside = (n: number) => Math.min(0.985, Math.max(0.015, n))
const pct = (n: number) => `${n * 100}%`

function Face({ of, side }: { of: string; side: Side }) {
  const pics = useContext(Pics), name = of.toLowerCase().trim()
  const champion = pics && Object.hasOwn(pics.champions, name) ? pics.champions[name] : undefined
  if (champion) return <img className="face" src={champion.icon} alt="" draggable={false} />
  if (/^(minions?|(minion )?wave)$/.test(name)) return <span className="wave"><i /><i /><i /></span>
  if (/ward$/.test(name)) return <img className="mark" src={icon(side === 'your' ? 'minimap_ward_green_full' : 'minimap_ward_green_enemy_new')} alt="" draggable={false} />
  if (Object.hasOwn(MARKS, name)) return <img className="mark" src={icon(MARKS[name]!)} alt="" draggable={false} />
  return <span className="face who">{/^(unknown|\?|)$/.test(name) ? '?' : of.trim().slice(0, 3)}</span>
}

let asked: Promise<string | null> | undefined
/** The detailed picture, once it's ready. Asked for the first time a map is shown. */
function usePainted() {
  const [art, setArt] = useState<string | null>(null)
  useEffect(() => {
    let here = true
    void (asked ??= window.companion.riftMap().catch(() => null).then((a) => { if (!a) asked = undefined; return a })).then((a) => { if (here) setArt(a) })
    return () => { here = false }
  }, [])
  return art
}

/** Summoner's Rift with things placed on it by name. Icons can be dragged, and routes follow them. */
export function MiniMap({ start, close, ranges, pins, paths, zones }: { start: unknown; close: boolean; ranges: string; pins: PinSpec[]; paths: PathSpec[]; zones: ZoneSpec[] }) {
  const [picked, setPicked] = useState<{ from: unknown; id: string } | null>(null)
  const [moved, setMoved] = useState<Record<string, Point>>({})
  const [held, setHeld] = useState('')
  const painted = usePainted()
  const world = useRef<HTMLDivElement>(null)
  // Nothing starts out of sight. Icons the player drags don't change the view.
  const own = useMemo(() => fit(area(start, close), pins.flatMap((p) => { const at = place(p.at); return at ? [at] : [] })), [start, close, pins])
  const known = Object.keys(AREAS).find((k) => AREAS[k] === own)
  // The answer can change the area, which then wins over an older click.
  const tab = picked && picked.from === start ? picked.id : (known ?? 'own')
  const view = tab === 'own' ? own : AREAS[tab]!
  const unit = view.size / WIDTH

  const spots = useMemo(() => {
    const all = pins.flatMap((p) => { const at = moved[p.key] ?? place(p.at); return at ? [{ ...p, side: isSide(p.side), real: at, at: [...at] as Point }] : [] })
    // Icons in the same place are spread out so none is hidden.
    for (let pass = 0; pass < 12; pass++) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!, b = all[j]!, dx = b.at[0] - a.at[0] || 1e-4, dy = b.at[1] - a.at[1], far = Math.hypot(dx, dy), want = 36 * unit
      if (far >= want) continue
      const push = (want - far) / 2 / far, pa = moved[a.key] ? 0 : 1, pb = moved[b.key] ? 0 : 1
      a.at = [inside(a.at[0] - dx * push * pa), inside(a.at[1] - dy * push * pa)]
      b.at = [inside(b.at[0] + dx * push * pb), inside(b.at[1] + dy * push * pb)]
    }
    return all
  }, [pins, moved, unit])

  const lines = useMemo(() => paths.flatMap((p) => {
    const side = isSide(p.side), stops = (Array.isArray(p.via) ? p.via : typeof p.via === 'string' ? p.via.split('>') : []).slice(0, 8).flatMap((s: unknown) => {
      const name = typeof s === 'string' ? s.trim().toLowerCase() : ''
      const pin = name && spots.find((q) => q.of.toLowerCase() === name || q.label.toLowerCase() === name)
      const at = pin ? pin.at : place(s)
      return at ? [at] : []
    })
    if (stops.length < 2) return []
    const points = stops.slice(1).flatMap((to, i) => route(stops[i]!, to, side).slice(i ? 1 : 0))
    return [{ ...p, side, points }]
  }), [paths, spots])

  const drag = (key: string) => (e: PointerEvent) => {
    const box = world.current?.getBoundingClientRect()
    if (!box || held !== key) return
    setMoved((m) => ({ ...m, [key]: [inside((e.clientX - box.left) / box.width), inside((e.clientY - box.top) / box.height)] }))
  }
  const nudge = (key: string, from: Point) => (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!by) return
    e.preventDefault()
    setMoved((m) => ({ ...m, [key]: [inside(from[0] + by[0]! * 10 * unit), inside(from[1] + by[1]! * 10 * unit)] }))
  }
  const spot = ([x, y]: Point): CSSProperties => ({ left: pct(x), top: pct(y) })
  const showRange = (side: Side) => /all|both/i.test(ranges) || (!!ranges && isSide(ranges) === side)
  const k = 1000 * unit

  return (
    <div className="a-map">
      <div className="a-tabs"><Segments label="Part of the map" options={known ? TABS : [{ id: 'own', label: pins.length || paths.length ? 'This play' : 'Close-up' }, ...TABS]} value={tab} onChange={(id) => setPicked({ from: start, id })} /></div>
      <div className="map-view" role="group" aria-label="Map of Summoner’s Rift. Your side is blue, bottom left.">
        <div className="map-world" ref={world} style={{ width: pct(1 / view.size), left: pct(-view.x / view.size), top: pct(-view.y / view.size) }}>
          <img className="map-art" src={ART} alt="" draggable={false} />
          {painted && <img className="map-art painted" src={painted} alt="" draggable={false} />}
          {NEXUS.map((n) => <span key={n.side} className={`nexus ${n.side}`} style={spot(n.at)} />)}
          {INHIBITORS.map((n, i) => <img key={i} className="building" src={built('inhibitor', n.side)} alt="" style={spot(n.at)} draggable={false} />)}
          {TURRETS.map((t, i) => <img key={i} className="building" src={built('tower', t.side)} alt="" style={spot(t.at)} draggable={false} />)}
          <svg viewBox="0 0 1000 1000" aria-hidden="true">
            {TURRETS.filter((t) => t.tier !== 'nexus' && showRange(t.side)).map((t, i) => <circle key={i} className={`range ${t.side}`} cx={t.at[0] * 1000} cy={t.at[1] * 1000} r={RANGE * 1000} strokeWidth={1.5 * k} strokeDasharray={`${5 * k} ${4 * k}`} />)}
            {zones.map((z) => { const at = place(z.at); return at && <circle key={z.key} className={`zone ${/bad|danger|risk/i.test(z.tone) ? 'their' : 'good'}`} cx={at[0] * 1000} cy={at[1] * 1000} r={48} strokeWidth={2 * k} /> })}
            {lines.map(({ key, side, points }) => {
              const end = points.at(-1)!, before = points.at(-2)!, a = Math.atan2(end[1] - before[1], end[0] - before[0])
              // Lines stop short of the icon they lead to.
              const gap = spots.some((s) => Math.hypot(s.at[0] - end[0], s.at[1] - end[1]) < 4 * unit) ? 20 : 4
              const tip: Point = [end[0] * 1000 - Math.cos(a) * gap * k, end[1] * 1000 - Math.sin(a) * gap * k]
              const wing = (turn: number) => `${tip[0] - Math.cos(a + turn) * 13 * k} ${tip[1] - Math.sin(a + turn) * 13 * k}`
              const d = `M${points.slice(0, -1).map(([x, y]) => `${x * 1000} ${y * 1000}`).join('L')}L${tip[0] - Math.cos(a) * 9 * k} ${tip[1] - Math.sin(a) * 9 * k}`
              return <g key={key} className={`path ${side}`}><path className="under" d={d} strokeWidth={7 * k} /><path d={d} strokeWidth={3.5 * k} /><path className="head" d={`M${tip[0]} ${tip[1]}L${wing(0.48)}L${wing(-0.48)}Z`} /></g>
            })}
          </svg>
          {zones.map((z) => { const at = place(z.at); return at && z.label && <span key={z.key} className="map-label" style={spot([at[0], at[1] - 0.048])}>{z.label}</span> })}
          {lines.map(({ key, points, label }) => label && <span key={key} className="step" style={spot(halfway(points))}>{label}</span>)}
          {spots.map((p) => (
            <button key={p.key} className={`pin ${p.side}${held === p.key ? ' held' : ''}`} style={spot(p.at)} aria-label={`${p.label || p.of}, ${p.side === 'your' ? 'your side' : 'enemy'}. Drag or use the arrow keys to move.`}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(p.key) }} onPointerMove={drag(p.key)} onPointerUp={() => setHeld('')} onPointerCancel={() => setHeld('')} onKeyDown={nudge(p.key, p.at)}>
              <Face of={p.of} side={p.side} />{p.label && <span className="map-label">{p.label}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="map-foot muted">You’re blue.{pins.length > 0 && ' Drag an icon to move it.'}{Object.keys(moved).length > 0 && <button onClick={() => setMoved({})}>Reset</button>}</div>
    </div>
  )
}

/** The point halfway along a line. */
function halfway(points: Point[]): Point {
  const parts = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]))
  let left = parts.reduce((a, b) => a + b, 0) / 2
  for (const [i, d] of parts.entries()) { if (left <= d) { const t = d ? left / d : 0, a = points[i]!, b = points[i + 1]!; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] } left -= d }
  return points[0]!
}
