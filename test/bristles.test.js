import test from 'node:test'
import assert from 'node:assert/strict'
import { Float32BufferAttribute, SphereGeometry, Triangle, Vector3 } from 'three'
import { growBristles, growBristlesSteps, growHair, hairColours, hairDye, hairHold } from '../src/hair.js'

// An invented head with the eyes at y = z = 0. No body or photo is needed.
const egg = () => new SphereGeometry(1, 64, 48).scale(.077, .116, .100).translate(0, -.006, -.077)
const rest = egg()
const options = { rest, eyeX:32, seam:-64, grid:true, colour:hairColours.brown, skinColour:0xe2a684 }
const triangles = geometry => {
  const { position } = geometry.attributes, index = geometry.index.array
  return Array.from({ length:index.length/3 }, (_, i) => [0,1,2].map(j =>
    [0,1,2].map(k => 1000*position.getComponent(index[3*i+j], k))))
}

test('the same roots, grey hairs and vertex order survive a change of face', () => {
  const skin = egg().scale(1.18, .94, 1.05)
  for (const beard of ['full', 'full-no-moustache', 'handlebar']) for (const detail of ['high','low']) {
    const grow = skin => growBristles(beard, { ...options, skin, detail, grey:.5 })
    const a = grow(rest), b = grow(skin)
    assert.deepEqual(a.roots, b.roots)
    assert.deepEqual(a.regions, b.regions)
    assert.ok(a.regions.includes('eyebrow'))
    assert.equal(a.regions.includes('moustache'), beard !== 'full-no-moustache')
    assert.deepEqual(a.geometry.index.array, b.geometry.index.array)
    assert.deepEqual(a.geometry.attributes.color.array, b.geometry.attributes.color.array)
    assert.notDeepEqual(a.geometry.attributes.position.array, b.geometry.attributes.position.array)
    assert.deepEqual(a.shade, b.shade)
    assert.equal(a.geometry.attributes.position.count, (detail === 'low' ? 3 : 5)*a.roots.length)
    for (const attr of Object.values(b.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite))
  }
})

test('absolute and relative smile and brow targets follow the same triangles as a fresh build', () => {
  for (const relative of [true,false]) {
    const skin = egg(), a = skin.attributes.position
    skin.morphTargetsRelative = relative
    const names = ['smile', 'raise']
    const posed = names.map((name, j) => {
      const face = egg(), p = face.attributes.position
      for (let i = 0; i < p.count; i++) {
        const d = (a.getY(i) - (j ? .018 : -.064))/.02
        p.setY(i, a.getY(i) + .008*Math.exp(-d*d))
      }
      face.computeVertexNormals()
      return face
    })
    for (const key of ['position','normal']) skin.morphAttributes[key] = posed.map((face, i) => {
      const target = face.attributes[key].array, start = skin.attributes[key].array
      return Object.assign(new Float32BufferAttribute(relative ? target.map((v,k) => v - start[k]) : target, 3), { name:names[i] })
    })
    const grow = skin => growBristles('short', { ...options, skin, detail:'low', browHeight:1 }).geometry
    const output = grow(skin)
    for (const [j, target] of output.morphAttributes.position.entries()) {
      assert.equal(target.name, names[j])
      const end = grow(posed[j]).attributes.position.array
      let most = 0
      for (const [k, start] of output.attributes.position.array.entries()) {
        assert.ok(Math.abs((relative ? start : 0) + target.array[k] - end[k]) < 1e-6)
        most = Math.max(most, Math.abs(start - end[k]))
      }
      assert.ok(most > .005)
    }
  }
})

test('light grouping, stubble on the skin and grey in both hair and shadow', () => {
  const grow = (style, opts) => growBristles(style, { ...options, skin:rest, ...opts })
  const low = grow('full', { detail:'low' }), high = grow('full')
  assert.ok(low.geometry.index.count < high.geometry.index.count/15)
  assert.ok(low.regions.filter(r => r === 'eyebrow').length >= 70)
  const grey = grow('full', { grey:1 })
  assert.notDeepEqual(grey.shade, high.shade)
  assert.notDeepEqual(grey.geometry.attributes.color.array, high.geometry.attributes.color.array)
  const shaved = grow('none'), stubble = grow('stubble')
  assert.deepEqual(shaved.roots, stubble.roots)
  assert.notDeepEqual(shaved.shade, stubble.shade)
  assert.throws(() => grow('missing'), RangeError)
  assert.throws(() => grow('full', { rest:new SphereGeometry() }), RangeError)
  assert.throws(() => grow('short', { grey:2 }), RangeError)
})

