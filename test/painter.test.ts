import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { DIR } from '../src/main/league/client'
import { nameHash, readMaterials, readShapes } from '../src/painter/geo'
import { pathHash, Wad } from '../src/painter/wad'

const FILE = path.join(DIR, 'Game/DATA/FINAL/Maps/Shipping/Map11.wad.client')

test('names are hashed the way the game does it', () => {
  expect(pathHash('')).toBe(0xef46db3751d8e999n)
  expect(pathHash('ABC')).toBe(0x44bc2cf5ad770999n)
  expect(nameHash('')).toBe(0x811c9dc5)
  expect(nameHash('A')).toBe(0xe40c292c)
})
test('files in the wrong format are refused', () => {
  expect(() => readShapes(Buffer.from('OEGM\x63\0\0\0'))).toThrow('Unknown map version')
  expect(() => readMaterials(Buffer.from('nope0000'))).toThrow('Unknown material file')
})
test.skipIf(!fs.existsSync(FILE))('the map can be read from the installed game', () => {
  const wad = new Wad(FILE), shapes = readShapes(wad.get('data/maps/mapgeometry/map11/base_srx.mapgeo')!), material = readMaterials(wad.get('data/maps/mapgeometry/map11/base_srx.materials.bin')!)
  expect(shapes.meshes.length).toBeGreaterThan(300)
  const ground = shapes.meshes.filter((m) => m.layers & 1).map((m) => material(m.parts[0]!.material))
  expect(ground.filter((m) => m?.texture && wad.get(m.texture)).length / ground.length).toBeGreaterThan(0.8)
  expect(wad.get('no/such/file.tex')).toBeNull()
  wad.close()
})
