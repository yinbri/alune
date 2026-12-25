/** Readers for League's map shapes (.mapgeo) and materials (.bin). Layouts follow the LeagueToolkit project. */
export function nameHash(s: string): number {
  let h = 0x811c9dc5
  for (const c of Buffer.from(s.toLowerCase())) h = Math.imul(h ^ c, 0x01000193) >>> 0
  return h
}

class Reader {
  at = 0
  constructor(readonly b: Buffer) {}
  u8() { return this.b[this.at++]! }
  u16() { this.at += 2; return this.b.readUInt16LE(this.at - 2) }
  u32() { this.at += 4; return this.b.readUInt32LE(this.at - 4) }
  u64() { this.at += 8; return this.b.readBigUInt64LE(this.at - 8) }
  floats(n: number) { return this.list(n, () => { this.at += 4; return this.b.readFloatLE(this.at - 4) }) }
  text(n = this.u32()) { return this.take(n).toString('utf8') }
  take(n: number) { this.at += n; if (this.at > this.b.length) throw new Error('Read past the end'); return this.b.subarray(this.at - n, this.at) }
  list<T>(n: number, read: () => T): T[] { const out: T[] = []; while (n-- > 0) out.push(read()); return out }
}

export interface Column { name: number; offset: number; stride: number; buffer: number }
export interface Mesh { columns: Column[]; indices: number; layers: number; controller: number; parts: { material: string; start: number; count: number }[]; box: number[]; matrix: number[] }
export interface Shapes { vertices: Buffer[]; indices: Buffer[]; meshes: Mesh[] }

/** Bytes per value, by format number. */
const SIZES = [4, 8, 12, 16, 4, 4, 4, 4, 8, 8, 2, 3, 4]
export function readShapes(b: Buffer): Shapes {
  const r = new Reader(b)
  if (r.text(4) !== 'OEGM' || r.u32() !== 18) throw new Error('Unknown map version')
  r.list(r.u32(), () => [r.u32(), r.text()])
  const layouts = r.list(r.u32(), () => {
    r.u32()
    const count = r.u32()
    let stride = 0
    const columns = r.list(count, () => { const name = r.u32(), offset = stride; stride += SIZES[r.u32()]!; return { name, offset } })
    r.take(8 * (15 - count))
    return { columns, stride }
  })
  const buffers = () => r.list(r.u32(), () => { r.u8(); return r.take(r.u32()) })
  const vertices = buffers(), indices = buffers()
  const meshes = r.list(r.u32(), (): Mesh => {
    r.u32()
    const streams = r.u32(), layout = r.u32()
    const columns = r.list(streams, () => r.u32()).flatMap((buffer, i) => { const l = layouts[layout + i]!; return l.columns.map((c) => ({ ...c, stride: l.stride, buffer })) })
    r.u32()
    const index = r.u32(), layers = r.u8()
    r.u32()
    const controller = r.u32()
    const parts = r.list(r.u32(), () => { r.u32(); const material = r.text(), start = r.u32(), count = r.u32(); r.take(8); return { material, start, count } })
    r.u8()
    const box = r.floats(6), matrix = r.floats(16)
    r.take(4)
    for (let i = 0; i < 2; i++) { r.text(); r.take(16) } // Baked and fixed light, unused on this map.
    r.list(r.u32(), () => [r.u32(), r.text()])
    r.take(16)
    return { columns, indices: index, layers, controller, parts, box, matrix }
  })
  return { vertices, indices, meshes }
}

type Fields = { [hash: number]: unknown }
export interface Material { texture: bigint | null; tint: number[]; cutoff: number; seeThrough: boolean; grass: boolean }
const F = Object.fromEntries(['name', 'samplerValues', 'textureName', 'texturePath', 'paramValues', 'value', 'techniques', 'passes', 'blendEnable', 'switches', 'on'].map((n) => [n, nameHash(n)])) as Record<string, number>

export function readMaterials(b: Buffer): (name: string) => Material | null {
  const r = new Reader(b)
  if (r.text(4) !== 'PROP') throw new Error('Unknown material file')
  if (r.u32() >= 2) r.list(r.u32(), () => r.text(r.u16()))
  const kinds = r.list(r.u32(), () => r.u32()), found = new Map<number, Fields>()
  const fields = (): Fields => { const out: Fields = {}; for (let n = r.u16(); n-- > 0;) { const h = r.u32(); out[h] = value(r.u8()) } return out }
  const value = (kind: number): unknown => {
    switch (kind) {
      case 0: return null
      case 1: case 0x87: return !!r.u8()
      case 2: case 3: return r.u8()
      case 4: case 5: return r.u16()
      case 6: case 7: case 0x84: return r.u32()
      case 8: case 9: case 17: case 18: return r.u64()
      case 10: return r.floats(1)[0]
      case 11: case 12: case 13: return r.floats(kind - 9)
      case 14: return r.floats(16)
      case 15: return [...r.take(4)]
      case 16: return r.text(r.u16())
      case 0x80: case 0x81: { const of = r.u8(); r.u32(); return r.list(r.u32(), () => value(of)) }
      case 0x82: case 0x83: return r.u32() ? (r.u32(), fields()) : null
      case 0x85: { const of = r.u8(); return r.u8() ? value(of) : null }
      case 0x86: { const k = r.u8(), v = r.u8(); r.u32(); return r.list(r.u32(), () => [value(k), value(v)]) }
    }
    throw new Error(`Unknown value ${kind}`)
  }
  for (let i = 0; i < kinds.length; i++) {
    const end = r.u32() + r.at, h = r.u32()
    // Effects and sounds share this file. Any that can't be read aren't needed.
    if (kinds[i] === nameHash('StaticMaterialDef')) try { found.set(h, fields()) } catch { /* Skipped. */ }
    r.at = end
  }
  const list = (x: unknown) => (Array.isArray(x) ? (x as Fields[]) : [])
  return (name) => {
    const m = found.get(nameHash(name))
    if (!m) return null
    const texture = list(m[F.samplerValues!]).find((s) => /^Diffuse_?Texture$/.test(String(s[F.textureName!])))?.[F.texturePath!]
    const setting = (re: RegExp) => list(m[F.paramValues!]).find((p) => re.test(String(p[F.name!])))?.[F.value!] as number[] | undefined
    const tint = setting(/^(BaseTex_)?TintColor$/)?.slice(0, 3) ?? [1, 1, 1]
    const pass = list(list(m[F.techniques!])[0]?.[F.passes!])[0]
    return {
      texture: typeof texture === 'bigint' ? texture : null,
      // Most tints are stored so that half means unchanged.
      tint: Math.max(...tint) <= 0.75 ? tint.map((c) => c * 2) : tint,
      cutoff: setting(/^AlphaTestValue$/)?.[0] ?? 0,
      seeThrough: !!pass?.[F.blendEnable!],
      grass: list(m[F.switches!]).some((s) => s[F.name!] === 'USE_GRASS_TINT_MAP' && s[F.on!] !== false),
    }
  }
}
