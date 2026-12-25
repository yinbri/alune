import { expect, test } from 'vitest'
import { mark, nameFinder } from '../src/shared/stats'

const marked = (text: string, names?: Parameters<typeof nameFinder>[0]) => mark(text, names && nameFinder(names)).filter((p) => !('text' in p && Object.keys(p).length === 1)).map((p) => ('kind' in p ? `${p.kind}:${p.text}` : 'champion' in p ? `champion:${p.text}` : `item:${(p as { text: string }).text}`))

test('a stat takes its number and "bonus" with it', () => {
  expect(marked('he gains 10% / 15% bonus attack speed and bonus attack damage')).toEqual(['speed:10% / 15% bonus attack speed', 'ad:bonus attack damage'])
  expect(marked('105 Ability Power')).toEqual(['ap:105 Ability Power'])
  expect(marked('+8% bonus AD and AP')).toEqual(['ad:+8% bonus AD', 'ap:AP'])
  expect(marked('deals 20–60 magic damage, then true damage')).toEqual(['magic:20–60 magic damage', 'true:true damage'])
})

test('longer phrases win, and short forms need capitals', () => {
  expect(marked('armor penetration, armor and magic resist')).toEqual(['apen:armor penetration', 'armor:armor', 'mr:magic resist'])
  expect(marked('an ad for a map')).toEqual([])
  expect(marked('your health and mana are low')).toEqual(['health:health', 'mana:mana'])
  expect(marked('unhealthy healthbar')).toEqual([])
})

test('things in the game get a picture', () => {
  expect(marked('a champion takedown near Baron, with 1,400 unspent gold')).toEqual(['baron:Baron', 'gold:gold'])
  expect(marked('Dragon is up in 60s; their turrets are down')).toEqual(['dragon:Dragon', 'turret:turrets'])
  // A clock time stays whole.
  expect(marked('At 24:10 Baron spawns')).toEqual(['baron:Baron'])
})

test('champions and items are found by name, whole and before stats', () => {
  const names = { champions: ['Ahri', 'Vi', 'Zed'], items: ["Rabadon's Deathcap", 'Sorcerer\'s Shoes', 'Gold'] }
  expect(marked("Ahri should buy Rabadon's Deathcap into Zed for ability power", names)).toEqual(['champion:Ahri', "item:Rabadon's Deathcap", 'champion:Zed', 'ap:ability power'])
  // A name inside another word is not that champion.
  expect(marked('Victory for Viktor, not Vi\'s', names)).toEqual(['champion:Vi'])
  expect(marked('300 gold', names)).toEqual(['gold:300 gold'])
})

test('nothing is lost or reordered', () => {
  const text = "Zed deals 30% bonus physical damage. Buy Zhonya's Hourglass (50 armor) at 3,250 gold."
  expect(mark(text, nameFinder({ champions: ['Zed'], items: ["Zhonya's Hourglass"] })).map((p) => p.text).join('')).toBe(text)
})
