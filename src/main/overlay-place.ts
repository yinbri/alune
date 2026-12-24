import type { Rectangle } from 'electron'

export const WIDTH = 360
const HEIGHT = 660
/** Always left on screen, however far down you drag it. */
const LEAST = 360
const BAR = 52

/** Keeps the window on its screen. Minimized, only the small bar at the top has to fit. */
export function place(at: { x: number; y: number }, area: Rectangle, mini: boolean): Rectangle {
  const least = mini ? BAR : Math.min(LEAST, area.height)
  const x = Math.round(Math.max(area.x, Math.min(at.x, area.x + area.width - WIDTH)))
  const y = Math.round(Math.max(area.y, Math.min(at.y, area.y + area.height - least)))
  return { x, y, width: WIDTH, height: Math.min(HEIGHT, area.y + area.height - y) }
}
