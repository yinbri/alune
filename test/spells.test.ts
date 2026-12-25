import { expect, test } from 'vitest'
import { GameData, readKit } from '../src/main/data/cdragon'
import { fill, flatten, hash } from '../src/main/data/spells'
import { Store } from '../src/main/store'

const value = (name: string, ...v: number[]) => ({ name, values: [0, ...v, v.at(-1)!], __type: 'SpellDataValue' })
const same = (name: string, v: number, ranks = 5) => ({ name, values: Array(ranks + 2).fill(v), __type: 'SpellDataValue' })
const named = (mDataValue: string) => ({ mDataValue, __type: 'NamedDataValueCalculationPart' })
const calc = (...mFormulaParts: unknown[]) => ({ mFormulaParts, __type: 'GameCalculation' })
const text = (raw: Parameters<typeof fill>[0]) => { const out = fill(raw); return out && flatten(out) }

// Varus Q as the game ships it, float noise and hashed formula name included. The wiki gives the same numbers.
const varusQ = {
  DataValues: [value('BaseDamageMin', 50, 100, 150, 200, 250), same('tADRatioMin', 0.800000011920929), same('MaxChannelAmp', 0.699999988079071), same('MoveSpeedMod', -0.20000000298023224)],
  mSpellCalculations: {
    [hash('TotalDamageMin')]: calc(named('BaseDamageMin'), { mStat: 2, mStatFormula: 2, mDataValue: 'tADRatioMin', __type: 'StatByNamedDataValueCalculationPart' }),
    TotalDamageMax: { mMultiplier: { mSubparts: [{ mNumber: 1, __type: 'NumberCalculationPart' }, named('MaxChannelAmp')], __type: 'SumOfSubPartsCalculationPart' }, mModifiedGameCalculation: hash('TotalDamageMin'), __type: 'GameCalculationModified' },
  },
}

test('a tooltip is filled with the game\'s numbers by rank', () => {
  const out = fill({ ranks: 5, spell: varusQ, tooltip: '<status>Slowing</status> himself by @MoveSpeedMod*-100@%, dealing <physicalDamage>@TotalDamageMin@ physical damage</physicalDamage><br><br>up to <physicalDamage>@TotalDamageMax@</physicalDamage>.@SpellModifierDescriptionAppend@' })
  expect(out).toEqual([
    { text: 'Slowing', kind: 'status' }, { text: ' himself by 20%, dealing ' }, { text: '50 / 100 / 150 / 200 / 250 (+80% bonus AD) physical damage', kind: 'physical' },
    { text: '\nup to ' }, { text: '85 / 170 / 255 / 340 / 425 (+136% bonus AD)', kind: 'physical' }, { text: '.' },
  ])
})

test('ratios with no stat named are ability power, and a percent that grows with a stat is given per 100', () => {
  const spell = {
    DataValues: [value('Base', 0.025, 0.03, 0.035)],
    mSpellCalculations: {
      Damage: calc({ mNumber: 75, __type: 'NumberCalculationPart' }, { mCoefficient: 0.3499999940395355, __type: 'StatByCoefficientCalculationPart' }),
      Percent: { ...calc(named('Base'), { mSubpart: { mNumber: 0.00014, __type: 'NumberCalculationPart' }, __type: 'StatBySubPartCalculationPart' }), mDisplayAsPercent: true },
    },
  }
  expect(text({ ranks: 3, spell, tooltip: '@Damage@ and @Percent@ max Health' })).toBe('75 (+35% AP) and 2.5 / 3 / 3.5% (+1.4% per 100 AP) max Health')
})

test('values that grow with champion level show where they start and end', () => {
  // Pyke's execute: 250 at level 6, then 40, 30, 20 and 10 more per level, ending at 550.
  const steps = [[7, 40], [10, 30], [12, 20], [17, 10]].map(([mLevel, mBonusPerLevelAtAndAfter]) => ({ mLevel, mBonusPerLevelAtAndAfter, __type: 'Breakpoint' }))
  const spell = { mSpellCalculations: {
    Execute: calc({ mLevel1Value: 250, mBreakpoints: steps, __type: 'ByCharLevelBreakpointsCalculationPart' }, { mStat: 29, mCoefficient: 1.5, __type: 'StatByCoefficientCalculationPart' }),
    Heal: calc({ mStartValue: 75, mEndValue: 165, __type: 'ByCharLevelInterpolationCalculationPart' }),
  } }
  expect(text({ ranks: 3, spell, tooltip: 'below @Execute@, healing @Heal@' })).toBe('below 250–550 by level (+150% lethality), healing 75–165 by level')
})

