/** A word or phrase about the game that gets its own color or picture. */
export const KINDS = ['ad', 'ap', 'physical', 'magic', 'true', 'apen', 'mpen', 'speed', 'health', 'mana', 'armor', 'mr', 'move', 'crit', 'vamp', 'haste', 'heal', 'gold', 'turret', 'dragon', 'baron', 'herald', 'grubs'] as const
export type Kind = (typeof KINDS)[number]
/** These only get a picture. The others are colored too. */
export const PLAIN: readonly Kind[] = ['turret', 'dragon', 'baron', 'herald', 'grubs']
export type Piece = { text: string } | { text: string; kind: Kind } | { text: string; champion: string } | { text: string; item: string }

/** Longer phrases come first, so "armor penetration" isn't read as "armor". Short forms like AD only count in capitals. */
const TERMS: [Kind, string, exact?: boolean][] = [
  ['ad', 'attack damage'], ['ad', 'AD', true], ['physical', 'physical[ -]damage'], ['apen', 'armor penetration|armor pen|lethality'],
  ['ap', 'ability power'], ['ap', 'AP', true], ['mpen', 'magic penetration|magic pen'],
  ['magic', 'magic[ -]damage'], ['true', 'true[ -]damage'], ['speed', 'attack speed'],
  ['mr', 'magic resistance|magic resist'], ['mr', 'MR', true],
  ['health', 'health regeneration|health regen|health'], ['health', 'HP', true],
  ['mana', 'mana regeneration|mana regen|mana'], ['armor', 'armor'],
  ['move', 'movement speed|move speed'], ['crit', 'critical strike chance|critical strike damage|critical strikes?|crit chance|crits?'],
  ['vamp', 'life steal|lifesteal|omnivamp|physical vamp'], ['haste', 'ability haste'], ['heal', 'heal(?:s|ed|ing)?'], ['gold', 'gold'],
  ['turret', 'turrets?|towers?'],
  ['dragon', 'elder dragon|dragons?|drakes?'], ['baron', 'baron nashor|baron'], ['herald', 'rift herald|herald'], ['grubs', 'voidgrubs?|grubs'],
]
/** "30% bonus", "+105" or "3,250" in front of a stat belongs to it. */
const amount = (words: string) => String.raw`(?:[+\u2212-]?\d[\d.,]*%?(?:\s?[/\u2013-]\s?\d[\d.,]*%?)*\s+)?(?:(?:${words})\s+)*`
const loose = TERMS.filter((t) => !t[2]), exact = TERMS.filter((t) => t[2])
const STATS = new RegExp(String.raw`(?<![\w'\u2019:.,])${amount('bonus|total|base|maximum|max|missing|current')}(?:${loose.map(([, p], i) => `(?<l${i}>${p})`).join('|')})(?![\w])`, 'gi')
const SHORT = new RegExp(String.raw`(?<![\w'\u2019:.,])${amount('[Bb]onus|[Tt]otal|[Bb]ase')}(?:${exact.map(([, p], i) => `(?<e${i}>${p})`).join('|')})(?![\w])`, 'g')

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export interface Names { champions: string[]; items: string[] }
/** One pattern for every champion and item, longest name first. Short item names are too easy to hit by accident. */
export function nameFinder({ champions, items }: Names): { find: RegExp; champions: Set<string>; items: Set<string> } | null {
  if (!champions.length && !items.length) return null
  const c = new Set(champions), i = new Set(items.filter((n) => n.length >= 6 && /^[A-Z]/.test(n) && !c.has(n)))
  const all = [...c, ...i].sort((a, b) => b.length - a.length)
  return all.length ? { find: new RegExp(String.raw`(?<![\w])(?:${all.map(escape).join('|')})(?![\w])`, 'g'), champions: c, items: i } : null
}

function split(text: string, find: RegExp, make: (m: RegExpExecArray) => Piece | null): Piece[] {
  const out: Piece[] = []
  let at = 0
  for (const m of text.matchAll(find)) {
    const piece = make(m)
    if (!piece) continue
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    out.push(piece)
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}
const kindOf = (m: RegExpExecArray, list: typeof TERMS, letter: string) => list[Number(Object.entries(m.groups ?? {}).find(([k, v]) => v !== undefined && k.startsWith(letter))?.[0].slice(1))]?.[0]

/** Cuts a sentence into plain text and the parts worth marking: names first, then stats, so "Rabadon's Deathcap" stays whole. */
export function mark(text: string, names?: ReturnType<typeof nameFinder>): Piece[] {
  const rest = (s: string): Piece[] => split(s, STATS, (m) => { const kind = kindOf(m, loose, 'l'); return kind ? { text: m[0], kind } : null })
    .flatMap((p) => ('kind' in p ? [p] : split(p.text, SHORT, (m) => { const kind = kindOf(m, exact, 'e'); return kind ? { text: m[0], kind } : null })))
  const named = names ? split(text, names.find, (m) => (names.champions.has(m[0]) ? { text: m[0], champion: m[0] } : { text: m[0], item: m[0] })) : [{ text }]
  return named.flatMap((p) => ('champion' in p || 'item' in p ? [p] : rest(p.text)))
}
