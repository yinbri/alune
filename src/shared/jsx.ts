/**
 * Turns an answer written in Markdown, JSX and <script> blocks into small pieces of JavaScript, even while
 * it's still being written: open tags are closed and anything half-finished is left out.
 * Nothing is run here. The pieces only ever run inside the sandbox.
 */
export interface Piece { code: string; script?: true }
export interface Program { lead: string; pieces: Piece[] }

/** Unlike the older format, components here start with a capital letter. */
const JSX = /<script\b|<[A-Z]/
/** These hold nothing, so a forgotten slash doesn't swallow the rest of the answer. */
const EMPTY = new Set(['Stat', 'Bars', 'Line', 'Table', 'Slider', 'Choice', 'ChampionPicker', 'Champ', 'Item', 'Ability', 'Rune', 'Spell', 'Splash', 'Kit', 'Pin', 'Path', 'Zone', 'Divider', 'Columns', 'Area', 'Checklist', 'br', 'hr'])
const MAX_DEPTH = 40
const q = (s: string) => JSON.stringify(s)
/** The field a value was read from, such as winRate, which says how to show it. */
const FIELD = String.raw`[\w$]+(?:\??\.[\w$]+|\[[^\]]*\])*\??\.([A-Za-z_]\w*)`
const ONE = new RegExp(String.raw`^\s*\(?\s*(?:1\s*-\s*)?${FIELD}\s*\)?\s*$`)
const GAP = new RegExp(String.raw`^\s*\(?\s*${FIELD}\s*-\s*${FIELD}\s*\)?\s*$`)
/** Also for a rate seen from the other side (1 - rate), and the gap between two rates, which is in points. */
const lastField = (code: string) => {
  const gap = GAP.exec(code)
  return gap ? (/rate$/i.test(gap[1]!) && /rate$/i.test(gap[2]!) ? 'versusAverage' : undefined) : ONE.exec(code)?.[1]
}
const typedByHand = (code: string) => /^\s*(?:[\d.]+|"[^"]*"|'[^']*'|`[^`$]*`)\s*$/.test(code)