test('one hair of a beard can stand for several, and the brows stay as fine', () => {
  const grow = opts => growBristles('full', { ...options, skin:rest, ...opts })
  const count = opts => grow(opts).geometry.index.count/3
  const one = grow(), three = grow({ together:3 }), brow = r => r.regions.filter(r => r === 'eyebrow').length
  const beard = r => r.regions.length - brow(r)
  assert.equal(brow(one), brow(three))
  assert.ok(Math.abs(beard(one)/beard(three) - 3) < .3, `${beard(one)} and ${beard(three)}`)
  // As much skin is covered: each is as much wider as it has fewer beside it.
  const area = ({ geometry:{ attributes:{ position:p }, index } }) => {
    let sum = 0
    const [a,b,c] = [0,1,2].map(() => new Vector3())
    for (let i = 0; i < index.count; i += 3) sum += new Triangle(...[a,b,c].map((v,k) => v.fromBufferAttribute(p, index.getX(i + k)))).getArea()
    return sum
  }
  assert.ok(area(three)/area(one) > .5 && area(three)/area(one) < .75)
  assert.equal(count({ together:1 }), count())
  assert.equal(count({ detail:'low', together:8 }), count({ detail:'low' }))
  const handlebar = opts => growBristles('handlebar', { ...options, skin:rest, ...opts }).geometry.index.count
  assert.ok(handlebar({ together:3 }) < handlebar() && handlebar({ detail:'low', together:8 }) === handlebar({ detail:'low' }))
  for (const together of [0, 1.5, 17, '3', null]) assert.throws(() => grow({ together }), RangeError)
})

test('a beard grown in steps is the same, and no step is long', () => {
  const given = { ...options, skin:egg().scale(1.1, 1, 1), grey:.3 }, steps = growBristlesSteps('full', given, () => true), once = growBristles('full', given)
  let turns = 0, step
  while (!(step = steps.next()).done) turns++
  assert.ok(turns > 1000)
  for (const key of ['position','normal','color']) assert.deepEqual(step.value.geometry.attributes[key].array, once.geometry.attributes[key].array)
  assert.deepEqual([step.value.shade, step.value.roots, step.value.regions], [once.shade, once.roots, once.regions])
  assert.equal(growBristlesSteps('full', given).next().done, true)
  assert.throws(() => growBristlesSteps('missing', given).next(), RangeError)
})

test('on a grid the brows have the same hairs at every thickness', () => {
  for (const detail of ['high','low']) {
    const size = detail === 'low' ? 3 : 5
    const grow = (brows, figure) => growBristles('none', { ...options, skin:rest, detail, brows, figure, grey:.5 })
    // How long each hair is, in mm.
    const long = ({ geometry:{ attributes:{ position:p } }, roots }) => roots.map((_, i) => 1000*new Vector3().fromBufferAttribute(p, size*i).distanceTo(new Vector3().fromBufferAttribute(p, size*i + size - 1)))
    const widest = grow(1, 1)
    for (const figure of [0, .5, 1]) {
      let before
      for (const brows of [-1, -.5, 0, .5, 1]) {
        const brow = grow(brows, figure)
        assert.deepEqual([brow.roots, brow.regions], [widest.roots, widest.regions])
        assert.deepEqual(brow.geometry.index.array, widest.geometry.index.array)
        assert.deepEqual(brow.geometry.attributes.color.array, widest.geometry.attributes.color.array)
        for (const attr of Object.values(brow.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite))
        // A thicker brow only adds: no hair is shorter than in the thinner one.
        const now = long(brow)
        before?.forEach((l, i) => assert.ok(now[i] >= l - 1e-3))
        before = now
      }
    }
    const seen = brow => long(brow).filter(l => l > 1).length
    assert.ok(seen(grow(-1, 1)) < .5*seen(widest))
    assert.ok(seen(grow(-1, 0)) > 20)
  }
  // Without a grid each thickness grows only the hairs it needs.
  const free = brows => growBristles('none', { ...options, grid:false, skin:rest, brows }).roots.length
  assert.ok(free(-1) < free(0) && free(0) < free(1))
})

test('the host oval holds the crown, leaves the ends free and keeps the grid', () => {
  assert.deepEqual([-210, -130, 0].map(y => hairHold(y)), [0, .5, 1])
  const head = { skin:triangles(rest), shirt:[], age:25, figure:1, detail:'low' }
  const hat = { width:164, depth:214, top:115, rim:30, z:-77 }
  const bare = growHair('waves', head), pressed = growHair('waves', { ...head, hat })
  assert.deepEqual(pressed.index, bare.index)
  assert.notDeepEqual(pressed.position, bare.position)
  let above = 0, below = 0
  for (let i = 0; i < pressed.position.length; i += 3) {
    const [x,y,z] = pressed.position.slice(i, i + 3)
    if (y >= hat.rim) {
      above++
      assert.ok(y <= hat.top && Math.hypot(x/82, (z + 77)/107) <= 1.00001)
    }
    if (bare.position[i+1] <= -54) {
      below++
      assert.deepEqual([x,y,z], bare.position.slice(i, i + 3))
    }
  }
  assert.ok(above && below)
  const dye = grey => hairDye(pressed, { colour:hairColours.black, skin:options.skinColour, grey })
  assert.equal(dye(1).length, pressed.position.length)
  assert.notDeepEqual(dye(0), dye(1))
})
