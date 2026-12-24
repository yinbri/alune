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
  '...ccc....bbbbbbHHH.....',
  '...GGGG..bbbbbbbcHH.....',
  '.....S...bEbbbEbcDD.....',
  '.....S...bEbbbEbcD......',
  '.....S..GDbbbbbcDG..bb..',
  '....ccHHGGDDDDDGGG.bbbc.',
  '....ccHHHGGDDDGGG.bbhbc.',
  '.....S.HDbbbbGGGDDbhhbc.',
  '.....S.HDbhhbDDDDbbhbbc.',
  '......SHDbchbDDHHbbbbc..',
  '......SHHDcccHHHHHbbc...',
  '......SHHHhhHHHHHHbc....',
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
const PARTS = { body: 'HhGbcDE', orb: 'Oo', staff: 'S', eyes: 'E', left: 'L', right: 'R' }

/** Joins neighbouring pixels of one color into a single rectangle. */
function runs(pixels: string[], letters: string) {
  const out: { key: string; x: number; y: number; width: number; letter: string }[] = []
  pixels.forEach((row, y) => {
    for (const m of row.matchAll(/(.)\1*/g)) if (letters.includes(m[1]!)) out.push({ key: `${m.index}-${y}`, x: m.index, y, width: m[0].length, letter: m[1]! })
  })
  return out
}
const shapes = (pixels: string[]) => Object.entries(PARTS).map(([name, letters]) => ({ name, runs: runs(pixels, letters) }))

const sprites = { caster: shapes(caster), clawd: shapes(clawd), original: shapes(original) }

export type Mood = 'idle' | 'thinking' | 'asleep'

export const Mascot = ({ mood = 'idle', size = 96, variant = 'caster' }: { mood?: Mood; size?: number; variant?: keyof typeof sprites }) => (
  <svg className={`mascot ${mood}`} viewBox="0 0 24 21" width={size} height={(size * 21) / 24} shapeRendering="crispEdges" aria-hidden="true">
    {sprites[variant].map((s) => (
      <g key={s.name} className={`m-${s.name}`}>{s.runs.map((r) => <rect key={r.key} className={`px-${s.name === 'body' && r.letter === 'E' ? 'b' : r.letter}`} x={r.x} y={r.y} width={r.width} height={1} />)}</g>
    ))}
  </svg>
)
