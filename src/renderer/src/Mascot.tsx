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

export const moves = {
  idle: 'Idle', thinking: 'Thinking', asleep: 'Sleep',
  march: 'March', hop: 'Hop', guard: 'Shield block',
  cast: 'Cast spell', dance: 'Dance', victory: 'Victory',
}
export type Mood = keyof typeof moves

function layer(rows: typeof shield) {
  return rows.map((r) => <rect key={r.key} className={'px-' + (colors[r.letter] ?? r.letter)} x={r.x} y={r.y} width={r.width} height={1} />)
}

export const Mascot = ({ mood = 'idle', size = 96, variant = 'caster' }: { mood?: Mood; size?: number; variant?: keyof typeof sprites }) => (
  <svg className={'mascot ' + mood} viewBox="0 0 24 21" width={size} height={(size * 21) / 24} shapeRendering="crispEdges" aria-hidden="true">
    <g className="m-pose">
      {sprites[variant].map((s) => (
        <g key={s.name} className={'m-' + s.name}>{layer(s.runs)}</g>
      ))}
      {variant === 'caster' && <g transform="translate(14 11)"><g className="m-shield">{layer(shield)}</g></g>}
      {mood === 'cast' && <path className="m-sparks px-O" d="M0 1h1v1H0z M7 -1h1v3H7z M6 0h3v1H6z M9 4h1v1H9z" />}
      {mood === 'victory' && <path className="m-sparks px-G" d="M9 3V0l2 1 2-2 2 2 2-1v3z" />}
      {mood === 'asleep' && <path className="m-snooze px-h" d="M19 1h3v2h-1v1h-1v1h2v1h-3V4h1V3h1V2h-2z" />}
    </g>
  </svg>
)
