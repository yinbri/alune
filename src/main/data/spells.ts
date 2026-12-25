import type { AbilityPiece } from '../../shared/types'

/**
 * Fills the game's own ability tooltips with the game's own numbers.
 *
 * A tooltip is a sentence with holes in it ("dealing @TotalDamage@ physical damage"). Each hole names either a plain value per rank
 * or a formula built from values and the champion's stats. Everything here is read, never worked out from memory:
 * when any part of a formula is something this file doesn't know for certain, the whole ability is left alone and the app keeps its short description.
 */

type Json = Record<string, unknown>
const isObject = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Game files name things by a hash when the name isn't public. This is that hash. */
export function hash(name: string): string {
  let h = 0x811c9dc5
  for (const c of Buffer.from(name.toLowerCase())) h = Math.imul(h ^ c, 0x01000193) >>> 0
  return `{${h.toString(16).padStart(8, '0')}}`
}

/** One number per rank, or one number for all of them. */
type Ranks = number[]
/** A value that grows with champion level instead of ability rank. */
interface Span { from: number; to: number }
interface Term { ratio: Ranks | Span; stat: string }
/** What a formula comes to: a flat part, a part that grows with level, and parts that grow with a stat. */
interface Amount { flat: Ranks | null; level: Span | null; terms: Term[] }

/**
 * Only the stats checked against champions whose numbers are well known: Varus and Zed (bonus AD), Garen and Jinx (AD), Ahri (AP),
 * Nautilus and Braum (health), Leona and Galio (armor, magic resist) and Pyke (lethality). A code that isn't here stops the formula.
 * Attack speed (4), move speed (7) and crit chance (8) are known but left out on purpose: the game counts them in other units,
 * so a ratio of them printed as a percent reads wrong ("+400% critical strike chance").
 */
const STAT: Record<number, string> = { 0: 'AP', 1: 'armor', 2: 'AD', 6: 'magic resist', 12: 'max health', 29: 'lethality' }
const FORMULA: Record<number, string> = { 0: '', 1: 'base ', 2: 'bonus ' }
const LEVELS = 18

const isSpan = (x: Ranks | Span): x is Span => !Array.isArray(x)
const every = (n: number, ranks: number): Ranks => Array<number>(ranks).fill(n)
const zip = (a: Ranks, b: Ranks, f: (x: number, y: number) => number): Ranks => a.map((x, i) => f(x, b[i]!))
const pure = (a: Amount): Ranks | null => (!a.level && !a.terms.length ? a.flat : null)

class Unknown extends Error {}
const stop = (why: string): never => { throw new Unknown(why) }

interface Spell { values: Map<string, Ranks>; calculations: Json; ranks: number; resource: string }

function onlyKeys(part: Json, ...allowed: string[]) {
  for (const k of Object.keys(part)) if (k !== '__type' && !allowed.includes(k)) stop(`${String(part.__type)} has ${k}`)
}
const number = (x: unknown, fallback = 0): number => (x === undefined ? fallback : typeof x === 'number' && Number.isFinite(x) ? x : stop('not a number'))

function value(s: Spell, name: unknown): Ranks {
  if (typeof name !== 'string') return stop('unnamed value')
  return s.values.get(name.toLowerCase()) ?? s.values.get(hash(name)) ?? stop(`no value ${name}`)
}
function stat(part: Json): string {
  const which = STAT[number(part.mStat)], how = FORMULA[number(part.mStatFormula)]
  return which === undefined || how === undefined ? stop(`stat ${String(part.mStat ?? 0)}/${String(part.mStatFormula ?? 0)}`) : (how + which).replace('bonus max health', 'bonus health')
}
/** A value by champion level. Only the plain shapes: a start and an end, or steps at given levels. */
function byLevel(part: Json): Span {
  if (part.__type === 'ByCharLevelInterpolationCalculationPart') {
    onlyKeys(part, 'mStartValue', 'mEndValue')
    return { from: number(part.mStartValue), to: number(part.mEndValue) }
  }
  onlyKeys(part, 'mLevel1Value', 'mBreakpoints', 'mInitialBonusPerLevel')
  const from = number(part.mLevel1Value)
  const steps = new Map<number, Json>()
  for (const b of Array.isArray(part.mBreakpoints) ? part.mBreakpoints : []) {
    if (!isObject(b)) return stop('breakpoint')
    onlyKeys(b, 'mLevel', 'mAdditionalBonusAtThisLevel', 'mBonusPerLevelAtAndAfter')
    steps.set(typeof b.mLevel === 'number' ? b.mLevel : stop('step with no level'), b)
  }
  // Each level adds the going rate, which a step can change, plus any one-off bonus at that level.
  let to = from, each = number(part.mInitialBonusPerLevel)
  for (let level = 2; level <= LEVELS; level++) {
    const step = steps.get(level)
    if (step?.mBonusPerLevelAtAndAfter !== undefined) each = number(step.mBonusPerLevelAtAndAfter)
    to += each + number(step?.mAdditionalBonusAtThisLevel)
  }
  return { from, to }
}

