/**
 * The format the AI writes answers in: Markdown with a few tags, such as <row> or <stat>.
 * The app reads the tags and formulas itself. Nothing the AI writes is ever run as code.
 */
export const BLOCKS = ['row', 'card', 'stat', 'bars', 'line', 'table', 'pick', 'tabs', 'tab', 'slider', 'note'] as const
export type Block = (typeof BLOCKS)[number]
/** These hold nothing, so a forgotten slash doesn't swallow the rest of the answer. */
const EMPTY = new Set<string>(['stat', 'bars', 'line', 'table', 'slider'])
export type Attr = { text: string } | { formula: string }
export interface Tag { tag: Block; attrs: Record<string, Attr>; children: Node[] }
export type Node = string | Tag
/** Facts the app looked up, by the name the AI uses for them. */
export type Data = Record<string, unknown>

const ATTR = String.raw`[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|\{[^{}]*\})`
const TAG = new RegExp(String.raw`<(/?)([a-z]+)((?:\s+${ATTR})*)\s*(/?)>`, 'gi')
const MAX_DEPTH = 8

/** Hides a tag or formula that is still being written. */
const HALF_TAG = new RegExp(String.raw`<(?:/?[a-z]*|[a-z]+(?:\s+${ATTR})*\s*(?:/|[a-z]+\s*(?:=\s*(?:"[^"]*|'[^']*|\{[^{}]*)?)?)?)$`, 'i')
export const trimUnfinished = (text: string) => text.replace(HALF_TAG, '').replace(/\{[^{}\n]*$/, '')

export function parseAnswer(text: string): Node[] {
  const root: Node[] = []
  const open: Tag[] = []
  const into = () => open.at(-1)?.children ?? root
  const addText = (s: string) => {
    if (!s.trim()) return
    const list = into()
    if (typeof list.at(-1) === 'string') list[list.length - 1] += s
    else list.push(s)
  }
  let at = 0
  for (const m of text.replace(/^```\w*[ \t]*$/gm, (f) => ' '.repeat(f.length)).matchAll(TAG)) {
    const [all, closing, name, attrs, self] = m as unknown as [string, string, string, string, string]
    const tag = name.toLowerCase()
    if (tag === 'champ' || tag === 'item') continue // Small pictures stay inside their sentence.
    addText(text.slice(at, m.index).replace(/^```\w*[ \t]*$/gm, ''))
    at = m.index! + all.length
    if (!BLOCKS.includes(tag as Block)) continue
    if (closing) {
      const i = open.findLastIndex((t) => t.tag === tag)
      if (i >= 0) open.length = i
      continue
    }
    const node: Tag = { tag: tag as Block, attrs: readAttrs(attrs), children: [] }
    into().push(node)
    if (!self && !EMPTY.has(tag) && open.length < MAX_DEPTH) open.push(node)
  }
  addText(text.slice(at).replace(/^```\w*[ \t]*$/gm, ''))
  return root
}

export function readAttrs(text: string): Record<string, Attr> {
  const out: Record<string, Attr> = {}
  for (const m of text.matchAll(/([a-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^{}]*)\})/gi)) out[m[1]!.toLowerCase()] = m[4] !== undefined ? { formula: m[4] } : { text: m[2] ?? m[3] ?? '' }
  return out
}

/** `key` is the field a value came from, which says how to show it. `known` is false when the AI typed the number itself. */
export interface Value { value: unknown; key?: string; known: boolean }
const NONE: Value = { value: undefined, known: false }
const FUNCTIONS: Record<string, (...n: number[]) => number> = { round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, abs: Math.abs }

/** Works out a formula: numbers, + - * / ( ), names like ahri_mid.hardest[0].winRate, and a few functions. Undefined when it can't. */
export function evaluate(formula: string, data: Data): Value {
  const tokens = formula.match(/\d+(?:\.\d+)?|[a-z_]\w*|"[^"]*"|\S/gi) ?? []
  if (tokens.length > 200) return NONE
  let i = 0
  const eat = (t: string) => (tokens[i] === t ? (i++, true) : false)
  const need = (t: string) => { if (!eat(t)) throw new Error('formula') }
  const num = (v: Value) => { if (typeof v.value !== 'number') throw new Error('formula'); return v.value }
  const math = (a: Value, b: Value, f: (x: number, y: number) => number): Value => ({ value: f(num(a), num(b)), known: a.known || b.known })

  const sum = (): Value => {
    let v = product()
    for (;;) {
      if (eat('+')) v = math(v, product(), (a, b) => a + b)
      else if (eat('-')) v = math(v, product(), (a, b) => a - b)
      else return v
    }
  }
  const product = (): Value => {
    let v = one()
    for (;;) {
      if (eat('*')) v = math(v, one(), (a, b) => a * b)
      else if (eat('/')) v = math(v, one(), (a, b) => a / b)
      else return v
    }
  }
  const one = (): Value => {
    if (eat('-')) { const v = one(); return { value: -num(v), known: v.known } }
    if (eat('(')) { const v = sum(); need(')'); return v }
    const t = tokens[i++]
    if (t === undefined) throw new Error('formula')
    if (/^\d/.test(t)) return { value: Number(t), known: false }
    if (t.startsWith('"') && t.length > 1) return { value: t.slice(1, -1), known: false }
    if (!/^[a-z_]/i.test(t)) throw new Error('formula')
    if (tokens[i] === '(') {
      i++
      const args = [sum()]
      while (eat(',')) args.push(sum())
      need(')')
      const known = args.some((a) => a.known)
      if (t === 'percent') return { value: num(args[0]!), key: 'winRate', known }
      if (t === 'points') return { value: num(args[0]!), key: 'versusAverage', known }
      const f = Object.hasOwn(FUNCTIONS, t) ? FUNCTIONS[t]! : undefined
      if (!f) throw new Error('formula')
      return { value: f(...args.map(num)), known }
    }
    let v: Value = field(data, t)
    for (;;) {
      if (eat('.')) v = field(v.value, tokens[i++] ?? '')
      else if (eat('[')) { const n = num(sum()); need(']'); v = { value: Array.isArray(v.value) ? v.value[n] : undefined, known: true } } else return v
    }
  }
  try {
    const v = sum()
    return i < tokens.length || (typeof v.value === 'number' && !Number.isFinite(v.value)) ? NONE : v
  } catch { return NONE }
}
/** Only fields that are really in the data, never anything built into JavaScript. */
function field(from: unknown, key: string): Value {
  if (Array.isArray(from) && key === 'length') return { value: from.length, known: true }
  return { value: typeof from === 'object' && from !== null && !Array.isArray(from) && Object.hasOwn(from, key) ? (from as Record<string, unknown>)[key] : undefined, key, known: true }
}

const isPercent = (key?: string) => /(rate|share)$/i.test(key ?? '')
/** Shows a value the way its field calls for, such as 0.476 as 47.6%. */
export function format(v: Value): string {
  const x = v.value
  if (typeof x === 'string') return x
  if (typeof x !== 'number') return '–'
  if (isPercent(v.key)) return `${(x * 100).toFixed(1)}%`
  if (v.key === 'versusAverage') return `${x < 0 ? '−' : '+'}${Math.abs(x * 100).toFixed(1)}`
  return x.toLocaleString('en-US', { maximumFractionDigits: Math.abs(x) < 100 ? 1 : 0 })
}
/** Fills in the {formulas} in a piece of text. */
export const fill = (text: string, data: Data) => text.replace(/\{([^{}\n]+)\}/g, (_, f: string) => format(evaluate(f, data)))

/** Looked-up facts as the AI sees them: the same numbers, shown the same way, without pictures. */
export function describeData(name: string, data: unknown): string {
  return `Saved as ${name}. ${JSON.stringify(data, (k, v) => (k === 'icon' ? undefined : typeof v === 'number' && (isPercent(k) || k === 'versusAverage') ? format({ value: v, key: k, known: true }) : typeof v === 'number' ? Math.round(v * 100) / 100 : v))}`
}
