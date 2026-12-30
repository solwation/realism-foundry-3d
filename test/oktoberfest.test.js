import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { oktoberfest } from '../src/oktoberfest.js'
import catalog from '../catalog.json' with { type: 'json' }

function check(root) {
  let triangles = 0
  root.traverse(m => {
    if (!m.isMesh) return
    const { position, normal, color } = m.geometry.attributes
    for (const a of [position, normal, color]) assert.ok(a.array.every(Number.isFinite))
    assert.ok(m.material && color.count === position.count)
    triangles += m.geometry.index.count / 3
  })
  assert.ok(triangles > 0)
  return triangles
}
const box = root => new Box3().setFromObject(root, true)
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, a+' vs '+b)
for (const piece of catalog.recipes.oktoberfest.parameters.piece.enum) {
  test('Oktoberfest ' + piece + ' has a grounded base and lower phone cost', () => {
    const {root} = oktoberfest({piece})
    const small = oktoberfest({piece, detail:'low'}).root
    for (const r of [root,small]) near(box(r).min.y,0)
    assert.ok(check(root) > check(small))
    const larger = oktoberfest({piece, size:1.75, colour:'wine'}).root
    near(box(larger).max.y, box(root).max.y * 1.75)
  })
}

test('stein lid rotates around the handle side, leaving the foot still', () => {
  const {root} = oktoberfest({piece:'stein'})
  const lid = root.getObjectByName('Lid')
  near(lid.position.x,.05)
  near(lid.position.y,.146)
  near(box(root).max.y,.205)
  lid.rotation.z = -1
  assert.ok(box(root).max.y > .22)
  near(box(root).min.y,0)
})

test('custom cloth and hop supports retain room coordinates at any scale', () => {
  const points = [[1,2,-1],[1.6,1.9,-1.2],[2,2,-1.3]]
  for (const piece of ['hops','bunting']) for (const size of [.5,2]) {
    const {root} = oktoberfest({piece,points,size})
    const start = root.getObjectByName('Support').getWorldPosition(new Vector3())
    near(start.distanceTo(new Vector3(...points[0])),0)
    check(root)
  }
  for(const path of [[],[[0,0,0],[0,0,0]],[[0,0,0],[NaN,0,0]],[[1,0,0],[14,0,0]]])
    assert.throws(()=>oktoberfest({piece:'hops',points:path}), RangeError)
  assert.throws(()=>oktoberfest({piece:'heart',points}), RangeError)
})

test('seeded hops repeat and the saved stein retains its lid', async () => {
  const positions = options => oktoberfest(options).root.children[0].children[0].geometry.attributes.position.array
  const hops = {piece:'hops',seed:123}
  assert.deepEqual(positions(hops),positions(hops))
  assert.notDeepEqual(positions(hops),positions({...hops,seed:124}))
  const bytes = readFileSync(new URL('../examples/stein.glb',import.meta.url))
  const {scene} = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  assert.ok(scene.getObjectByName('Lid'))
  near(box(scene).getSize(new Vector3()).y,box(oktoberfest().root).getSize(new Vector3()).y)
  near(box(scene).min.y,0)
})