function evaluate(s: Spell, part: unknown): Amount {
  if (!isObject(part)) return stop('not a part')
  const flat = (r: Ranks): Amount => ({ flat: r, level: null, terms: [] })
  switch (part.__type) {
    case 'NamedDataValueCalculationPart': onlyKeys(part, 'mDataValue'); return flat(value(s, part.mDataValue))
    case 'NumberCalculationPart': onlyKeys(part, 'mNumber'); return flat(every(number(part.mNumber), s.ranks))
    case 'StatByNamedDataValueCalculationPart': onlyKeys(part, 'mDataValue', 'mStat', 'mStatFormula'); return { flat: null, level: null, terms: [{ ratio: value(s, part.mDataValue), stat: stat(part) }] }
    case 'StatByCoefficientCalculationPart': onlyKeys(part, 'mCoefficient', 'mStat', 'mStatFormula'); return { flat: null, level: null, terms: [{ ratio: every(number(part.mCoefficient), s.ranks), stat: stat(part) }] }
    case 'StatBySubPartCalculationPart': {
      onlyKeys(part, 'mSubpart', 'mStat', 'mStatFormula')
      const of = evaluate(s, part.mSubpart)
      if (of.terms.length || (of.flat && of.level)) return stop('ratio of a ratio')
      return { flat: null, level: null, terms: [{ ratio: of.level ?? of.flat ?? every(0, s.ranks), stat: stat(part) }] }
    }
    case 'ByCharLevelInterpolationCalculationPart': case 'ByCharLevelBreakpointsCalculationPart': return { flat: null, level: byLevel(part), terms: [] }
    case 'EffectValueCalculationPart': onlyKeys(part, 'mEffectIndex'); return flat(value(s, `Effect${number(part.mEffectIndex)}Amount`))
    case 'AbilityResourceByCoefficientCalculationPart': {
      onlyKeys(part, 'mCoefficient', 'mStatFormula')
      const how = FORMULA[number(part.mStatFormula)]
      if (s.resource !== 'Mana' || how === undefined) return stop('resource')
      return { flat: null, level: null, terms: [{ ratio: every(number(part.mCoefficient), s.ranks), stat: `${how || 'max '}mana` }] }
    }
    // Ability haste shortens it in a game. What's written is the time before any haste, as the game's own tooltip starts from.
    case 'CooldownMultiplierCalculationPart': onlyKeys(part); return flat(every(1, s.ranks))
    case 'SumOfSubPartsCalculationPart': onlyKeys(part, 'mSubparts'); return sum(s, part.mSubparts)
    case 'ProductOfSubPartsCalculationPart': {
      onlyKeys(part, 'mPart1', 'mPart2')
      const a = evaluate(s, part.mPart1), b = evaluate(s, part.mPart2), one = pure(a), other = pure(b)
      return one ? times(b, one) : other ? times(a, other) : stop('product of two formulas')
    }
    default: return stop(String(part.__type))
  }
}
function sum(s: Spell, parts: unknown): Amount {
  if (!Array.isArray(parts)) return stop('no parts')
  const out: Amount = { flat: null, level: null, terms: [] }
  for (const p of parts) {
    const a = evaluate(s, p)
    if (a.flat) out.flat = out.flat ? zip(out.flat, a.flat, (x, y) => x + y) : a.flat
    if (a.level) out.level = out.level ? { from: out.level.from + a.level.from, to: out.level.to + a.level.to } : a.level
    out.terms.push(...a.terms)
  }
  return out
}
function times(a: Amount, by: Ranks): Amount {
  const same = by.every((x) => x === by[0])
  const span = (v: Span): Span => (same ? { from: v.from * by[0]!, to: v.to * by[0]! } : stop('level value by rank'))
  return { flat: a.flat && zip(a.flat, by, (x, y) => x * y), level: a.level && span(a.level), terms: a.terms.map((t) => ({ stat: t.stat, ratio: isSpan(t.ratio) ? span(t.ratio) : zip(t.ratio, by, (x, y) => x * y) })) }
}

