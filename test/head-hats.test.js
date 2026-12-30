import test from 'node:test'
import assert from 'node:assert/strict'
import { Raycaster, SphereGeometry, Vector3 } from 'three'
import { fitHeadHat } from '../src/hats.js'
import { human } from '../src/people.js'

// The radius through a vertex gives the exact intersection with this test head.
function fixture(x, y, z, withHair) {
  const skin = new SphereGeometry(1, 48, 32).scale(x, y, z)
  const hair = withHair ? skin.clone().scale(1.13, 1.14, 1.13) : undefined
  const head = { skin, hair, ears: [[-x,.019,0],[x,.019,0]], brows: [[-.032,.026,z],[.032,.026,z]], chin: [0,-y,0] }
  const gap = p => p.length() * (1 - 1 / Math.hypot(p.x/x, p.y/y, p.z/z))
  return { head, gap }
}
function vertices(hat) {
  const { position, normal, color } = hat.geometry.attributes
  for (const attr of [position, normal, color]) assert.ok(attr.array.every(Number.isFinite))
  return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i))
}

for (const hatDetail of ['high','low']) test('head-local clearance and strap contact at ' + hatDetail + ' detail', () => {
  const low = hatDetail === 'low'
  for (const shape of [[.067,.095,.086,false],[.081,.116,.101,true],[.086,.126,.112,true]]) {
    const { head, gap } = fixture(...shape)
    const original = head.hair?.attributes.position.array.slice()
    for (const side of [-1,1]) for (const lean of [-.18,.18]) {
      const tilt = side * .18, options = { hatDetail, tilt, lean, side }
      const { hat, hair } = fitHeadHat(head, options)
      const points = vertices(hat)
      if (original) {
        assert.deepEqual(head.hair.attributes.position.array, original)
        assert.notDeepEqual(hair.attributes.position.array, original)
        assert.deepEqual(hair.index.array, head.hair.index.array)
      }
      const up = new Vector3(Math.sin(tilt), 1, Math.sin(lean)).normalize()
      const band = points[0].dot(up) - .018 // top edge of the inner lining
      const lowest = Math.min(...points.map(p => p.dot(up)))
      const above = marks => Math.max(...marks.map(p => new Vector3(...p).dot(up)))
      const ears = above(head.ears), brows = above(head.brows)
      assert.ok(Math.abs(band - Math.max(ears + .015, brows + .021)) < 1e-6)
      assert.ok(lowest > ears + .008 && lowest > brows + .014)
      // Outer wall and top, up to and including the crease, before the cord.
      const columns = low ? 29 : 41
      const crown = points.slice(columns * (low ? 8 : 10), columns * (low ? 15 : 21))
      assert.ok(crown.every((p, i) => gap(p) > 0 && (!i || gap(p.clone().lerp(crown[i-1], .5)) > 0)))
      if (hair) {
        // Cast from inside the crown through samples of the fitted hair. Only
        // the felt counts, not a cord or feather hiding a protruding strand.
        const first = 2 * (columns - 1) * (low ? 8 : 10), end = 2 * (columns - 1) * (low ? 14 : 20)
        const from = up.clone().multiplyScalar(band + .01)
        let samples = 0
        for (let i = 0; i < hair.attributes.position.count; i += 11) {
          const p = new Vector3().fromBufferAttribute(hair.attributes.position, i)
          if (p.dot(up) < band + .001) continue
          const hits = new Raycaster(from, p.clone().sub(from).normalize()).intersectObject(hat)
          const cloth = hits.find(h => h.faceIndex >= first && h.faceIndex < end)
          assert.ok(cloth && cloth.distance > from.distanceTo(p))
          samples++
        }
        assert.ok(samples > 40)
      }
      // The final patch is the knot, just after the feather.
      const feather = points.slice(-45 - 3 * (low ? 13 : 25), -45)
      assert.ok(feather.every(p => side * p.x > 0))

      const cone = fitHeadHat(head, { ...options, hat: 'party' })
      const paper = vertices(cone.hat), rim = low ? 25 : 41
      assert.ok(paper.slice(0, rim).every(p => gap(p) < 0 && gap(p) > -.004))
      assert.ok(paper.slice(rim, 2 * rim).every(p => gap(p) > 0))
      // Average each ring without its duplicate seam vertex to get the cord centre.
      const sides = low ? 3 : 5, count = low ? 33 : 65
      const strap = paper.slice(-(sides + 1) * count)
      const path = Array.from({ length: count }, (_, j) => {
        const p = new Vector3()
        for (let k = 0; k < sides; k++) p.add(strap[j * (sides + 1) + k])
        return p.divideScalar(sides)
      })
      assert.ok(path.every(p => Math.abs(gap(p)) < .0015))
      assert.ok(Math.abs(Math.min(...path.map(p => p.y)) - head.chin[1]) < .001)
    }
  }
})

test('orientation defaults are preserved and a host can supply a solid hair shell', () => {
  const { head } = fixture(.08,.11,.1,false)
  const a = fitHeadHat(head)
  const b = fitHeadHat({ ...head, skin: head.skin.toNonIndexed() }, { tilt: .045, lean: -.03, side: 1 })
  assert.deepEqual(vertices(a.hat), vertices(b.hat))
  const crown = head.skin.clone().scale(1.05,1.08,1.05)
  const height = source => Math.max(...vertices(fitHeadHat(source, { hat: 'foil' }).hat).map(p => p.y))
  assert.ok(height({ ...head, crown }) > height(head) + .005)
})

test('reject invalid fits and keep host options out of human recipes', () => {
  const { head } = fixture(.08,.11,.1,false)
  for (const o of [{ side: 0 }, { tilt: Infinity }, { lean: .19 }, { hatSize: .7 }, { hat: 'x' }, { seed: .5 },
    { colour: -1 }, { hatDetail: 'x' }, { partyPattern: 'x' }, { angle: 1 }]) assert.throws(() => fitHeadHat(head, o), RangeError)
  for (const o of [{ tilt: .05 }, { lean: 0 }, { side: -1 }]) assert.throws(() => human(o), /Unknown option/)
  assert.throws(() => fitHeadHat({ ...head, ears: [] }), RangeError)
  assert.throws(() => fitHeadHat({ ...head, brows: [[0, NaN, 0]] }), RangeError)
  assert.throws(() => fitHeadHat({ ...head, chin: [0,0,0] }, { hat: 'party' }), RangeError)
  assert.throws(() => fitHeadHat({ ...head, skin: head.skin.clone().translate(0,-1,0) }), RangeError)
})
