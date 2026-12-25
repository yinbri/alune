import { readMaterials, readShapes } from './geo'
import { Wad } from './wad'

/** The part of the game world the minimap covers, in game units. */
const WIDE = 14820, TALL = 14881
const PLACE = 0, UV = 7
const VERTEX = `#version 300 es
in vec3 place; in vec2 uv; uniform mat4 matrix; uniform vec4 view; out vec2 at; out vec2 ground;
void main() {
  vec4 p = matrix * vec4(place, 1.);
  at = uv; ground = vec2(p.x / ${WIDE}., 1. - p.z / ${TALL}.);
  gl_Position = vec4((p.xz - view.xy) / view.zw * 2. - 1., -p.y / 6000., 1.);
}`
// Bushes are grey in the files. The game colors them by where they stand.
const PIXEL = `#version 300 es
precision highp float; in vec2 at; in vec2 ground; uniform sampler2D art; uniform sampler2D grass; uniform vec3 tint; uniform float cutoff; uniform bool blend, isGrass; out vec4 color;
void main() {
  vec4 c = texture(art, at);
  if (c.a < cutoff) discard;
  if (isGrass) c.rgb *= texture(grass, ground).rgb * 1.5;
  color = vec4(c.rgb * tint * 1.15, blend ? c.a : 1.);
}`

/** Draws Summoner's Rift from straight above, using the player's own copy of the game. */
export async function draw(file: string, size: number): Promise<Blob> {
  const wad = new Wad(file)
  try {
    const need = (path: string) => { const b = wad.get(path); if (!b) throw new Error(`Missing ${path}`); return b }
    const shapes = readShapes(need('data/maps/mapgeometry/map11/base_srx.mapgeo')), material = readMaterials(need('data/maps/mapgeometry/map11/base_srx.materials.bin'))
    // Drawn in slices at twice the size, then shrunk, which smooths every edge.
    const slices = 4, slice = size / slices
    const canvas = new OffscreenCanvas(slice * 2, slice * 2), gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true })
    const s3tc = gl?.getExtension('WEBGL_compressed_texture_s3tc'), sharp = gl?.getExtension('EXT_texture_filter_anisotropic')
    if (!gl || !s3tc) throw new Error('No graphics support')
    const program = gl.createProgram()
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, PIXEL]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s) }
    gl.bindAttribLocation(program, 0, 'place')
    gl.bindAttribLocation(program, 1, 'uv')
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Bad shader')
    gl.useProgram(program)
    const set = (name: string) => gl.getUniformLocation(program, name)

    const textures = new Map<string, WebGLTexture | null>()
    const texture = (path: string | bigint, clamp: boolean) => {
      const key = `${path}${clamp}`
      if (!textures.has(key)) textures.set(key, load(wad.get(path), clamp))
      return textures.get(key)!
    }
    const load = (b: Buffer | null, clamp: boolean) => {
      // 10 and 12 are the two formats the map uses, with 8 and 16 bytes for each 4 by 4 block.
      const kind = b && b.toString('latin1', 0, 3) === 'TEX' && ({ 10: [s3tc.COMPRESSED_RGBA_S3TC_DXT1_EXT, 8], 12: [s3tc.COMPRESSED_RGBA_S3TC_DXT5_EXT, 16] } as Record<number, [number, number]>)[b[9]!]
      if (!b || !kind) return null
      const w = b.readUInt16LE(4), h = b.readUInt16LE(6), levels = b[11]! & 1 ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      // The largest size comes last in the file.
      let end = b.length
      for (let l = 0; l < levels; l++) {
        const lw = Math.max(1, w >> l), lh = Math.max(1, h >> l), bytes = Math.ceil(lw / 4) * Math.ceil(lh / 4) * kind[1]
        gl.compressedTexImage2D(gl.TEXTURE_2D, l, kind[0], lw, lh, 0, b.subarray(end - bytes, end))
        end -= bytes
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, levels - 1)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8)
      if (clamp) for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
      return t
    }
    const upload = (target: number, all: Buffer[]) => { const done: WebGLBuffer[] = []; return (i: number) => { if (done[i]) gl.bindBuffer(target, done[i]); else { gl.bindBuffer(target, done[i] = gl.createBuffer()); gl.bufferData(target, all[i]!, gl.STATIC_DRAW) } } }
    const useVertices = upload(gl.ARRAY_BUFFER, shapes.vertices), useIndices = upload(gl.ELEMENT_ARRAY_BUFFER, shapes.indices)

    const parts = shapes.meshes
      // Layer 1 is the map before any dragon changes it. Pieces that something else controls are extra versions, unless they are only for that layer.
      .filter((m) => m.layers & 1 && (!m.controller || m.layers === 1))
      .flatMap((m) => m.parts.flatMap((p) => {
        const look = material(p.material), place = m.columns.find((c) => c.name === PLACE), uv = m.columns.find((c) => c.name === UV)
        // Ground pieces meet edge to edge, so their pictures must not wrap around.
        const art = look?.texture != null && texture(look.texture, /\/(Worlds_)?Ground_[^/]*$/.test(p.material))
        return look && art && place && uv ? [{ ...p, m, look, art, place, uv }] : []
      }))
      .sort((a, b) => Number(a.look.seeThrough) - Number(b.look.seeThrough) || a.m.box[4]! - b.m.box[4]!)
    if (parts.length < 50) throw new Error('Too little of the map could be read')

    const out = new OffscreenCanvas(size, size), paper = out.getContext('2d')!
    paper.imageSmoothingQuality = 'high'
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, texture('assets/maps/info/map11/grasstint_srx.tex', true))
    gl.activeTexture(gl.TEXTURE0)
    gl.uniform1i(set('grass'), 1)
    gl.viewport(0, 0, slice * 2, slice * 2)
    gl.clearColor(0.03, 0.06, 0.07, 1)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.enableVertexAttribArray(0)
    gl.enableVertexAttribArray(1)
    const w = WIDE / slices, h = TALL / slices
    for (let row = 0; row < slices; row++) for (let col = 0; col < slices; col++) {
      const x = col * w, z = TALL - (row + 1) * h
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniform4f(set('view'), x, z, w, h)
      for (const { m, look, art, place, uv, start, count } of parts) {
        const [left, , low, right, , high] = m.box as [number, number, number, number, number, number]
        if (right < x || left > x + w || high < z || low > z + h) continue
        useVertices(place.buffer)
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, place.stride, place.offset)
        useVertices(uv.buffer)
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, uv.stride, uv.offset)
        useIndices(m.indices)
        gl.bindTexture(gl.TEXTURE_2D, art)
        gl.uniformMatrix4fv(set('matrix'), false, m.matrix)
        gl.uniform3fv(set('tint'), look.tint)
        gl.uniform1f(set('cutoff'), look.seeThrough ? 0.02 : look.cutoff)
        gl.uniform1i(set('blend'), Number(look.seeThrough))
        gl.uniform1i(set('isGrass'), Number(look.grass))
        if (look.seeThrough) gl.enable(gl.BLEND)
        else gl.disable(gl.BLEND)
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, start * 2)
      }
      paper.drawImage(canvas, col * slice, row * slice, slice, slice)
    }
    if (gl.getError()) throw new Error('Drawing failed')
    return await out.convertToBlob({ type: 'image/webp', quality: 0.86 })
  } finally { wad.close() }
}