const SHOWN = ['mSimpleTooltipCalculationDisplay', 'mExpandedTooltipCalculationDisplay', 'DamageType', 'tooltipOnly', 'mPrecision']
/** A named formula, which may be another formula times something. */
function calculate(s: Spell, name: string, seen = new Set<string>()): { amount: Amount; percent: boolean } | null {
  const c = s.calculations[name] ?? s.calculations[hash(name)] ?? Object.entries(s.calculations).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1]
  if (c === undefined) return null
  if (!isObject(c) || seen.has(name)) return stop('formula')
  seen.add(name)
  if (c.__type === 'GameCalculation') {
    onlyKeys(c, 'mFormulaParts', 'mMultiplier', 'mDisplayAsPercent', ...SHOWN)
    const amount = sum(s, c.mFormulaParts)
    const by = c.mMultiplier === undefined ? null : pure(evaluate(s, c.mMultiplier)) ?? stop('multiplier is a formula')
    return { amount: by ? times(amount, by) : amount, percent: c.mDisplayAsPercent === true }
  }
  if (c.__type === 'GameCalculationModified') {
    onlyKeys(c, 'mModifiedGameCalculation', 'mMultiplier', ...SHOWN)
    const inner = typeof c.mModifiedGameCalculation === 'string' ? calculate(s, c.mModifiedGameCalculation, seen) : null
    if (!inner) return stop('nothing to modify')
    return { amount: times(inner.amount, pure(evaluate(s, c.mMultiplier)) ?? stop('multiplier is a formula')), percent: inner.percent }
  }
  // A formula that changes while a buff is up: the tooltip shows the one without it.
  if (c.__type === 'GameCalculationConditional' && typeof c.mDefaultGameCalculation === 'string') return calculate(s, c.mDefaultGameCalculation, seen) ?? stop('no default formula')
  return stop(String(c.__type))
}

/** Game numbers are stored in single precision, so 0.8 arrives as 0.800000011920929. */
const tidy = (n: number) => String(Math.round(n * 1000) / 1000)
const ranks = (r: Ranks, scale = 1) => (r.every((x) => x === r[0]) ? tidy(r[0]! * scale) : r.map((x) => tidy(x * scale)).join(' / '))
const span = (v: Span, scale = 1) => (v.from === v.to ? tidy(v.from * scale) : `${tidy(v.from * scale)}–${tidy(v.to * scale)}`)

/** "50 / 100 / 150 (+80% bonus AD)", the way the game and the wiki write it. */
export function write(a: Amount, percent: boolean): string {
  const unit = percent ? '%' : '', scale = percent ? 100 : 1
  const zero = (r: Ranks | null) => !r || r.every((x) => x === 0)
  const main = [zero(a.flat) ? '' : ranks(a.flat!, scale) + unit, a.level ? `${span(a.level, scale)}${unit} by level` : ''].filter(Boolean).join(' + ')
  const terms = a.terms.filter((t) => isSpan(t.ratio) || !zero(t.ratio)).map((t) => {
    // A percent that grows with a stat is tiny per point, so it is given per 100.
    const size = isSpan(t.ratio) ? `${span(t.ratio, percent ? 10_000 : 100)}%` : `${ranks(t.ratio, percent ? 10_000 : 100)}%`
    return `${size}${percent ? ' per 100' : ''} ${t.stat}${isSpan(t.ratio) ? ', by level' : ''}`
  })
  if (!main) return terms.length ? terms.join(' + ') : `0${unit}`
  return terms.length ? `${main} (+${terms.join(') (+')})` : main
}

/** The game's tooltip tags that say what a phrase is about. The rest only style the text. */
const TAGS: Record<string, AbilityPiece['kind']> = {
  physicaldamage: 'physical', magicdamage: 'magic', truedamage: 'true', healing: 'heal', shield: 'shield', speed: 'move', attackspeed: 'speed', lifesteal: 'vamp',
  scalead: 'ad', scaleap: 'ap', scalearmor: 'armor', scalemr: 'mr', scalemana: 'mana', scalehealth: 'health', scalelevel: 'key',
  status: 'status', keywordmajor: 'key', keywordstealth: 'key', spellname: 'key', attention: 'key', spellpassive: 'key', spellactive: 'key', recast: 'key',
}

export interface RawSpellData {
  tooltip: string; ranks: number
  /** "Mana", "Energy" and so on. */
  resource?: string
  /** Numbered values, and cost, cooldown and recharge time, each listed from rank 1. */
  effects?: Record<string, number[]>; cost?: number[]; cooldown?: number[]; recharge?: number[]
  spell: unknown
  /** Another of the champion's spells, for tooltips that quote one. */
  other?: (name: string) => unknown
}

