import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bottle, bottleHeight } from '../src/bottle.js'
import catalog from '../catalog.json' with { type: 'json' }

const bounds = part => new Box3().setFromObject(part, true)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const place = part => part.getWorldPosition(new Vector3())
const options = catalog.recipes.bottle.parameters

function blankLabel(root) {
  const part = root.getObjectByName('Label')
  assert.equal(part.material.map, null)
  const { position, uv } = part.geometry.attributes
  const bottom = bounds(part).min.y, top = bounds(part).max.y
  let front = 0, left = 0, right = 0
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i)
    assert.ok(u >= 0 && u <= 1)
    near(position.getY(i) * root.scale.y, bottom + v * (top - bottom))
    if (u === .5) {
      near(position.getX(i), 0)
      assert.ok(position.getZ(i) > 0)
      front++
    }
    if (!u) left++
    if (u === 1) right++
    if (u > 0 && u < 1 && u !== .5) assert.equal(position.getX(i) > 0, u > .5)
  }
  assert.ok(front >= 2 && left === front && right === front)
}

for (const shape of options.shape.enum) test(shape + ' fits its base and has outward-facing blank paper at both detail levels', () => {
  const counts = []
  for (const detail of ['high', 'low']) {
    const { root } = bottle({ shape, detail })
    const { min, max } = bounds(root)
    near(min.y, 0)
    near(max.y, bottleHeight(shape))
    near(min.x, -max.x)
    blankLabel(root)
    let triangles = 0
    root.traverse(part => {
      if (!part.isMesh) return
      const { position, normal } = part.geometry.attributes
      triangles += (part.geometry.index?.count ?? position.count) / 3
      assert.ok(position.array.every(Number.isFinite))
      assert.ok(part.material.isMeshStandardMaterial)
      const n = new Vector3()
      for (let i = 0; i < normal.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1)
    })
    counts.push(triangles)
    const custom = bottle({ shape, detail, height: .165 }).root
    near(bounds(custom).max.y, .165)
    blankLabel(custom)
  }
  assert.ok(counts[1] < counts[0] / 2)
  assert.equal(bottle({ shape, level: 0 }).root.getObjectByName('Liquid'), undefined)
  let last = 0
  for (const level of [.001, .5, 1]) {
    const { root } = bottle({ shape, level })
    const liquid = bounds(root.getObjectByName('Liquid')), outer = bounds(root)
    assert.ok(liquid.min.y > 0 && liquid.max.y > last && liquid.max.y < outer.max.y)
    assert.ok(liquid.min.x > outer.min.x && liquid.max.x < outer.max.x)
    last = liquid.max.y
  }
})

test('the crown pivots on its centre and the stopper lifts as one piece', () => {
  const beer = bottle({ height: null }).root
  near(bounds(beer).max.y, .236)
  near(place(beer.getObjectByName('Cap')).y, .232)
  near(bounds(beer.getObjectByName('Glass')).max.y, .233)
  const stopper = bottle({ shape: 'malt' }).root.getObjectByName('Stopper')
  near(place(stopper).y, .264)
  stopper.position.y += .035
  stopper.updateMatrixWorld()
  assert.ok(bounds(stopper.getObjectByName('Cork')).min.y > .264)
  assert.ok(bounds(stopper.getObjectByName('Cap')).min.y > .299)
  for (const shape of ['champagne', 'bordeaux']) {
    const { root } = bottle({ shape })
    const cork = root.getObjectByName('Cork'), foil = root.getObjectByName('Foil')
    near(place(cork).y, bounds(root.getObjectByName('Glass')).max.y)
    near(place(foil).y, place(cork).y)
    near(bounds(foil).min.y, bounds(root.getObjectByName('Sleeve')).max.y)
  }
})

test('the tab lifts around its rivet as the score swings down', () => {
  const { root } = bottle({ shape: 'can' })
  near(bounds(root).max.y, .116)
  const tab = root.getObjectByName('Tab'), score = root.getObjectByName('Score')
  near(place(tab).z, .003)
  near(place(tab).z, place(root.getObjectByName('Rivet')).z)
  tab.rotation.x = 1.15
  score.rotation.x = -1.3
  root.updateMatrixWorld()
  assert.ok(bounds(root.getObjectByName('Ring')).max.y > .126)
  assert.ok(bounds(root.getObjectByName('Nose')).min.y < .113)
  assert.ok(bounds(score).min.y < .105)
})

test('GLB preserves the crown, liquid and label UVs', async () => {
  const bytes = readFileSync(new URL('../examples/bottle.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  near(bounds(scene).max.y, options.height.naturalDefault)
  near(bounds(scene.getObjectByName('Liquid')).max.y, .18)
  near(place(scene.getObjectByName('Cap')).y, .232)
  blankLabel(scene)
})

test('invalid sizes, options and colours are refused', () => {
  for (const bad of [{ shape: 'constructor' }, { glass: 'greenish' }, { liquid: 42 }, { height: .08 },
    { level: 1.1 }, { level: NaN }, { detail: 'other' }, { print: true }]) assert.throws(() => bottle(bad), RangeError)
})