/** Null when the answer has no JSX in it. `lead` is the plain text before the first line that needs any. */
export function compile(text: string, live = false): Program | null {
  if (!JSX.test(text)) return null
  const source = text.replace(/^```\w*[ \t]*$/gm, '')
  const start = source.slice(0, /<script\b|<[A-Z]|\{/.exec(source)?.index ?? 0).lastIndexOf('\n') + 1
  return { lead: source.slice(0, start), pieces: new Reader(source.slice(start), live).answer() }
}

class Reader {
  private i = 0
  private depth = 0
  private open: string[] = []
  /** Scripts found inside an element still run before it. */
  private scripts: Piece[] = []
  constructor(private s: string, private live: boolean) {}

  answer(): Piece[] {
    const out: Piece[] = []
    while (this.i < this.s.length) {
      const child = this.child()
      out.push(...this.scripts.splice(0))
      if (child) out.push({ code: child })
    }
    return out
  }

  private stop(): undefined { this.i = this.s.length; return undefined }
  private at(re: RegExp) { re.lastIndex = this.i; return re.exec(this.s) }

  /** One bit of text, one {value} or one element, as JavaScript. */
  private child(): string | undefined {
    const { s } = this
    if (s[this.i] === '{') {
      this.i++
      const code = this.script('}')
      if (code === null) return this.stop()
      const bare = code.replace(/\/\*[\s\S]*?\*\//g, '').trim()
      return bare ? `$v(${code}\n, ${q(lastField(code) ?? '')})` : undefined
    }
    if (this.live && this.at(/<\/?[\w.]*$/y)) return this.stop() // Still being written.
    const closing = this.at(/<\/([\w.]*)\s*>/y)
    if (closing) { this.i += closing[0].length; return undefined } // A closing tag that nothing opened.
    const script = this.at(/<script\b[^>]*>/y)
    if (script) {
      const from = this.i + script[0].length, to = s.indexOf('</script>', from)
      if (to < 0) return this.stop()
      this.i = to + 9
      const code = new Reader(s.slice(from, to), false).script()
      if (code?.trim()) this.scripts.push({ code, script: true })
      return undefined
    }
    if (this.at(/<(?=[A-Za-z>])/y)) return this.element()
    // Plain text, up to the next thing that isn't. A lone < is just text.
    const from = this.i
    while (this.i < s.length && s[this.i] !== '{' && !(this.i > from && this.at(/<[A-Za-z/>]/y)) && !(this.i === from && this.at(/<\//y))) this.i++
    if (this.i === from) this.i++
    let said = s.slice(from, this.i)
    if (this.live && this.i === s.length) said = said.replace(/<$/, '')
    return said ? q(said) : undefined
  }

  private element(): string | undefined {
    const { s } = this
    const name = this.at(/<([A-Za-z][\w.]*)?/y)!
    const tag = name[1] ?? ''
    this.i += name[0].length
    const props: string[] = []
    for (;;) {
      this.i += this.at(/\s*/y)![0].length
      if (this.i >= s.length) return this.stop()
      if (s.startsWith('/>', this.i)) { this.i += 2; return this.make(tag, props, []) }
      if (s[this.i] === '>') { this.i++; break }
      if (s[this.i] === '{') {
        this.i++
        const code = this.script('}')
        if (code === null) return this.stop()
        props.push(code)
        continue
      }
      const attr = this.at(/([A-Za-z_][\w:-]*)(\s*=\s*)?/y)
      if (!attr) { this.i++; continue }
      this.i += attr[0].length
      if (this.i >= s.length) return this.stop()
      const key = attr[1]!
      if (!attr[2]) { props.push(`${q(key)}: true`); continue }
      const quote = s[this.i]
      if (quote === '"' || quote === "'") {
        const end = s.indexOf(quote, this.i + 1)
        if (end < 0) return this.stop()
        props.push(`${q(key)}: ${q(s.slice(this.i + 1, end))}`)
        if (key === 'value') props.push('"value$typed": true')
        this.i = end + 1
      } else if (quote === '{') {
        this.i++
        const code = this.script('}')
        if (code === null) return this.stop()
        props.push(`${q(key)}: (${code}\n)`)
        if (key === 'value' && lastField(code)) props.push(`"value$key": ${q(lastField(code)!)}`)
        if (key === 'value' && typedByHand(code)) props.push('"value$typed": true')
      }
    }
    if (EMPTY.has(tag)) return this.make(tag, props, [])
    const kids: string[] = []
    if (++this.depth > MAX_DEPTH) return this.stop()
    this.open.push(tag)
    while (this.i < s.length) {
      const end = this.at(/<\/([\w.]*)\s*>/y)
      if (end && end[1] === tag) { this.i += end[0].length; break }
      if (end && this.open.includes(end[1]!)) break // The parent was closed first, so this one is over too.
      const kid = this.child()
      if (kid) kids.push(kid)
    }
    this.open.pop()
    this.depth--
    return this.make(tag, props, kids)
  }

  private make(tag: string, props: string[], kids: string[]) {
    const type = !tag ? q('') : /^[A-Z]/.test(tag) ? `(typeof ${tag} === 'undefined' ? ${q(tag)} : ${tag})` : q(tag)
    return `$h(${[type, `{ ${props.join(', ')} }`, ...kids].join(', ')})`
  }

  /** JavaScript up to `end`, or to the very end, with any JSX inside it turned into calls. Null when it isn't finished. */
  script(end?: '}'): string | null {
    const { s } = this
    let out = '', nested = 0
    /** Whether a value could start here, which tells JSX from "less than" and a pattern from a division. */
    const fresh = () => { const t = out.trimEnd(); return !t || /[([{,;=?:&|!>+\-*%~^]$/.test(t) || /(?:^|[^\w$.])(?:return|case|default|typeof|else|do|in|of)$/.test(t) }
    while (this.i < s.length) {
      const c = s[this.i]!
      const skip = this.at(/\/\/[^\n]*|\/\*[\s\S]*?\*\//y)
      if (skip) { this.i += skip[0].length; out += ' '; continue }
      if (c === '"' || c === "'") {
        const str = this.at(c === '"' ? /"(?:[^"\\\n]|\\[\s\S])*"/y : /'(?:[^'\\\n]|\\[\s\S])*'/y)
        if (!str) return null
        out += str[0]; this.i += str[0].length; continue
      }
      if (c === '`') { const t = this.template(); if (t === null) return null; out += t; continue }
      if (c === '/' && fresh()) {
        const re = this.at(/\/(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y)
        if (re) { out += re[0]; this.i += re[0].length; continue }
      }
      if (c === '<' && fresh() && this.at(/<[A-Za-z>]/y)) {
        const el = this.element()
        if (el === undefined) return null
        out += el; continue
      }
      if (c === '}' && end && nested === 0) { this.i++; return out }
      if ('([{'.includes(c)) nested++
      if (')]}'.includes(c)) nested--
      out += c
      this.i++
    }
    return end ? null : out
  }

  private template(): string | null {
    let out = '`'
    this.i++
    while (this.i < this.s.length) {
      const c = this.s[this.i]!
      if (c === '\\') { out += this.s.slice(this.i, this.i + 2); this.i += 2; continue }
      if (c === '`') { this.i++; return `${out}\`` }
      if (c === '$' && this.s[this.i + 1] === '{') {
        this.i += 2
        const code = this.script('}')
        if (code === null) return null
        out += `\${${code}}`
        continue
      }
      out += c
      this.i++
    }
    return null
  }
}
