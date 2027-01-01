import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { bird } from '../src/bird.js'
import catalog from '../catalog.json' with { type: 'json' }

test('bird profiles share joints and keep the flock and full budgets in every pose', () => {
  const { species, pose, detail } = catalog.recipes.bird.parameters
  const rig = bird().bones.map(b => [b.name, b.parent.isBone && b.parent.name])
  for (const kind of species.enum) for (const level of detail.enum) {
    const sizes = {}
    for (const action of pose.enum) {
      const { root, mesh, bones } = bird({ species: kind, detail: level, pose: action })
      assert.deepEqual(bones.map(b => [b.name, b.parent.isBone && b.parent.name]), rig)
      assert.equal(mesh.material.map, null)
      assert.ok(mesh.geometry.index.count / 3 <= (level === 'light' ? 240 : 2800))
      const box = new Box3().setFromObject(root, true)
      assert.ok(Math.abs(box.min.y) < 1e-6)
      sizes[action] = box.getSize(new Vector3())
    }
    assert.ok(sizes.glide.x > sizes.perch.x * 2, kind)
    assert.ok(sizes.flap.y > sizes.glide.y, kind)
  }
})
