/**
 * The scene behind the mascot on the new chat page: a moonlit lane, drawn pixel by pixel
 * at the mascot's own pixel size. Original art; colours are fixed, like a painting.
 */
const W = 120, H = 64, GROUND = 54
const ridge = (peaks: [number, number][], slope: number, floor: number) =>
  Array.from({ length: W / 2 }, (_, i) => Math.max(floor, ...peaks.map(([x, h]) => h - Math.abs(i * 2 - x) * slope)))
const far = ridge([[14, 22], [40, 15], [63, 25], [88, 13], [110, 20]], .75, 6)
const near = ridge([[4, 12], [30, 8], [52, 13], [78, 7], [101, 14], [120, 9]], .45, 4)
const stars: [number, number, number][] = [[6, 5, 0], [15, 12, 1], [23, 4, 2], [31, 17, 0], [38, 8, 1], [47, 3, 2], [55, 13, 0], [62, 6, 1], [70, 18, 2], [76, 4, 0], [84, 24, 1], [107, 6, 2], [113, 15, 0], [116, 27, 1], [10, 24, 2], [44, 22, 0], [27, 27, 1], [58, 25, 2]]
const disc = (cx: number, cy: number, r: number) => Array.from({ length: r * 2 + 1 }, (_, i) => {
  const dy = i - r, half = Math.round(Math.sqrt(r * r - dy * dy))
  return <rect key={i} x={cx - half} y={cy + dy} width={half * 2} height={1} />
})
const pine = (x: number, base: number, size: number) => <g key={x}>
  {Array.from({ length: size }, (_, i) => <rect key={i} x={x - Math.ceil((i + 1) / 2)} y={base - size - 1 + i} width={Math.ceil((i + 1) / 2) * 2} height={1} />)}
  <rect x={x - 1} y={base - 1} width={2} height={2} />
</g>

export function Backdrop() {
  return (
    <svg className="backdrop" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" shapeRendering="crispEdges" aria-hidden="true">
      {['#0a0e2a', '#0e1436', '#131b45', '#192456', '#213069', '#2b3f80'].map((fill, i) => <rect key={fill} x={0} y={i * 8} width={W} height={i === 5 ? H : 8} fill={fill} />)}
      {stars.map(([x, y, beat]) => <rect key={`${x}-${y}`} className={`star star-${beat}`} x={x} y={y} width={1} height={1} fill="#dfe8ff" />)}
      <g fill="#8fa4ff" opacity=".14">{disc(94, 17, 13)}</g>
      <g fill="#f3efd6">{disc(94, 17, 9)}</g>
      <path fill="#d8d2b0" d="M89 12h3v2h-3zM97 15h2v2h-2zM91 20h4v2h-4zM99 21h2v1h-2zM95 10h1v1h-1z" />
      <g fill="#1c2860">{far.map((h, i) => <rect key={i} x={i * 2} y={GROUND - Math.round(h)} width={2} height={Math.round(h)} />)}</g>
      <g fill="#131b45">{near.map((h, i) => <rect key={i} x={i * 2} y={GROUND - Math.round(h)} width={2} height={Math.round(h)} />)}</g>
      <g fill="#0c1232">{[[9, 9], [20, 6], [33, 8], [86, 7], [108, 10], [116, 7]].map(([x, s]) => pine(x!, GROUND, s!))}</g>
      <g>
        <path fill="#0c1232" d="M22 54V38h-1v-3h2v-3h1v-3h4v3h1v3h2v3h-1v16z" />
        <path className="glow" fill="#6fd0ff" d="M25 25h2v1h1v3h-1v1h-2v-1h-1v-3h1z" />
        <rect fill="#e4f6ff" x={25} y={26} width={1} height={2} />
        <path fill="#2b3f80" d="M24 41h4v1h-4zM24 46h4v1h-4z" />
      </g>
      <rect x={0} y={GROUND} width={W} height={1} fill="#4d7a6a" />
      <rect x={0} y={GROUND + 1} width={W} height={H} fill="#1d3340" />
      <rect x={0} y={GROUND + 3} width={W} height={4} fill="#2a4350" />
      <path fill="#3a5866" d="M6 58h5v1H6zM24 59h7v1h-7zM46 58h4v1h-4zM68 59h6v1h-6zM90 58h5v1h-5zM110 59h6v1h-6z" />
      <path fill="#4d7a6a" d="M3 53h1v1H3zM15 53h1v1h-1zM40 53h1v1h-1zM71 53h1v1h-1zM83 53h1v1h-1zM103 53h1v1h-1z" />
    </svg>
  )
}
