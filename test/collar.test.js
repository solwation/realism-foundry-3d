import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { human } from '../src/people.js'
import { frontAt, neckOf, vertices } from '../src/clothes.js'
import { hit } from '../src/hats.js'

const base = { top: 'button-up', shirt: 'white', hair: 'none', skeleton: 'humanoid' }
const bodies = [{}, { weight: 1, neck: -1, figure: 0, height: 1.45 },
  { weight: -1, muscle: 1, neck: 1, figure: 0, height: 2.1, detail: 'low' },
  { weight: -1, muscle: 1, neck: -1, height: 2.1 }, { weight: 1, muscle: -1, neck: 1, age: 90 }]
const placed = mesh => vertices(mesh).map((_, i) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld))

test('the closed stand follows the skin through a turn and a bow, including at the throat', () => {
  for (const [i, body] of bodies.entries()) {
    const { root } = human({ ...base, ...body, tie: i%2 ? 'long' : 'bow', collar: i%2 ? 'standard' : 'wing' })
    const shirt = root.getObjectByName('Shirt'), skin = root.getObjectByName('Skin'), collar = root.getObjectByName('Tailoring')
    const rim = neckOf(shirt.geometry.index.array, vertices(shirt)), n = rim.length, mm = (body.height ?? 1.75)/1750
    // Across the seam, even below the narrow middle of a bow, cloth covers the throat.
    const [flesh, cloth, band] = [skin, shirt, collar].map(m => frontAt(m.geometry.index.array, vertices(m), 40*mm))
    for (const x of [-20, -10, 0, 10, 20]) for (let h = -10; h <= 10; h += 2) {
      const p = [x*mm, Math.min(...rim.map(p => p.y)) + h*mm]
      assert.ok(Math.max(cloth(...p), band(...p)) > flesh(...p), 'exposed throat ' + [i, x, h])
    }
    for (const [yaw, pitch] of [[0, 0], [.5, .25], [-.35, .3]]) {
      root.getObjectByName('neck').rotation.set(pitch, yaw, 0)
      root.updateMatrixWorld(true)
      const points = placed(skin), wall = Array.from(skin.geometry.index.array).flatMap(i => points[i].toArray())
      const edge = placed(collar).slice(2*n, 3*n), centre = edge.reduce((v, p) => v.add(p), new Vector3()).divideScalar(n)
      for (const p of edge) {
        const d = hit(wall, centre, p.clone().sub(centre).normalize())
        const gap = (p.distanceTo(centre) - d)/mm
        assert.ok(gap > 0 && gap < (pitch ? 13 : 7), 'neck clearance in mm ' + [gap, i, yaw, pitch])
      }
    }
  }
})

test('the wing collar needs a tie, while evening studs can be chosen separately', () => {
  const panel = options => human({ ...base, ...options }).root.getObjectByName('Tailoring').geometry.attributes
  const plain = panel({}), open = panel({ collar: 'wing' }), studs = panel({ shirtButtons: 'studs' })
  assert.deepEqual(open.position.array, plain.position.array)
  assert.ok(studs.color.getX(studs.color.count - 1) < .01)
  assert.notDeepEqual(studs.color.array, plain.color.array)
  assert.ok(panel({ tie: 'bow', collar: 'wing' }).position.count < panel({ tie: 'bow' }).position.count)
  for (const key of ['collar', 'shirtButtons']) assert.throws(() => human({ [key]: 'unknown' }), RangeError)
})
