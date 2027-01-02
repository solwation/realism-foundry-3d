import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Raycaster, Vector3 } from 'three'
import { deskChair, deskChairColours, deskChairPads } from '../src/desk-chair.js'
import { desk, deskColours, deskLegs } from '../src/desk.js'

const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) < by, a + ' vs ' + b)
const size = root => { root.updateWorldMatrix(true, true); return new Box3().setFromObject(root, true) }
const cast = (root, from, way, far = 3) => new Raycaster(new Vector3(...from), new Vector3(...way), 0, far).intersectObject(root, true)

test('a desk has the size asked for, four legs and an empty top', () => {
  for (const options of [{}, { detail: 'low' }, { width: 1.6, depth: .8, height: .9, thickness: .05, colour: 'oak', legs: 'black' }]) {
    const { root, top } = desk(options), { width = 1.2, depth = .6, height = .74, thickness = .034 } = options, box = size(root)
    near(box.min.y, 0); near(box.max.y, height); near(box.max.x - box.min.x, width); near(box.max.z - box.min.z, depth)
    assert.equal(top.y, height)
    for (const x of [-1, 1]) for (const z of [-1, 1]) assert.ok(cast(root, [x*(width/2 - .07), .3, z*(depth/2 - .07) + .5], [0, 0, -1], .6).length)
    near(cast(root, [0, .1, 0], [0, 1, 0])[0].point.y, height - thickness)
  }
})

test('a desk chair has the size of its kind and rises with its seat', () => {
  for (const detail of ['low', 'high']) for (const seatHeight of [.45, .56]) {
    const { root, seats } = deskChair({ detail, seatHeight }), box = size(root)
    assert.ok(Math.abs(box.min.y) < .003, 'on the floor: ' + box.min.y)
    near(box.max.y, seatHeight + .45, .02)
    assert.ok(box.max.x < .34 && box.min.x > -.34 && box.max.z < .34 && box.min.z > -.36)
    const [x, y, z] = seats[0].seat
    near(cast(root, [x, y + .3, z], [0, -1, 0])[0].point.y, y, .004)
  }
})

test('every face of the shell and the pad looks out, and the sheet does not fold', () => {
  for (const detail of ['low', 'high']) {
    const { root } = deskChair({ detail })
    size(root)
    for (const name of ['Seat-Shell', 'Seat-Felt']) {
      const mesh = root.getObjectByName(name), { position, normal } = mesh.geometry.attributes, { array } = mesh.geometry.index, [a, b, c] = [0, 1, 2].map(() => new Vector3()), n = new Vector3()
      let volume = 0, against = 0
      for (let i = 0; i < array.length; i += 3) {
        a.fromBufferAttribute(position, array[i]); b.fromBufferAttribute(position, array[i + 1]); c.fromBufferAttribute(position, array[i + 2])
        volume += a.dot(b.clone().cross(c))/6
        const face = b.clone().sub(a).cross(c.clone().sub(a))
        for (let k = 0; k < 3; k++) if (face.length() > 1e-9 && face.dot(n.fromBufferAttribute(normal, array[i + k])) < 0) against++
      }
      assert.ok(volume > 0, name + ' is inside out'); // A vertex on the thin edges has faces on both sides, which counts for more where there are few.
      assert.ok(against < array.length*(detail === 'low' ? .05 : .01), name + ' folds: ' + against)
    }
  }
})

test('the hole goes through the back, and nothing comes up through the seat', () => {
  const { root } = deskChair({ cushion: 'none' })
  size(root)
  assert.equal(root.getObjectByName('Seat-Felt'), undefined)
  const through = [-.06, 0, .06].map(x => Array.from({ length: 20 }, (_, i) => .48 + i*.01).some(y => !cast(root, [x, y + .1, .6], [0, -.1, -.9]).length))
  assert.deepEqual(through, [true, true, true])
  for (let x = -.15; x <= .15; x += .03) for (let z = -.06; z <= .2; z += .03) assert.equal(cast(root, [x, .8, z], [0, -1, 0])[0].object.name, 'Seat-Shell')
})

test('the rim runs in one even sweep from the front of the seat to the top of the back', () => {
  for (const detail of ['low', 'high']) {
    const { root } = deskChair({ detail, cushion: 'none' }); size(root)
    const { attributes: { position }, index: { array } } = root.getObjectByName('Seat-Shell').geometry
    // The front of the rim seen from the side, at every 3 cm above the turn at the front of the seat.
    const reach = Array.from({ length: 10 }, (_, k) => {
      const y = .13 + k*.03
      let most = -1
      for (let i = 0; i < array.length; i++) {
        const a = array[i], b = array[i % 3 === 2 ? i - 2 : i + 1], t = (y - position.getY(a))/(position.getY(b) - position.getY(a))
        if (t >= 0 && t <= 1) most = Math.max(most, position.getZ(a) + t*(position.getZ(b) - position.getZ(a)))
      }
      return most
    })
    // Each height lies between its neighbours. A rim that swings in and out is several millimetres beside them.
    for (let k = 1; k < reach.length - 1; k++) assert.ok(Math.abs((reach[k - 1] + reach[k + 1])/2 - reach[k]) < .0025, detail + ' at ' + k + ': ' + reach.map(z => z.toFixed(4)))
  }
})

test('nothing sticks up through the hood of a castor', () => {
  const { root } = deskChair(); size(root)
  // The first arm points to +X, and its castor is turned half a radian from it.
  const { position } = root.getObjectByName('Base-Frame').geometry.attributes, up = new Vector3(0, 1, 0), turn = Math.PI/2 + .5, pin = new Vector3(.288, 0, 0), p = new Vector3()
  const wheels = new Vector3(0, .0245, -.012).applyAxisAngle(up, turn).add(pin), axle = new Vector3(1, 0, 0).applyAxisAngle(up, turn)
  let seen = 0
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    // The pin that holds the castor is the only part above it.
    if (Math.abs(Math.hypot(p.x - pin.x, p.z - pin.z) - .006) < 1e-4 || p.y > .0542 || p.x < .24 || Math.abs(p.z) > .06) continue
    seen++
    const from = p.clone().sub(wheels); from.addScaledVector(axle, -from.dot(axle))
    assert.ok(from.length() < .0286, 'out through the hood: ' + p.toArray())
  }
  assert.ok(seen > 400, 'saw the castor: ' + seen)
})

test('they refuse what they cannot build and take every finish', () => {
  for (const options of [{ seatHeight: .4 }, { colour: 'pink' }, { cushion: 'toString' }, { base: 'none' }, { detail: 'x' }]) assert.throws(() => deskChair(options), RangeError)
  for (const options of [{ width: 3 }, { depth: .1 }, { height: 2 }, { thickness: 0 }, { colour: 'match' }, { legs: 'oak' }, { detail: 'x' }]) assert.throws(() => desk(options), RangeError)
  for (const colour of deskChairColours) deskChair({ colour, base: colour, detail: 'low' })
  for (const cushion of deskChairPads) deskChair({ cushion, detail: 'low' })
  for (const colour of deskColours) for (const legs of deskLegs) desk({ colour, legs, detail: 'low' })
})
