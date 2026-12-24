import { expect, test } from 'vitest'
import { place, WIDTH } from '../src/main/overlay-place'

const screen = { x: 0, y: 0, width: 1920, height: 1040 }

test('the overlay stays on its screen wherever it is dragged', () => {
  expect(place({ x: 5000, y: -80 }, screen, false)).toEqual({ x: 1920 - WIDTH, y: 0, width: WIDTH, height: 660 })
  // Near the bottom it gets shorter, but never too short to use.
  expect(place({ x: 10, y: 600 }, screen, false)).toMatchObject({ y: 600, height: 440 })
  expect(place({ x: 10, y: 1030 }, screen, false)).toMatchObject({ y: 680, height: 360 })
  // Minimized, only the bar has to fit.
  expect(place({ x: 10, y: 1030 }, screen, true)).toMatchObject({ y: 988 })
  expect(place({ x: -3000, y: 100 }, { x: -1920, y: 0, width: 1920, height: 1080 }, false).x).toBe(-1920)
})
