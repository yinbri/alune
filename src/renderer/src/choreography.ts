export const moves = {
  idle: 'Idle', thinking: 'Thinking', asleep: 'Sleep', curious: 'Curious',
  march: 'Walk', hop: 'Jump', guard: 'Shield block', cast: 'Cast spell',
  dance: 'Dance', victory: 'Victory', workout: 'Workout',
}
export type Mood = keyof typeof moves
type Point = [number, number]
export type Pose = {
  jump?: { height: number; duration: number }
  head?: Point
  eyes?: Point
  closed?: boolean
  lean?: number
  dip?: number
  lift?: number
  shield?: Point
  foot?: 'left' | 'right' | 'wide'
  fx?: 'charge' | 'spark' | 'burst' | 'impact' | 'sweat' | 'sleep' | 'confetti'
  phase?: number
}
// Milliseconds each drawing stays on screen. All offsets are sprite pixels.
type Beat = [number, Pose]
type Sequence = Beat[]
const blink: Beat = [95, { closed: true }]
const rest: Pose = {}
const idles: Sequence[] = [
  [blink, [300, rest], [440, { eyes: [-1, 0] }], [300, rest]],
  [[180, { lift: 1 }], [120, { lift: 2, eyes: [-1, 0] }], [360, { eyes: [-1, 0] }], blink],
  [[280, { eyes: [1, 0] }], [460, { head: [1, 0], eyes: [1, 0] }], blink],
  [blink, [160, rest], blink, [500, rest]],
]

const walk: Sequence = [
  [110, { foot: 'left', shield: [1, 0], lift: 1 }],
  [100, { foot: 'left', dip: -1, lean: 1, lift: 1 }],
  [105, { foot: 'wide', lean: 1, shield: [-1, 0] }],
  [110, { foot: 'right', lift: -1, shield: [-1, -1] }],
  [100, { foot: 'right', dip: -1, lean: -1, shield: [-1, 0] }],
  [105, { foot: 'wide', lean: -1, lift: 1 }],
]
const brace: Pose = { foot: 'wide', dip: 1, shield: [-4, -2], eyes: [-1, 0] }
const strain: Pose = { foot: 'wide', lean: -1, closed: true, shield: [2, -3] }
const rep: Sequence = [
  [300, { dip: 1, foot: 'wide', shield: [1, 1], eyes: [1, 0] }],
  [190, { ...strain, shield: [2, -1] }], [175, strain],
  [130, { ...strain, shield: [2, -2] }],
  [170, { ...strain, shield: [2, -5] }],
  [370, { ...strain, shield: [2, -7], fx: 'sweat' }],
  [100, { ...strain, shield: [2, -6], fx: 'sweat', phase: 1 }],
  [240, { ...strain, shield: [2, -7], fx: 'sweat', phase: 2 }],
  [140, strain], [100, { shield: [1, -1] }],
  [240, { dip: 1, foot: 'wide', shield: [0, 1], closed: true }],
]
const slump: Pose = { closed: true, lean: -1, head: [-1, 1], dip: 1, shield: [0, 1] }
const sequences: Record<Exclude<Mood, 'idle'>, Sequence> = {
  thinking: [
    [440, { eyes: [-1, 0] }], [600, { head: [-1, 0], eyes: [-1, -1], lift: 1 }],
    [110, { head: [-1, 0], lift: 2 }], [140, { dip: 1, closed: true }],
    [170, { lift: 1 }], [110, { dip: 1 }], [550, { eyes: [1, 0] }], [330, rest],
  ],
  asleep: [
    [450, { closed: true }], [400, { closed: true, lean: -1 }], [550, slump],
    [530, { ...slump, fx: 'sleep' }], [600, { ...slump, fx: 'sleep', phase: 1 }],
    [750, { ...slump, head: [-1, 0], fx: 'sleep', phase: 2 }], [720, slump],
    [500, { closed: true, lean: -1 }],
  ],
  curious: [[450, rest], [650, { eyes: [1, 0] }], blink, [650, { eyes: [-1, 0] }]],
  march: [...walk, ...walk, ...walk, [320, rest], blink, [500, { eyes: [1, 0] }]],
  hop: [
    [450, rest], [130, { dip: 1, foot: 'wide', shield: [0, 1] }],
    [110, { dip: 2, closed: true, foot: 'wide' }],
    [120, { jump: { height: 5, duration: 520 }, lift: -1, shield: [0, 1] }], [250, { foot: 'wide', lift: 1, shield: [1, -1] }],
    [150, { lift: 1, shield: [0, -1] }], [90, { dip: 2, closed: true, foot: 'wide' }],
    [105, { dip: 1, shield: [0, 1] }], [120, { shield: [0, -1] }], [570, rest],
  ],
  guard: [
    [530, rest], [220, { eyes: [-1, 0] }], [120, { foot: 'wide', shield: [-2, -1] }],
    [330, brace], [90, { ...brace, closed: true, lean: 1, fx: 'impact' }],
    [130, { ...brace, lean: 1, shield: [-3, -1], fx: 'impact', phase: 1 }],
    [420, brace], [180, { shield: [-2, -1] }], [250, rest],
  ],
  cast: [
    [350, rest], [220, { eyes: [-1, 0], lift: 1 }],
    [240, { dip: 1, closed: true, fx: 'charge' }],
    [200, { dip: 1, lift: 1, closed: true, fx: 'charge', phase: 1 }],
    [170, { lift: 2, lean: -1, fx: 'spark' }],
    [110, { lift: 2, lean: -1, fx: 'burst', shield: [1, 0] }],
    [120, { lift: 1, fx: 'burst', phase: 1 }],
    [160, { fx: 'burst', phase: 2 }], [160, { dip: 1 }], [500, rest],
  ],
  dance: [
    [180, { lean: -1, foot: 'right', lift: 2 }], [120, { dip: 1, closed: true }],
    [180, { lean: 1, foot: 'left', shield: [1, -2] }], [120, { dip: 1 }],
    [180, { lean: -1, foot: 'right', lift: 2 }], [120, { dip: 1 }],
    [180, { lean: 1, foot: 'left', lift: 2, shield: [0, -2] }], [120, rest],
  ],
  victory: [
    [350, rest], [150, { dip: 2, closed: true }],
    [180, { jump: { height: 3, duration: 320 }, lift: 2, foot: 'wide', fx: 'confetti' }],
    [140, { lift: 1, fx: 'confetti', phase: 1 }],
    [130, { dip: 1, fx: 'confetti', phase: 2 }],
    [180, { jump: { height: 3, duration: 320 }, shield: [1, -4], foot: 'wide', fx: 'confetti', phase: 3 }],
    [140, { shield: [1, -2], fx: 'confetti', phase: 4 }],
    [150, { dip: 1, fx: 'confetti', phase: 5 }],
    [500, { lift: 1, closed: true, fx: 'confetti', phase: 6 }], [650, rest],
  ],
  workout: [...rep, [450, rest], ...rep, [700, { closed: true }], [650, rest]],
}

export function choreography(mood: Mood): Sequence {
  if (mood !== 'idle') return sequences[mood]
  const gesture = idles[Math.floor(Math.random() * idles.length)]!
  return [[1500 + Math.random() * 2500, rest], ...gesture, [750, rest]]
}
