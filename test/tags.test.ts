import { expect, test } from 'vitest'
import { tagsFor } from '../src/shared/tags'
import type { GameRow, PlayedChampion } from '../src/shared/types'

const game = (result: GameRow['result'], more: Partial<GameRow> = {}) => ({ result, kills: 2, deaths: 4, assists: 4, cs: 150, duration: 1800, killShare: 0.4, ...more }) as GameRow
const champ = (name: string, games: number, wins: number) => ({ name, games, wins }) as PlayedChampion
const texts = (g: GameRow[], c: PlayedChampion[] = []) => tagsFor(g, c).map((t) => t.text)

test('streaks skip remakes and need three games', () => {
  expect(texts([game('win'), game('remake'), game('win'), game('win'), game('loss')])).toEqual(['Hot streak'])
  expect(texts([game('loss'), game('loss'), game('loss')])).toEqual(['Cold streak'])
  expect(texts([game('win'), game('win')])).toEqual([])
  expect(texts([])).toEqual([])
})

test('champion and playstyle tags need enough games', () => {
  const mixed = Array.from({ length: 10 }, (_, i) => game(i % 2 ? 'win' : 'loss'))
  expect(texts(mixed, [champ('Jhin', 6, 4), champ('Jayce', 5, 1), champ('Zed', 4, 4)])).toEqual(['Jhin lover', 'Good with Jhin', 'Bad with Jayce'])
  expect(texts(mixed.map((g) => ({ ...g, deaths: 1, cs: 270, killShare: 0.7 })))).toEqual(['High KDA', 'Great farmer', 'Team player'])
})
