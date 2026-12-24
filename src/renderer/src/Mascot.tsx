import { type Mood, type Pose } from './choreography'
import { useMinion } from './useMinion'
export { moves, type Mood } from './choreography'

/**
 * The app's mascot: an original pixel creature dressed as a lane caster.
 * Each letter is one pixel. Colors are set by class in style.css.
 */
const caster = [
  '...OO...................',
  '..OoOO..................',
  '..OoOOO.................',
  '.OoOOOO.................',
  '..OOOOO......HHHH.......',
  '...OOO.....HhHHHDH......',
  '...ttt....bbbbbbHHH.....',
  '...gggg..bbbbbbbcHH.....',
  '.....S...bEbbbEbcDD.....',
  '.....S...bEbbbEbcD......',
  '.....S..GDbbbbbcDG......',
  '....ttaaGGDDDDDGGG......',
  '....ttaaHGGDDDGGGHH.....',
  '.....S.HDbbbbGGGDDH.....',
  '.....S.HDbhhbDDDDHH.....',
  '......SHDbchbDDHHHH.....',
  '......SHHDcccHHHHHH.....',
  '......SHHHhhHHHHHHH.....',
  '......HHHhhhHHHHHHHH....',
  '.....HHHhh.hhDDDDDDDD...',
  '......LLL.....RRRR......',
]

const clawd = [
  '........................',
  '.....................OO.',
  '....................OooO',
  '....HHHHHHHHHHHHHH..OooO',
  '....HHhhHHHHHHHHHH...OO.',
  '....HHHHHHHHHHHHHH....G.',
  '....HHbbbbbbbbbbHH....S.',
  '....HHbbEbbbbEbbHH....S.',
  '....HHbbEbbbbEbbHH....S.',
  '....HHbbEbbbbEbbHH....S.',
  '....HHbbbbbbbbbbHH....S.',
  '..HHHHHHHHHHHHHHHHHH..S.',
  '..HHHHHHHHHHHHHHHHHHbbb.',
  '..bbHHHHHHGGHHHHHH..bbb.',
  '..bbHHHHHHHHHHHHHH....S.',
  '....DDDDDDDDDDDDDD....S.',
  '....LL..RR..LL..RR....S.',
  '....LL..RR..LL..RR....S.',
  '....LL..RR..LL..RR....S.',
  '........................',
  '........................',
]

const original = [
  '..........HH............',
  '.........HHHH........OO.',
  '.........HhHHH......OooO',
  '........HHhHHH......OooO',
  '.......HHhHHHHH......OO.',
  '......HHhHHHHHHH......S.',
  '.....HHhHHHHHHHHH.....S.',
  '....HHhHHHHHHHHHHH....S.',
  '....HHHGGGGGGGGHHH....S.',
  '...HHHGbbbbbbbbGHHH...S.',
  '...HHGbbbbbbbbbbGHH...S.',
  '...HHGbbEbbbbEbbGHH...S.',
  '...HHGbbEbbbbEbbGHH.bbS.',
  '...HHGbcbbbbbbcbGHHbbbS.',
  '...HHHGbbbbbbbbGHHHbb.S.',
  '....HHHGGGGGGGGHHH....S.',
  '....HHHHHHHHHHHHHH....S.',
  '...DHHHHHHGGHHHHHHD...S.',
  '...DDHHHHHHHHHHHHDD...S.',
  '.....LLL......RRR.....S.',
  '.....LLL......RRR.......',
]
// The body also covers the eye pixels, so the face has no holes when the eyes close.
const PARTS = { body: 'HhGbcDE', orb: 'Oo', staff: 'Stg', arm: 'a', eyes: 'E', left: 'L', right: 'R' }

/** Joins neighbouring pixels of one color into a single rectangle. */
function runs(pixels: string[], letters: string) {
  const out: { key: string; x: number; y: number; width: number; letter: string }[] = []
  pixels.forEach((row, y) => {
    for (const m of row.matchAll(/(.)\1*/g)) if (letters.includes(m[1]!)) out.push({ key: `${m.index}-${y}`, x: m.index, y, width: m[0].length, letter: m[1]! })
  })
  return out
}
function shapes(pixels: string[]) {
  return Object.entries(PARTS).map(([name, letters]) => {
    const rows = runs(pixels, letters)
    if (name === 'body') for (const row of rows) if (row.letter === 'E') row.letter = 'b'
    return { name, runs: rows }
  })
}

const sprites = { caster: shapes(caster), clawd: shapes(clawd), original: shapes(original) }

// Draw the shield over a complete robe so it can move independently.
const shield = runs(['..bbb..', '.bbbbc.', 'bbbhbbc', 'bbhhbbc', 'bbhbbbc', '.bbbcc.', '..ccc..'], 'bch')
const colors: Record<string, string> = { t: 'c', g: 'G', a: 'H' }


function layer(rows: typeof shield) {
  return rows.map((r) => <rect key={r.key} className={'px-' + (colors[r.letter] ?? r.letter)} x={r.x} y={r.y} width={r.width} height={1} />)
}

