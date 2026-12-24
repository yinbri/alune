/**
 * OP.GG answers most tools in a compact text format: a list of class
 * definitions, a blank line, then one constructor expression, e.g.
 *
 *   class Data: play,win_rate
 *
 *   Data(100,0.51)
 *
 * This turns it back into plain objects.
 */
export function parseOpgg(text: string): unknown {
  if (text.trimStart().startsWith('{')) return JSON.parse(text)
  const classes = new Map<string, string[]>()
  const lines = text.split('\n')
  let i = 0
  for (; i < lines.length; i++) {
    const m = /^class (\w+): ?(.*)$/.exec(lines[i]!)
    if (m) classes.set(m[1]!, m[2]!.split(',').filter(Boolean))
    else if (lines[i]!.trim()) break
  }
  const src = lines.slice(i).join('\n').trim()
  let p = 0
  const fail = (why: string): never => { throw new Error(`Unexpected OP.GG format at ${p}: ${why}`) }
  const list = (close: string): unknown[] => {
    const out: unknown[] = []
    p++
    while (src[p] !== close) {
      if (p >= src.length) fail('unclosed list')
      out.push(value())
      if (src[p] === ',') p++
      else if (src[p] !== close) fail('expected a comma')
    }
    p++
    return out
  }
  const value = (): unknown => {
    while (src[p] === ' ') p++
    if (src[p] === '"') {
      const m = /"(?:[^"\\]|\\.)*"/y
      m.lastIndex = p
      const s = m.exec(src)?.[0] ?? fail('unclosed string')
      p += s.length
      return JSON.parse(s)
    }
    if (src[p] === '[') return list(']')
    const m = /[-+.\w]+/y
    m.lastIndex = p
    const word = m.exec(src)?.[0] ?? fail('expected a value')
    p += word.length
    if (src[p] === '(') {
      const fields = classes.get(word) ?? fail(`unknown class ${word}`)
      const args = list(')')
      if (args.length > fields.length) fail(`too many values for ${word}`)
      return Object.fromEntries(fields.map((f, n) => [f, args[n] ?? null]))
    }
    if (/^(null|None)$/.test(word)) return null
    if (/^true$/i.test(word)) return true
    if (/^false$/i.test(word)) return false
    const n = Number(word)
    return Number.isNaN(n) ? fail(`unknown word ${word}`) : n
  }
  const result = value()
  if (p !== src.length) fail('extra text at the end')
  return result
}
