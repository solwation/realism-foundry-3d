import test from 'node:test'
import assert from 'node:assert/strict'
import { CatmullRomCurve3, Vector3 } from 'three'
import { path } from '../src/surface.js'

test('a path runs on three\'s centripetal curve through its points, open and closed', () => {
  for (const points of [[[0, 0, 0], [1, 2, 0]], [[0, 0, 0], [.01, .02, 0], [.03, .02, .01], [.05, 0, 0]], [[1, 0, 0], [0, 1, .5], [-1, 0, 0], [0, -1, .2], [.5, -.8, 0]], [[0, 0, 0], [0, 0, 0], [1, 1, 1]]]) for (const closed of [false, true]) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)), closed, 'centripetal'), line = path(points, closed)
    const dense = Array.from({ length: 961 }, (_, i) => curve.getPoint(i / 960)), long = [0]
    for (let i = 1; i < 961; i++) long.push(long[i - 1] + dense[i].distanceTo(dense[i - 1]))
    // Three.js r170 rounds the last bit of a point differently.
    assert(Math.abs(line.long - long[960]) < 1e-12)
    for (const t of [0, .25, .5, 1]) {
      const k = Math.max(1, long.findIndex(d => d >= long[960] * t - 1e-12)), share = (long[960] * t - long[k - 1]) / (long[k] - long[k - 1])
      assert(line(new Vector3(), t).distanceTo(new Vector3().lerpVectors(dense[k - 1], dense[k], share)) < 1e-9)
    }
  }
})