function open(raw: RawSpellData, spell: unknown): Spell {
  const from = isObject(spell) ? spell : {}
  const list = (v: unknown, skip: number) => (Array.isArray(v) && v.length >= raw.ranks + skip && v.every((x) => typeof x === 'number') ? (v as number[]).slice(skip, raw.ranks + skip) : null)
  const values = new Map<string, Ranks>()
  const add = (name: string, r: Ranks | null) => { if (r) values.set(name.toLowerCase(), r) }
  if (spell === raw.spell) {
    add('Cost', list(raw.cost, 0)); add('Cooldown', list(raw.cooldown, 0)); add('AmmoRechargeTime', list(raw.recharge, 0))
    // These, like the game's own values below, list rank 0 first: the ability before it is learned.
    for (const [k, v] of Object.entries(raw.effects ?? {})) add(k, list(v, 1))
  }
  for (const d of Array.isArray(from.DataValues) ? from.DataValues : []) if (isObject(d) && typeof d.name === 'string') add(d.name, list(d.values, 1))
  return { values, calculations: isObject(from.mSpellCalculations) ? from.mSpellCalculations : {}, ranks: raw.ranks, resource: raw.resource ?? '' }
}
/** What goes in one hole, such as "TotalDamage", "SlowPercent*-100" or "spell.VarusW:OnHitDamage". */
function hole(raw: RawSpellData, own: Spell, text: string): string {
  const m = /^(?:spell\.(\w+):)?(\w+?)(?:\*(-?[\d.]+))?$/i.exec(text) ?? stop(`hole ${text.replace(/^spell\.\w+:.*/i, 'spell.other:value.n')}`)
  const s = m[1] ? open(raw, raw.other?.(m[1]) ?? stop('no such spell')) : own
  const name = m[2]!, by = m[3] === undefined ? 1 : Number(m[3])
  const c = calculate(s, name)
  if (c) return write(by === 1 ? c.amount : times(c.amount, every(by, s.ranks)), c.percent)
  return ranks(s.values.get(name.toLowerCase()) ?? stop(/^f\d+$/i.test(name) ? 'a value only the running game knows' : 'missing value'), by)
}
const HOLE = /@([^@<>\s]+)@/g
const bare = (tooltip: string) => tooltip.replace(/@SpellModifierDescriptionAppend@/g, '').replace(/%i:\w+%/g, '')

/** The tooltip with every hole filled, or null when even one couldn't be filled for certain. */
export function fill(raw: RawSpellData): AbilityPiece[] | null {
  try {
    const own = open(raw, raw.spell)
    const text = bare(raw.tooltip).replace(HOLE, (_, h: string) => hole(raw, own, h))
    if (text.includes('@')) return null
    const pieces: AbilityPiece[] = []
    const opened: (AbilityPiece['kind'])[] = []
    for (const part of text.split(/(<[^>]+>)/)) {
      const tag = /^<(\/?)\s*(\w+)[^>]*>$/.exec(part)
      if (!tag) { if (part) pieces.push({ text: part.replace(/&nbsp;/g, ' '), ...(opened.at(-1) && { kind: opened.at(-1) }) }); continue }
      const name = tag[2]!.toLowerCase()
      if (name === 'br' || name === 'li') { if (!tag[1]) pieces.push({ text: '\n' }) } else if (tag[1]) opened.pop()
      else opened.push(TAGS[name] ?? opened.at(-1))
    }
    // Join neighbours of one kind, then drop the blank lines and stray spaces left where a tag stood.
    const out = pieces.reduce<AbilityPiece[]>((all, p) => {
      const last = all.at(-1)
      if (last && last.kind === p.kind) last.text += p.text; else all.push({ ...p })
      return all
    }, []).map((p) => ({ ...p, text: p.text.replace(/[ \t]+/g, ' ').replace(/ ?\n[\n ]*/g, '\n') })).filter((p) => p.text)
    if (out[0]) out[0].text = out[0].text.trimStart()
    if (out.at(-1)) out.at(-1)!.text = out.at(-1)!.text.trimEnd()
    const kept = out.filter((p) => p.text)
    return kept.length ? kept : null
  } catch (e) {
    if (e instanceof Unknown) return null
    throw e
  }
}
/** Why an ability couldn't be filled, for measuring how much of the game this covers. */
export function whyNot(raw: RawSpellData): string | null {
  const own = open(raw, raw.spell)
  for (const [, h] of bare(raw.tooltip).matchAll(HOLE)) {
    try { hole(raw, own, h!) } catch (e) { if (e instanceof Unknown) return e.message.replace(/\{[0-9a-f]{8}\}/g, '{hash}').replace(/^no value .*/, 'missing value'); throw e }
  }
  return null
}
/** The filled tooltip as one line of plain text. */
export const flatten = (pieces: AbilityPiece[]) => pieces.map((p) => p.text).join('').replace(/\s*\n\s*/g, ' ').trim()
