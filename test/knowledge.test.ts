import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import { applyEdits, Knowledge, notesUrl, pageText } from '../src/main/knowledge'
import { guessRoles } from '../src/main/league/champ-select'
import { readSession } from '../src/main/league/client'

const read = (f: string) => fs.readFileSync(`knowledge/${f}`, 'utf8')
const files = { 'economy.md': read('economy.md'), 'objectives.md': read('objectives.md'), 'rules.json': read('rules.json') }

test('patch names and links', () => {
  expect(notesUrl('16.24')).toBe('https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/')
  expect(pageText('<style>x{}</style><p>Baron &amp; Elder</p><li>850&nbsp;gold</li>')).toBe('Baron & Elder\n850 gold')
})

test('only provable, unambiguous edits are applied', () => {
  const edit = { file: 'economy.md' as const, find: 'First Blood +100 (26.1)', replace: 'First Blood +150 (26.25)', reason: '', quote: 'First Blood gold: 100 → 150' }
  const notes = 'Systems\nFirst Blood gold:  100 → 150\n'
  expect(applyEdits(files, [edit], notes).good).toHaveLength(1)
  expect(applyEdits(files, [{ ...edit, quote: 'First Blood removed' }], notes).good).toHaveLength(0)
  expect(applyEdits(files, [{ ...edit, find: 'gold' }], notes).good).toHaveLength(0)
  expect(applyEdits(files, [{ ...edit, file: 'rules.json', find: '"firstBlood": 100', replace: '"firstBlood": "lots"' }], notes).good).toHaveLength(0)
  expect(JSON.parse(applyEdits(files, [{ ...edit, file: 'rules.json', find: '"firstBlood": 100', replace: '"firstBlood": 150' }], notes).files['rules.json']!).killGold.firstBlood).toBe(150)
})

test('shipped rules load and carry no comments into the prompt', () => {
  const k = new Knowledge('knowledge', path.join(os.tmpdir(), 'league-companion-none'))
  expect(k.rules.patch).toBe('16.24')
  expect(k.text()).not.toContain('<!--')
  expect(() => k.approve()).toThrow('no update')
})

test('champ select reads picks but not names', () => {
  const c = (cellId: number, championId: number, assignedPosition = '') => ({ cellId, championId, assignedPosition, gameName: 'Secret' })
  const picks = readSession({ localPlayerCellId: 1, myTeam: [c(0, 86, 'top'), { ...c(1, 0, 'middle'), championPickIntent: 103 }], theirTeam: [c(5, 238), c(6, 0)] })
  expect(picks).toEqual({ role: 'mid', you: 103, team: [{ role: 'top', champion: 86, you: false }, { role: 'mid', champion: 103, you: true }], enemies: [238], foes: 2, banned: [], locked: false })
  // Bans come from the finished list and from turns still in progress. A hover isn't a lock.
  const turn = (actorCellId: number, type: string, championId: number, completed: boolean) => ({ actorCellId, type, championId, completed })
  const later = readSession({ localPlayerCellId: 1, myTeam: [c(1, 103, 'middle')], theirTeam: [c(5, 238)], bans: { myTeamBans: [55, 0], theirTeamBans: [84] }, actions: [[turn(0, 'ban', 55, true), turn(5, 'ban', 7, true), turn(6, 'ban', 99, false)], [turn(1, 'pick', 103, false)]] })
  expect(later).toMatchObject({ banned: [55, 84, 7], locked: false })
  expect(readSession({ localPlayerCellId: 1, myTeam: [c(1, 103, 'middle')], theirTeam: [], actions: [[turn(1, 'pick', 103, true)]] }).locked).toBe(true)
})

test('guesses enemy roles from where champions are usually played', () => {
  const champ = (name: string) => ({ id: name, key: 1, name, opgg: name, tags: [], info: { attack: 5, defense: 5, magic: 5 } })
  const row = (champion: string, play: number) => ({ champion, play, win: 0, pick_rate: 0, ban_rate: 0, tier: 1, rank: 1 })
  const lanes = new Map([['top', [row('Garen', 90000), row('Sett', 50000)]], ['mid', [row('Garen', 900), row('Zed', 160000)]], ['support', [row('Sett', 20000)]]] as const)
  const guess = (names: string[], sure?: { champion: string; role: 'mid' }) => Object.fromEntries(guessRoles(names.map(champ), lanes as any, sure))
  expect(guess(['Zed', 'Garen'])).toEqual({ Garen: 'top', Zed: 'mid' })
  expect(guess(['Sett'])).toEqual({ Sett: 'top' })
  // Two top laners can't share a lane, so the flexible one moves.
  expect(guess(['Sett', 'Garen'])).toEqual({ Garen: 'top', Sett: 'support' })
  // What you say about your own lane wins.
  expect(guess(['Zed', 'Garen'], { champion: 'Garen', role: 'mid' })).toMatchObject({ Garen: 'mid' })
  expect(guess(['Nobody'])).toEqual({})
})