test('an ability is left alone when any number in it is not certain', () => {
  const tooltip = 'deals @Damage@ and slows by @Slow@%'
  const ok = { DataValues: [same('Slow', 30)], mSpellCalculations: { Damage: calc({ mNumber: 10, __type: 'NumberCalculationPart' }) } }
  expect(text({ ranks: 5, spell: ok, tooltip })).toBe('deals 10 and slows by 30%')
  const cases: Record<string, unknown> = {
    'a part this reader has never seen': { mSomething: 1, __type: 'BrandNewCalculationPart' },
    'a stat code nobody has checked': { mStat: 31, mCoefficient: 1, __type: 'StatByCoefficientCalculationPart' },
    'crit chance, which the game counts in units that would print wrong': { mStat: 8, mCoefficient: 4, __type: 'StatByCoefficientCalculationPart' },
    'a known part with a field that changes its meaning': { mNumber: 10, mSurprise: true, __type: 'NumberCalculationPart' },
    'stacks, which only the running game knows': { mBuffName: 'x', mDataValue: 'Slow', __type: 'BuffCounterByNamedDataValueCalculationPart' },
  }
  for (const [why, part] of Object.entries(cases)) expect(fill({ ranks: 5, spell: { ...ok, mSpellCalculations: { Damage: calc(part) } }, tooltip }), why).toBeNull()
  expect(fill({ ranks: 5, spell: ok, tooltip: 'deals @Damage@ and @f1@ more' })).toBeNull()
  expect(fill({ ranks: 5, spell: { mSpellCalculations: ok.mSpellCalculations }, tooltip })).toBeNull()
})

test('mana ratios need a mana champion, and one tooltip can quote another spell', () => {
  const mana = { mSpellCalculations: { Damage: calc({ mCoefficient: 0.02, mStatFormula: 2, __type: 'AbilityResourceByCoefficientCalculationPart' }) } }
  expect(text({ ranks: 5, resource: 'Mana', spell: mana, tooltip: '@Damage@' })).toBe('2% bonus mana')
  expect(fill({ ranks: 5, resource: 'Energy', spell: mana, tooltip: '@Damage@' })).toBeNull()
  const other = (name: string) => (name === 'OtherSpell' ? { DataValues: [value('Bonus', 1, 2, 3, 4, 5)] } : undefined)
  expect(text({ ranks: 5, spell: {}, other, tooltip: 'plus @spell.OtherSpell:Bonus@' })).toBe('plus 1 / 2 / 3 / 4 / 5')
  expect(fill({ ranks: 5, spell: {}, other, tooltip: 'plus @spell.Missing:Bonus@' })).toBeNull()
})

test('a champion\'s files are read once per patch, and a failed download leaves abilities as they were', async () => {
  const shape = { id: 'Varus', key: 110, resource: 'Mana', ranks: [5, 5, 5, 3] }
  const files = {
    champion: { spells: [{ spellKey: 'q', dynamicDescription: 'deals @TotalDamageMin@', effectAmounts: {} }, { spellKey: 'w', dynamicDescription: 'deals @Nothing@' }] },
    spells: { 'Characters/Varus/CharacterRecords/Root': { __type: 'CharacterRecord', spells: ['Q', 'W'] }, Q: { __type: 'SpellObject', mSpell: varusQ }, W: { __type: 'SpellObject', mSpell: {} } },
  }
  expect(readKit(shape, files).map((k) => k && flatten(k))).toEqual(['deals 50 / 100 / 150 / 200 / 250 (+80% bonus AD)', null, null, null])
  let loads = 0, patch = '16.24'
  const data = new GameData(new Store(':memory:'), async () => patch, async () => { loads++; if (patch === '16.25') throw new Error('offline'); return files })
  expect((await data.kit(shape))[0]).toBeTruthy()
  await data.kit(shape)
  expect(loads).toBe(1)
  patch = '16.25'
  expect(await data.kit(shape)).toEqual([null, null, null, null])
  // A failure is remembered for a while, so a lookup mid-game doesn't wait on a second try.
  await data.kit(shape)
  expect(loads).toBe(2)
})
