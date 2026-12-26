// Runs inside the sandbox's worker, never in the app. A very small React: it runs the AI's code and sends
// back a description of what to draw. State is kept by place, so it survives the answer growing.
(() => {
  const post = self.postMessage.bind(self)
  const MOST_NODES = 3000, MOST_DEPTH = 60, MOST_PASSES = 20
  class El { constructor(type, props, kids) { this.type = type; this.props = props; this.kids = kids } }
  class Num { constructor(n, key) { this.n = n; this.key = key } }

  const $h = (type, props, ...kids) => new El(type, props, kids)
  const $v = (x, key) => (typeof x === 'number' && key ? new Num(x, key) : x)
  const number = (x) => typeof x === 'number' && Number.isFinite(x)
  const percent = (x) => (number(x) ? `${(x * 100).toFixed(2)}%` : '–')
  const points = (x) => (number(x) ? `${x < 0 ? '−' : '+'}${Math.abs(x * 100).toFixed(2)}` : '–')

  let states = new Map(), handlers = new Map(), current = null, dirty = false, nodes = 0, errors = []
  const slot = (make) => {
    if (!current) throw new Error('State can only be used in a script or a component.')
    const i = current.at++
    return (current.list[i] ??= make())
  }
  const useState = (first) => {
    const s = slot(() => {
      const s = { value: typeof first === 'function' ? first() : first }
      s.set = (next) => { const v = typeof next === 'function' ? next(s.value) : next; if (!Object.is(v, s.value)) { s.value = v; dirty = true } }
      return s
    })
    return [s.value, s.set]
  }
  const useMemo = (make, deps) => {
    const s = slot(() => ({}))
    if (!s.deps || !deps || deps.some((d, i) => !Object.is(d, s.deps[i]))) { s.value = make(); s.deps = deps }
    return s.value
  }
  const enter = (path, run) => {
    const before = current
    if (!states.has(path)) states.set(path, [])
    current = { list: states.get(path), at: 0 }
    try { return run() } finally { current = before }
  }
  const failed = (e) => { errors.push(String(e?.message ?? e).slice(0, 200)) }

  /** A property as plain data. Functions become names the app can call back with. */
  const plain = (v, path, depth = 0) => {
    if (typeof v === 'function') { handlers.set(path, v); return { $fn: path } }
    if (v === null || typeof v !== 'object') return typeof v === 'bigint' || typeof v === 'symbol' ? undefined : v
    if (v instanceof El || v instanceof Num || depth > 6) return undefined
    if (Array.isArray(v)) return v.slice(0, 200).map((x, i) => plain(x, `${path}.${i}`, depth + 1))
    return Object.fromEntries(Object.entries(v).slice(0, 60).map(([k, x]) => [k, plain(x, `${path}.${k}`, depth + 1)]))
  }
  const walk = (x, path, out, depth = 0) => {
    if (x === null || x === undefined || typeof x === 'boolean' || typeof x === 'function') return
    if (++nodes > MOST_NODES || depth > MOST_DEPTH) throw new Error('The layout was too big.')
    if (typeof x === 'string') out.push(x)
    else if (typeof x === 'number') out.push({ n: x })
    else if (x instanceof Num) out.push({ n: x.n, key: x.key })
    else if (Array.isArray(x)) x.forEach((c, i) => walk(c, `${path}.${c instanceof El && c.props.key !== undefined ? `k${c.props.key}` : i}`, out, depth + 1))
    else if (x instanceof El && typeof x.type === 'function') {
      try { walk(enter(`${path}:${x.type.name}`, () => x.type({ ...x.props, children: x.kids })), `${path}.0`, out, depth + 1) } catch (e) { failed(e) }
    } else if (x instanceof El && x.type === '') walk(x.kids, path, out, depth + 1)
    else if (x instanceof El) {
      const c = []
      walk(x.kids, path, c, depth + 1)
      out.push({ t: String(x.type), k: path, p: Object.fromEntries(Object.entries(x.props).map(([k, v]) => [k, plain(v, `${path}/${k}`)])), c })
    }
  }

  const checked = new Map()
  /** A piece that isn't valid is left out, so it can't take the others down with it. */
  const valid = ({ code, script }) => {
    if (!checked.has(code)) { try { new Function(script ? code : `(${code}\n)`); checked.set(code, true) } catch (e) { checked.set(code, false); failed(e) } }
    return checked.get(code)
  }
  let data = {}, answer = () => {}
  const load = (pieces) => {
    const names = Object.keys(data).filter((n) => /^[A-Za-z_]\w*$/.test(n))
    const tools = { $h, $v, useState, useMemo, percent, points, round: Math.round, floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max, abs: Math.abs }
    let use = pieces.map((p, i) => ({ ...p, i })).filter(valid)
    for (; ; use = use.slice(0, -1)) { // Two scripts can clash even when each is fine alone.
      const body = use.map((p) => (p.script ? `${p.code}\n;` : `$p(${p.i}, () => (${p.code}\n));`)).join('\n')
      try {
        const make = new Function(...Object.keys(tools), ...names, `return function ($p) {\n${body}\n}`)
        answer = make(...Object.values(tools), ...names.map((n) => data[n]))
        return
      } catch (e) { failed(e); if (!use.length) { answer = () => {}; return } }
    }
  }
  const draw = () => {
    let tree = []
    for (let pass = 0; pass < MOST_PASSES; pass++) {
      dirty = false; nodes = 0; handlers = new Map(); tree = []
      const made = []
      const $p = (i, piece) => { try { made.push([i, piece()]) } catch (e) { failed(e) } }
      try { enter('answer', () => answer($p)) } catch (e) { failed(e) }
      for (const [i, x] of made) { const part = [], before = nodes; try { walk(x, `${i}`, part); tree.push(...part) } catch (e) { nodes = before; failed(e) } }
      if (!dirty) break
    }
    return tree
  }
  self.onmessage = ({ data: m }) => {
    errors = []
    if (m.data) data = m.data
    if (m.pieces) load(m.pieces)
    if (m.call) { try { handlers.get(m.call)?.(...m.args) } catch (e) { failed(e) } }
    const tree = draw()
    let text
    try { text = JSON.stringify({ tree, errors: [...new Set(errors)].slice(0, 5) }) } catch { text = '{"error":"The layout could not be read."}' }
    post(text)
  }
})()