const parts = Object.fromEntries(sprites.caster.map(({ name, runs }) => [name, layer(runs)]))
const body = sprites.caster.find((s) => s.name === 'body')!.runs
const hood = layer(body.filter((r) => r.y < 10 || (r.y === 10 && r.x === 10)))
const tilted = layer(runs([
  '............HHHH',
  '..........HhHHHDHH',
  '.........bbbbbbbHHH',
  '........bbbbbbbbcHH',
  '........bbbbbbbbcDD',
  '.........bbbbbbbcD',
  '..........bbbbbc',
], 'HhbDc'))
const coat = layer(body.filter((r) => r.y > 10 || (r.y === 10 && r.x !== 10)))
const buckler = layer(shield)
const at = (x: number, y: number) => 'translate(' + x + ' ' + y + ')'

function Effects({ fx, phase = 0 }: Pose) {
  if (!fx) return null
  if (fx === 'sleep') return <path transform={at(phase, -phase * 2)} className="px-h" d="M18 4h3v2h-1v1h-1v1h2v1h-3V7h1V6h1V5h-2z" />
  if (fx === 'sweat') return <rect className="px-O" x="8" y={7 + phase} width="1" height="2" />
  if (fx === 'impact') return <path transform={at(-phase, -phase)} className="px-G" d="M8 8h1v2H8zM6 11h2v1H6zM8 13h1v1H8z" />
  if (fx === 'charge') return <path transform={at(0, -phase)} className="px-O" d="M0 1h1v1H0zM7 0h1v1H7zM8 5h1v1H8z" />
  if (fx === 'spark') return <path className="px-o" d="M2 -3h1v7H2zM-1 0h7v1H-1z" />
  if (fx === 'burst') return <g transform={at(-phase, -phase)} className="px-O">
    <path d="M-1 -2h1v1h-1zM3 -4h1v1H3zM-2 2h1v1h-1z" />
    <path transform={at(phase * 2, 0)} d="M6 -3h1v3H6zM5 -2h3v1H5zM8 2h1v1H8z" />
  </g>
  const arc = [4, 0, -2, -1, 2, 7, 13][phase]!
  return <g>{[-1, 1].map((side) => [0, 1, 2, 3].map((i) =>
    <rect key={side + ':' + i} className={['px-G', 'px-O', 'px-h', 'px-G'][i]}
      x={12 + side * (3 + i * 2 + phase)} y={arc + (i * 3 + phase) % 5} width="1" height={i % 2 + 1} />
  ))}</g>
}

function Caster({ pose, asleep }: { pose: Pose; asleep: boolean }) {
  const { head: [hx, hy] = [0, 0], eyes: [ex, ey] = [0, 0], shield: [sx, sy] = [0, 0],
    lean = 0, dip = 0, lift = 0, closed, foot } = pose
  return <>
    {dip < 0 && <path className="px-D" d="M7 18h3v2H7zM14 18h3v2h-3z" />}
    <g transform={at(foot === 'wide' || foot === 'left' ? -1 : 0, foot === 'left' ? -1 : 0)}>{parts.left}</g>
    {dip < 0 && <path className="px-D" d="M7 18h3v2H7zM14 18h3v2h-3z" />}
    <g transform={at(foot === 'wide' || foot === 'right' ? 1 : 0, foot === 'right' ? -1 : 0)}>{parts.right}</g>
    <g transform={at(lean, dip)}>
      <path className="px-D" d="M10 9h7v3h-7z" />
      {coat}
      <g transform={at(hx, hy)}>
        {hx < 0 && !asleep ? <g transform="translate(0 4)">{tilted}</g> : hood}
        <g transform={at(ex, ey)}>{closed ? <path className="px-E" d="M10 9h1v1h-1zM14 9h1v1h-1z" /> : parts.eyes}</g>
      </g>
      <g transform={at(0, -Math.round(lift / 2))}>{parts.arm}</g>
      <g transform={at(0, -lift)}>
        {parts.staff}
        <g opacity={asleep ? .45 : 1}>{parts.orb}</g>
      </g>
      {sy < -1 && <path className="px-H" d={sy < -4 ? 'M16 11h2V9h2v5h-4z' : 'M16 12h4v3h-4z'} />}
      <g transform={at(14 + sx, 11 + sy)}>{buckler}</g>
    </g>
    <Effects {...pose} />
  </>
}

export function Mascot({ mood = 'idle', size = 96, variant = 'caster', paused = false, preview = false }: {
  mood?: Mood; size?: number; variant?: keyof typeof sprites; paused?: boolean; preview?: boolean
}) {
  const { root, flight, pose } = useMinion(mood, paused, preview)
  return (
    <svg ref={root} className={'mascot ' + mood} viewBox="0 0 24 21" width={size} height={(size * 21) / 24} shapeRendering="crispEdges" aria-hidden="true">
      <g ref={flight}>
        {variant === 'caster' ? <Caster pose={pose} asleep={mood === 'asleep'} /> :
          sprites[variant].map((s) => <g key={s.name} className={'m-' + s.name} transform={s.name === pose.foot ? at(0,-1) : undefined} style={s.name === 'eyes' && pose.closed ? { transform: 'scaleY(.5)' } : undefined}>{layer(s.runs)}</g>)}
      </g>
    </svg>
  )
}
