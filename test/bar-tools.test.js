import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { bottle, coaster, corkscrew, scoop, spoon, strainer, toolMat } from '../src/objects.js'
import { GLASS_SHAPES, innerRadius } from '../src/glass.ts'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const bounds = part => new Box3().setFromObject(part, true)
const position = part => part.getWorldPosition(new Vector3())
const triangles = root => {
  let total = 0
  root.traverse(m => {
    if (m.isMesh) total += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3
  })
  return total
}

for (const detail of ['low', 'high']) {
  test('mat seats each tool at ' + detail + ' detail, with room in the glass for the spring and spoon', () => {
    const { root, top } = toolMat({ detail })
    root.updateMatrixWorld(true)
    const glass = root.getObjectByName('mixing'), shaker = root.getObjectByName('Cocktail shaker')
    near(bounds(root.getObjectByName('Ridge')).max.y, top)
    near(position(shaker).x, .07)
    near(position(glass).x, -.07)
    near(bounds(shaker).min.y, top)
    near(bounds(glass.getObjectByName('Vessel')).max.y, top + .148)
    near(bounds(glass.getObjectByName('Double jigger')).min.y, top + .014)
    near(bounds(glass.getObjectByName('Spoon')).min.y, top + .014)
    near(bounds(glass.getObjectByName('Plate')).min.y, top + .148)
    const inverse = glass.matrixWorld.clone().invert()
    for (const name of ['Spring', 'Twist']) {
      const part = glass.getObjectByName(name), p = part.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(part.matrixWorld).applyMatrix4(inverse)
        if (v.y > .151) continue
        const wall = innerRadius(GLASS_SHAPES.mixing, v.y * 1000) / 1000
        assert.ok(Math.hypot(v.x, v.z) < wall, name + ' crosses the wall')
        if (name === 'Twist' && v.y > .142) assert.ok(v.x < -.03 && Math.abs(v.z) < .003)
      }
    }
    const bare = bounds(toolMat({ layout: 'bare', detail }).root)
    near(bare.max.x, .13)
    near(bare.min.z, -.065)
    near(bare.max.y, top)
  })

  test('bar spoon, scoop and strainer touch the counter at ' + detail + ' detail', () => {
    const { root } = spoon({ style: 'bar', segments: detail === 'low' ? 16 : 48 })
    near(bounds(root).max.z, .145)
    near(bounds(root).min.z, -.145)
    near(bounds(root.getObjectByName('Spoon body')).min.y, 0)
    near(bounds(root.getObjectByName('Counterweight')).min.y, 0)
    assert.ok(bounds(root.getObjectByName('Twist')).min.y > .002)
    for (const length of [.06, .122, .18]) {
      const pan = scoop({ length, detail }).root
      near(bounds(pan.getObjectByName('Pan')).min.y, 0)
      near(bounds(pan.getObjectByName('Grip')).min.y, 0)
      near(bounds(pan).min.z, -bounds(pan).max.z)
    }
    const { root: sieve, seat } = strainer({ detail })
    near(bounds(sieve).min.y, 0)
    near(bounds(sieve.getObjectByName('Plate')).min.y, seat)
    const { normal, position: vertices } = sieve.getObjectByName('Plate').geometry.attributes
    const vertex = i => new Vector3().fromBufferAttribute(vertices, i)
    for (let i = 0; i < vertices.count; i += 3) {
      const centre = vertex(i)
      assert.ok(vertex(i + 1).sub(centre).cross(vertex(i + 2).sub(centre)).lengthSq() > 0, 'flat triangle at ' + i)
    }
    for (let i = 0; i < normal.count; i++) near(new Vector3().fromBufferAttribute(normal, i).length(), 1)
  })
}

test('the arms pivot apart and the worm turns independently, also in the saved GLB', async () => {
  const bytes = readFileSync(new URL('../examples/corkscrew.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
  for (const root of [scene, corkscrew().root]) {
    near(bounds(root).min.y, 0)
    const worm = root.getObjectByName('Worm')
    near(position(worm).y, .065)
    for (const [name, side] of [['Left', -1], ['Right', 1]]) {
      const arm = root.getObjectByName(name)
      arm.rotation.z = side * 1.2
      near(position(arm).x, side * .018)
      near(position(arm).y, .059)
      assert.ok(bounds(arm).min.y > .04)
    }
    worm.rotation.y = Math.PI
    worm.position.y -= .01
    near(position(worm.getObjectByName('Spiral')).y, .055)
    near(position(root.getObjectByName('Left')).y, .059)
  }
})

test('the dash bottle has the bar wrap and an open brass insert', () => {
  const { root } = bottle({ shape: 'dash' })
  near(bounds(root).max.y, .138)
  const paper = bounds(root.getObjectByName('Label'))
  near(paper.min.y, .008)
  near(paper.max.y, .082)
  const p = root.getObjectByName('Dasher').geometry.attributes.position
  for (let i = 0; i < p.count; i++) assert.ok(Math.hypot(p.getX(i), p.getZ(i)) > .00149)
})

test('the wet ring leaves the underside dry and changes the print', () => {
  const print = wet => coaster({ wet, detail: 'low' }).root.children[0]
  const dry = print(0), soaked = print(1)
  const { uv, normal } = dry.geometry.attributes
  for (let i = 0; i < uv.count; i++) if (normal.getY(i) <= 0) {
    near(uv.getX(i), 0)
    near(uv.getY(i), 0)
  }
  const pixels = mesh => mesh.material.map.image.data
  assert.deepEqual(pixels(dry).slice(0, 4), pixels(soaked).slice(0, 4))
  assert.notDeepEqual(pixels(dry), pixels(soaked))
})

test('phone detail reduces triangles and invalid settings fail', () => {
  for (const make of [coaster, scoop, corkscrew, toolMat, strainer]) {
    assert.ok(triangles(make({ detail: 'low' }).root) < triangles(make().root) / 2)
    assert.throws(() => make({ detail: 'other' }), RangeError)
  }
  assert.throws(() => spoon({ style: 'long' }), RangeError)
  assert.throws(() => coaster({ wet: 1.1 }), RangeError)
  assert.throws(() => scoop({ length: .05 }), RangeError)
  assert.throws(() => strainer({ finish: 'glass' }), RangeError)
  assert.throws(() => toolMat({ layout: 'unknown' }), RangeError)
})
