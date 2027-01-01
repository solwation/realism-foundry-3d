import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mug } from '../src/mug.js'
import { saucer } from '../src/saucer.js'
import { pixelRows } from '../ci/pixels.js'
import { spoon } from '../src/spoon.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)
function vertices(root) {
  root.updateMatrixWorld(true)
  const mesh = root.getObjectByName('Spoon body'), p = mesh.geometry.attributes.position
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld))
}

for (const length of [.09, .125, .22]) test(`spoon of ${length} m is closed, hollow and lies on its bowl and its tip`, () => {
  const { root } = spoon({ length }), points = vertices(root), { min, max } = new Box3().setFromPoints(points)
  near(max.z - min.z, length)
  near(min.y, 0)
  // On the bowl near one end and the tip of the handle at the other, and clear of the table between them.
  const low = (from, to) => Math.min(...points.filter(p => p.z > from * length && p.z < to * length).map(p => p.y))
  assert.ok(low(-.4, -.25) < .0004 * length / .125)
  assert.ok(low(.4, .5) < .0006 * length / .125)
  assert.ok(low(-.05, .2) > .03 * length)
  // The bowl holds something: its middle is well under its rim, on the upper face too.
  const upper = points.filter(p => Math.abs(p.x) < .004 * length && Math.abs(p.z + .33 * length) < .02 * length).map(p => p.y)
  assert.ok(max.y > .06 * length && Math.max(...upper) < .02 * length)
  // Every edge has two faces.
  const { index } = root.getObjectByName('Spoon body').geometry, edges = new Map(), key = i => points[i].toArray().map(n => Math.round(n * 1e7)).join()
  for (let i = 0; i < index.count; i += 3) {
    const keys = [0, 1, 2].map(k => key(index.getX(i + k)))
    if (new Set(keys).size < 3) continue
    for (let k = 0; k < 3; k++) { const edge = [keys[k], keys[(k + 1) % 3]].sort().join('|'); edges.set(edge, (edges.get(edge) ?? 0) + 1) }
  }
  assert.ok([...edges.values()].every(n => n === 2))
})

// The places that RECIPES.md gives: beside the cup, along Z, resting on the plate.
for (const [name, cup, plate, length, [x, y, pitch, roll]] of [
  ['cappuccino', { height: .06, radius: .048, bowl: 1, wall: .0035, handle: .015, tube: .005, attachment: .036 }, { well: .027 }, .115, [.052, .0192, -.006, -.073]],
  ['espresso', { height: .06, radius: .032, bowl: .8, wall: .003, handle: .014, tube: .004, attachment: .036 }, { radius: .058, height: .017, well: .021 }, .095, [.038, .0164, -.001, -.099]],
  ['latte', { height: .07, radius: .056, bowl: 1, handle: .0185, tube: .006, attachment: .041 }, { radius: .085, height: .022, well: .0315 }, .125, [.0595, .021, -.0125, -.053]]
]) test('spoon rests on the ' + name + ' saucer and clears the cup', () => {
  const rows = (root, part) => {
    const { position } = root.getObjectByName(part).geometry.attributes, line = []
    for (let i = 0; i < position.count; i += 97) line.push([Math.hypot(position.getX(i), position.getZ(i)), position.getY(i)])
    return line
  }
  const { root, stand } = saucer(plate), line = rows(root, 'Plate'), wide = Math.max(...line.map(p => p[0])), top = line.slice(line.findIndex(p => p[0] === wide)), body = rows(mug(cup).root, 'Body')
  const heightAt = r => {
    const i = top.findIndex((p, i) => i && p[0] <= r && top[i - 1][0] >= r), [a, b] = [top[i - 1], top[i]]
    return a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0])
  }
  const { root: laid } = spoon({ length })
  laid.rotation.order = 'YXZ'
  laid.position.set(x, y, 0)
  laid.rotation.set(pitch, 0, roll)
  const gaps = { front: 1, back: 1 }
  for (const p of vertices(laid)) {
    const r = Math.hypot(p.x, p.z)
    if (r < wide) { const end = p.z < 0 ? 'front' : 'back'; gaps[end] = Math.min(gaps[end], p.y - heightAt(r)) }
    for (const [wall, h] of body) if (Math.abs(h + stand - p.y) < .002) assert.ok(r > wall + .005, 'it touches the cup')
  }
  // It touches at both ends within a third of a millimetre and never cuts in.
  for (const [end, gap] of Object.entries(gaps)) assert.ok(gap > -.0002 && gap < .0004, end + ' ' + gap)
})

test('spoon refuses bad options, and the saved one reloads', async () => {
  for (const bad of [{ length: .08 }, { length: '0.1' }, { segments: 20.5 }, { finish: 'foil' }]) assert.throws(() => spoon(bad), RangeError)
  const bytes = readFileSync(new URL('../examples/spoon.glb', import.meta.url)), { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  near(new Box3().setFromObject(scene, true).getSize(new Vector3()).z, .125)
})

test('the teaspoon takes polished steel, with no textures on the phone mesh', () => {
  const part = options => spoon(options).root.getObjectByName('Spoon body')
  const fine = part({}), light = part({ segments: 20 })
  assert.ok(fine.material.map && fine.material.roughnessMap)
  assert.equal(fine.material.metalnessMap, fine.material.roughnessMap)
  assert.equal(light.material.map, null)
  assert.ok(light.material.roughness < .2)
  assert.equal(light.material.color.getHex(), fine.material.color.getHex())
  assert.equal(part({ finish: 'brass' }).material.map, null)
})

test('the 125 mm teaspoon has a deep bowl and a raised central rib', () => {
  const points = vertices(spoon().root)
  const slice = z => points.filter(p => Math.abs(p.z - z) < .001)
  const top = points => Math.max(...points.map(p => p.y))
  const bowl = slice(-.041), stem = slice(.022)
  const centre = points => top(points.filter(p => Math.abs(p.x) < .0002))
  assert.ok(top(bowl) - centre(bowl) > .0065)
  assert.ok(centre(stem) - top(stem.filter(p => Math.abs(p.x) > .0018)) > .00045)
})
