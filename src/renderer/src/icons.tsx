const PATHS = {
  plus: 'M8 3v10M3 8h10',
  edit: 'M7 3.5H3.5v9h9V9M12.5 2.5l1 1L8 9l-1.5.5L7 8z',
  up: 'M8 13V3M3.5 7.5 8 3l4.5 4.5',
  stop: 'M4.5 4.5h7v7h-7z',
  bolt: 'M9 2 3.5 9H8l-1 5 5.5-7H8z',
  reset: 'M3 3v3.5h3.5M3.3 6.3A5.2 5.2 0 1 1 3 9.5',
  check: 'm3.5 8.5 3 3 6-7',
  layers: 'M2.5 3.5h11v9h-11zM8.5 5.5h3v2.5h-3z',
  import: 'M8 2.5v7M5 6.8 8 9.8l3-3M2.8 10.5v3h10.4v-3',
  minus: 'M3.5 8h9',
  coin: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM8 5.5v5M6.3 8h3.4',
  bag: 'M3.5 5.5h9l.6 8H2.9zM5.7 7.5V5a2.3 2.3 0 0 1 4.6 0v2.5',
  swords: 'M3 3l7.5 7.5M13 3l-7.5 7.5M9 12l3-3M10.5 10.5 13 13M7 12 4 9M5.5 10.5 3 13',
  flag: 'M4 14V2.5M4 3h8.5l-2 3 2 3H4',
  close: 'm4 4 8 8M12 4l-8 8',
  home: 'M2.5 7.5 8 3l5.5 4.5V13h-4V9.5h-3V13h-4z',
  live: 'M8 8h.01M5.2 10.8a4 4 0 0 1 0-5.6M10.8 5.2a4 4 0 0 1 0 5.6M3 13a7 7 0 0 1 0-10M13 3a7 7 0 0 1 0 10',
  champions: 'M8 2.5 13 5v3.5c0 2.6-2 4.2-5 5-3-.8-5-2.4-5-5V5z',
  tiers: 'M3 13V9M6.3 13V6M9.7 13V3M13 13V7.5',
  matches: 'M3 4h10M3 8h10M3 12h6',
  chat: 'M3 3.5h10v7H7.5L4.5 13v-2.5H3z',
  back: 'M9.5 3.5 5 8l4.5 4.5',
  forward: 'M6.5 3.5 11 8l-4.5 4.5',
  sidebar: 'M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3zM6 3v10',
  panel: 'M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3zM10 3v10',
  person: 'M8 8.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5zM3 13.5c.6-2 2.5-3 5-3s4.4 1 5 3',
  down: 'm4 6 4 4 4-4',
  expand: 'M9.5 3H13v3.5M13 3 9 7M6.5 13H3V9.5M3 13l4-4',
  mic: 'M8 2a2 2 0 0 0-2 2v4a2 2 0 0 0 4 0V4a2 2 0 0 0-2-2zM3.8 8a4.2 4.2 0 0 0 8.4 0M8 12.2V14',
  contrast: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM8 2v12',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name, size = 16 }: { name: IconName; size?: number }) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill={name === 'stop' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />{name === 'contrast' && <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" stroke="none" />}
  </svg>
)
