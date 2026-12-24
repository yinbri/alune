/**
 * The app's mascot: an original pixel creature dressed as a lane caster.
 * Each letter is one pixel. Colors are set by class in style.css.
 */
const PIXELS = [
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
const PARTS = { body: 'HhGbcDE', orb: 'Oo', staff: 'S', eyes: 'E', left: 'L', right: 'R' }

/** Joins neighbouring pixels of one color into a single rectangle. */
function runs(letters: string) {
  const out: { key: string; x: number; y: number; width: number; letter: string }[] = []
  PIXELS.forEach((row, y) => {
    for (const m of row.matchAll(/(.)\1*/g)) if (letters.includes(m[1]!)) out.push({ key: `${m.index}-${y}`, x: m.index, y, width: m[0].length, letter: m[1]! })
  })
  return out
}
const SHAPES = Object.entries(PARTS).map(([name, letters]) => ({ name, runs: runs(letters) }))

export type Mood = 'idle' | 'thinking' | 'asleep'

export const Mascot = ({ mood = 'idle', size = 96 }: { mood?: Mood; size?: number }) => (
  <svg className={`mascot ${mood}`} viewBox="0 0 24 21" width={size} height={(size * 21) / 24} shapeRendering="crispEdges" aria-hidden="true">
    {SHAPES.map((s) => (
      <g key={s.name} className={`m-${s.name}`}>{s.runs.map((r) => <rect key={r.key} className={`px-${s.name === 'body' && r.letter === 'E' ? 'b' : r.letter}`} x={r.x} y={r.y} width={r.width} height={1} />)}</g>
    ))}
  </svg>
)
