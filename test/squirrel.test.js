import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { squirrel } from '../src/squirrel.js'
import { skinOf, squirrelRigGeometry, squirrelRigSteps } from '../src/squirrel-coat.js'

test('both squirrel coats and detail levels keep the same skeleton and contacts', () => {
  for (const detail of ['full', 'light']) for (const coat of ['summer', 'winter']) {
    for (const pose of ['standing', 'sitting', 'holding', 'hop', 'ascending', 'descending']) {
      const { root, mesh, bones } = squirrel({ coat, detail, pose })
      assert.equal(mesh.skeleton.bones.length, 25)
      assert.equal(bones[24].name, 'Joint_Tail_Tip')
      assert.equal(mesh.material.map, null)
      assert.ok(mesh.geometry.index.count / 3 <= (detail === 'light' ? 1700 : 13000))
      const box = new Box3().setFromObject(root, true)
      assert.ok(Math.abs(box.min.y) < 1e-6)
      if (pose === 'ascending') assert.ok(Math.abs(box.max.z) < 1e-6)
      if (pose === 'descending') assert.ok(Math.abs(box.min.z) < 1e-6)
      if (pose === 'holding') {
        const nut = root.getObjectByName('Hazelnut').getWorldPosition(new Vector3())
        for (const side of ['L', 'R']) {
          const paw = root.getObjectByName('Joint_Paw_' + side).getWorldPosition(new Vector3())
          assert.ok(Math.abs(nut.distanceTo(paw) - .020) < .001)
        }
      }
    }
  }
})

test('the squirrel has a real one\'s size, and its skin is one closed surface that follows the bones', () => {
  for (const detail of ['full', 'light']) {
    const { mesh, bones } = squirrel({ detail }), { position, skinIndex, skinWeight, color } = mesh.geometry.attributes, index = mesh.geometry.index.array
    const edges = new Map(), { index: skin, count } = skinOf(detail === 'light')
    assert.deepEqual([...index.slice(0, skin.length)], skin)
    for (let t = 0; t < skin.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const k = [skin[t + a], skin[t + b]].sort((x, y) => x - y).join(); edges.set(k, (edges.get(k) ?? 0) + 1) }
    assert.ok([...edges.values()].every(n => n % 2 === 0), `${detail}: ${[...edges.values()].filter(n => n % 2).length} open edges`)
    let nose = -1, rump = 1
    for (let i = 0; i < count; i++) {
      const z = position.getZ(i), y = position.getY(i)
      nose = Math.max(nose, z); if (y < .08) rump = Math.min(rump, z)
    }
    assert.ok(nose - rump > .19 && nose - rump < .26, `${detail}: ${nose - rump} m`)
    for (let i = 0; i < position.count; i++) {
      const sum = [0, 1, 2, 3].reduce((n, k) => n + skinWeight.getComponent(i, k), 0)
      assert.ok(Math.abs(sum - 1) < 1e-5)
      // No part of the skin follows a bone on the other side.
      for (let k = 0; k < 4; k++) { const side = bones[skinIndex.getComponent(i, k)].name.at(-1), x = position.getX(i); if (skinWeight.getComponent(i, k) > .01 && i < count && Math.abs(x) > .001 && /_[LR]$/.test(bones[skinIndex.getComponent(i, k)].name)) assert.equal(side, x > 0 ? 'L' : 'R') }
      assert.ok(color.getX(i) >= 0 && color.getX(i) <= 1)
    }
  }
  const length = bones => bones.slice(18).reduce((n, b, i) => i ? n + b.position.length() : n, 0), { bones } = squirrel()
  assert.ok(length(bones) > .15 && length(bones) < .205)
})

test('a coat made over many frames is the same as one made at once', () => {
  const coat = { colours: Object.fromEntries(['back', 'flank', 'leg', 'face', 'belly', 'ear', 'tail', 'tailRoot', 'tip', 'tuft', 'eye', 'nose', 'claw', 'whisker'].map((name, i) => [name, 0x332211*(1 + i%4)])) }
  const steps = squirrelRigSteps(coat, false, () => true)
  let pauses = 0, step
  while (!(step = steps.next()).done) pauses++
  assert.ok(pauses > 1000)
  const once = squirrelRigGeometry(coat)
  for (const name in once.attributes) assert.deepEqual(step.value.attributes[name].array, once.attributes[name].array, name)
})
