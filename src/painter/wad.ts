import fs from 'node:fs'
import zlib from 'node:zlib'

const M = (1n << 64n) - 1n
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n, P4 = 9650029242287828579n, P5 = 2870177450012600261n
const turn = (x: bigint, r: bigint) => ((x << r) | (x >> (64n - r))) & M
const mix = (a: bigint, i: bigint) => (turn((a + i * P2) & M, 31n) * P1) & M
/** xxHash64 of a file's path, which is how the archives name their files. */
export function pathHash(path: string): bigint {
  const b = Buffer.from(path.toLowerCase()), n = b.length
  let i = 0, h = P5
  if (n >= 32) {
    const v = [(P1 + P2) & M, P2, 0n, -P1 & M] as [bigint, bigint, bigint, bigint]
    for (; i + 32 <= n; i += 32) for (let k = 0; k < 4; k++) v[k] = mix(v[k]!, b.readBigUInt64LE(i + k * 8))
    h = (turn(v[0], 1n) + turn(v[1], 7n) + turn(v[2], 12n) + turn(v[3], 18n)) & M
    for (const x of v) h = ((h ^ mix(0n, x)) * P1 + P4) & M
  }
  h = (h + BigInt(n)) & M
  for (; i + 8 <= n; i += 8) h = (turn(h ^ mix(0n, b.readBigUInt64LE(i)), 27n) * P1 + P4) & M
  if (i + 4 <= n) { h = (turn(h ^ ((BigInt(b.readUInt32LE(i)) * P1) & M), 23n) * P2 + P3) & M; i += 4 }
  for (; i < n; i++) h = (turn(h ^ ((BigInt(b[i]!) * P5) & M), 11n) * P1) & M
  h = ((h ^ (h >> 33n)) * P2) & M
  h = ((h ^ (h >> 29n)) * P3) & M
  return h ^ (h >> 32n)
}

const ZSTD = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
/** Large pictures are stored as several compressed pieces in a row, the first of which may not be compressed. */
function pieces(b: Buffer): Buffer {
  const starts: number[] = []
  for (let k = b.indexOf(ZSTD); k >= 0; k = b.indexOf(ZSTD, k + 4)) starts.push(k)
  const out = [b.subarray(0, starts[0] ?? b.length)]
  for (let from = starts[0] ?? b.length; from < b.length;) {
    // The marker can also turn up inside a piece, so try the nearest end first.
    let next = b.length, piece: Buffer | undefined
    for (const end of [...starts.filter((s) => s > from), b.length]) { try { piece = zlib.zstdDecompressSync(b.subarray(from, end)); next = end; break } catch { /* Not the end of this piece. */ } }
    if (!piece) throw new Error('Could not unpack a file')
    out.push(piece)
    from = next
  }
  return Buffer.concat(out)
}

/** One of League's WAD archives (version 3). Only ever opened for reading. */
export class Wad {
  private fd: number
  private files = new Map<bigint, { at: number; packed: number; size: number; kind: number }>()
  constructor(file: string) {
    this.fd = fs.openSync(file, 'r')
    const head = this.bytes(0, 272)
    if (head.toString('latin1', 0, 2) !== 'RW' || head[2] !== 3) throw new Error('Unknown archive version')
    const count = head.readUInt32LE(268), list = this.bytes(272, count * 32)
    for (let o = 0; o < list.length; o += 32) this.files.set(list.readBigUInt64LE(o), { at: list.readUInt32LE(o + 8), packed: list.readUInt32LE(o + 12), size: list.readUInt32LE(o + 16), kind: list[o + 20]! & 15 })
  }
  private bytes(at: number, size: number) { const b = Buffer.alloc(size); fs.readSync(this.fd, b, 0, size, at); return b }
  get(path: string | bigint): Buffer | null {
    const f = this.files.get(typeof path === 'bigint' ? path : pathHash(path))
    if (!f) return null
    const b = this.bytes(f.at, f.packed)
    const out = f.kind === 0 ? b : f.kind === 1 ? zlib.gunzipSync(b) : f.kind === 3 ? zlib.zstdDecompressSync(b) : f.kind === 4 ? pieces(b) : null
    if (out && out.length !== f.size) throw new Error('A file unpacked to the wrong size')
    return out
  }
  close() { fs.closeSync(this.fd) }
}
