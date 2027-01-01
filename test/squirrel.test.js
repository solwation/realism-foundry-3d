import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { squirrel } from '../src/squirrel.js'

test('both squirrel coats and detail levels keep the same skeleton and contacts', () => {
  for (const detail of ['full', 'light']) for (const coat of ['summer', 'winter']) {
    for (const pose of ['standing', 'sitting', 'holding', 'hop', 'ascending', 'descending']) {
      const { root, mesh, bones } = squirrel({ coat, detail, pose })
      assert.equal(mesh.skeleton.bones.length, 25)
      assert.equal(bones[24].name, 'Joint_Tail_Tip')
      assert.equal(mesh.material.map, null)
      assert.ok(mesh.geometry.index.count / 3 <= (detail === 'light' ? 1700 : 7500))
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
