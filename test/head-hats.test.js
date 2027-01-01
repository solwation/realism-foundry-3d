import test from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, Raycaster, SphereGeometry, Vector3 } from 'three'
import { fitHeadHat, hatSteps } from '../src/hats.js'
import { surfaceGeometry } from '../src/patches.js'
import { child, human } from '../src/people.js'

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

const run = (steps, turns = { count: 0 }) => {
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
    turns.count++
  }
}

for (const hat of ['felt', 'tuft', 'party', 'foil']) test('a ' + hat + ' hat fitted in steps is the same hat, in named parts', () => {
  const { head } = fixture(.081,.116,.101,true), options = { hat, hatDetail: 'low', seed: 4 }
  const whole = fitHeadHat(head, options), turns = { count: 0 }
  const made = run(hatSteps(head, options, () => true), turns)
  assert.ok(turns.count > 20)
  const straight = { count: 0 }
  run(hatSteps(head, options), straight)
  assert.equal(straight.count, 0)
  const geometry = surfaceGeometry(made.form)
  for (const key of ['position', 'normal', 'color']) assert.deepEqual(geometry.attributes[key].array, whole.hat.geometry.attributes[key].array)
  assert.deepEqual(made.hair.attributes.position.array, whole.hair.attributes.position.array)
  const felt = hat === 'felt' || hat === 'tuft', { parts } = made
  const order = felt ? ['felt', 'cord', 'trim'] : ['cone', 'topper', 'elastic']
  let end = 0
  for (const name of order) {
    assert.equal(parts[name][0], end)
    assert.ok(parts[name][1] > end)
    end = parts[name][1]
  }
  assert.equal(end, geometry.attributes.position.count)
  if (!felt) return assert.equal(made.shade, null)
  assert.ok(parts.crown[0] > 0 && parts.crown[1] === parts.felt[1])
  const { at, up, ahead, band } = made.fit
  const under = (out, down) => made.shade(...at.clone().addScaledVector(ahead, out).addScaledVector(up, -down).divideScalar(1000).toArray())
  assert.ok(under(band[0], 1) < .8, 'dark under the brim')
  assert.equal(under(band[0], 90), 1)
})

test('a host sets the cord, the topper and how far back a paper hat sits', () => {
  const { head } = fixture(.08,.11,.1,false), tint = (made, part) => made.form.colours.slice(3 * made.parts[part][0], 3 * made.parts[part][1])
  const plain = run(hatSteps(head)), red = run(hatSteps(head, { cord: [0xff0000, 0xff0000] }))
  assert.deepEqual(red.form.position, plain.form.position)
  assert.ok(tint(red, 'cord').every((v, i) => i % 3 ? v === 0 : v > 0))
  assert.deepEqual(tint(red, 'felt'), tint(plain, 'felt'))
  const party = run(hatSteps(head, { hat: 'party' })), blue = run(hatSteps(head, { hat: 'party', topper: [0x0000ff], setBack: .036 }))
  assert.ok(tint(blue, 'topper').every((v, i) => i % 3 === 2 ? v > 0 : v === 0))
  assert.ok(Math.abs(party.fit.tip.z - blue.fit.tip.z - 36) < 5)
})

test('a felt band lies on a closed shell, not on loose strands, and both are pressed', () => {
  const { head, gap } = fixture(.081,.116,.101,true)
  const shell = head.skin.clone().scale(1.04,1.05,1.04), strands = head.hair.clone().setIndex(null)
  const strand = { ...head, hair: surfaceGeometry({ position: [...strands.attributes.position.array], colours: [...strands.attributes.position.array].fill(1), index: [] }), shell }
  const before = shell.attributes.position.array.slice()
  const loose = fitHeadHat(strand), thick = fitHeadHat(head)
  assert.deepEqual(shell.attributes.position.array, before)
  assert.notDeepEqual(loose.shell.attributes.position.array, before)
  const wide = ({ hat }) => Math.max(...vertices(hat).slice(0, 41).map(p => gap(p)))
  assert.ok(wide(loose) < wide(thick) - .002)
})

test('reject invalid fits and keep host options out of human recipes', () => {
  const { head } = fixture(.08,.11,.1,false)
  for (const o of [{ side: 0 }, { tilt: Infinity }, { lean: .19 }, { hatSize: .7 }, { hat: 'x' }, { seed: .5 },
    { colour: -1 }, { hatDetail: 'x' }, { partyPattern: 'x' }, { angle: 1 }, { setBack: .05 }, { setBack: -.01 }, { cord: [1] }, { cord: [1, -1] },
    { topper: [] }, { topper: [1.5] }]) assert.throws(() => fitHeadHat(head, o), RangeError)
  for (const o of [{ tilt: .05 }, { lean: 0 }, { side: -1 }, { cord: [1, 2] }, { topper: [1] }, { setBack: 0 }]) assert.throws(() => human(o), /Unknown option/)
  assert.throws(() => fitHeadHat({ ...head, shell: {} }), RangeError)
  assert.throws(() => fitHeadHat({ ...head, ears: [] }), RangeError)
  assert.throws(() => fitHeadHat({ ...head, brows: [[0, NaN, 0]] }), RangeError)
  assert.throws(() => fitHeadHat({ ...head, chin: [0,0,0] }, { hat: 'party' }), RangeError)
  assert.throws(() => fitHeadHat({ ...head, skin: head.skin.clone().translate(0,-1,0) }), RangeError)
})

test('Santa cap presses hair and drapes its pompom to either side on a host head', () => {
  const { head } = fixture(.081, .116, .101, true)
  const before = head.hair.attributes.position.array.slice()
  for (const side of [-1, 1]) for (const hatDetail of ['high', 'low']) {
    const options = { hat: 'santa', side, hatDetail, seed: 26 }
    const { form, parts, hair } = run(hatSteps(head, options, () => true))
    const { hat } = fitHeadHat(head, options)
    assert.deepEqual(hat.geometry.attributes.position.array, Float32Array.from(form.position))
    assert.notDeepEqual(hair.attributes.position.array, before)
    assert.deepEqual(head.hair.attributes.position.array, before)
    const all = vertices(hat), pom = all.slice(...parts.pompom)
    assert.ok(pom.every(p => p.x*side > .08))
    assert.ok(Math.max(...pom.map(p => p.y)) < Math.max(...all.slice(...parts.crown).map(p => p.y)))
    assert.equal(parts.brim[0], parts.crown[1])
    assert.equal(parts.brim[1], parts.pompom[0])
  }
})

test('a knitted cap clears the brows and ears of a host head and holds its crown', () => {
  for (const shape of [[.067,.095,.086,false],[.081,.116,.101,true],[.086,.126,.112,true]]) for (const hatDetail of ['high', 'low']) for (const hatSize of [.85, 1.15]) {
    const { head, gap } = fixture(...shape), before = head.hair?.attributes.position.array.slice()
    const options = { hat: 'knit', hatDetail, hatSize, colour: 0x1f2a44, seed: 5 }
    const { form, parts } = run(hatSteps(head, options, () => true)), { hat, hair } = fitHeadHat(head, options), all = vertices(hat)
    assert.deepEqual(hat.geometry.attributes.position.array, Float32Array.from(form.position))
    assert.deepEqual([parts.crown[0], parts.crown[1], parts.cuff[1]], [0, parts.cuff[0], all.length])
    if (hair) {
      assert.deepEqual(head.hair.attributes.position.array, before)
      assert.notDeepEqual(hair.attributes.position.array, before)
    }
    assert.ok(all.slice(...parts.crown).every(p => gap(p) > .002), 'the scalp shows through')
    // Level with the cuff, which sits lower at the back.
    const up = new Vector3(Math.sin(.045), 1, Math.sin(-.16)).normalize(), lowest = Math.min(...all.map(p => p.dot(up)))
    for (const [marks, clear] of [[head.ears, .001], [head.brows, .01]]) for (const p of marks) assert.ok(lowest > new Vector3(...p).dot(up) + clear, 'the cuff on the brows or ears')
    const cuff = all.slice(...parts.cuff), crown = all.slice(...parts.crown), high = list => Math.max(...list.map(p => p.y)), ahead = list => Math.max(...list.map(p => p.z))
    assert.ok(high(crown) > high(cuff) && ahead(cuff) > ahead(crown))
    const blue = form.colours
    for (let i = 0; i < blue.length; i += 3) assert.ok(blue[i+2] > blue[i], 'the cap ignores its colour')
  }
})

test('a knitted cap covers short and long hair on adults and children', () => {
  const heads = [[human, {}], [human, { figure: 0, headWidth: -1, headLength: 1 }], [human, { headWidth: 1, detail: 'low', hatSize: .85 }], [child, { age: 4 }], [child, { age: 12, detail: 'low' }]]
  for (const [i, [make, look]] of heads.entries()) for (const hair of i % 2 ? ['curls', 'loose'] : ['short', 'chignon']) {
    const { root } = make({ ...look, hair, hat: 'knit', hatColour: 'wine' }), hat = root.getObjectByName('Hat'), what = JSON.stringify({ ...look, hair })
    assert.equal(hat.material.name, 'wool')
    hat.material.side = DoubleSide
    root.updateMatrixWorld(true)
    const points = vertices(hat), low = Math.min(...points.map(p => p.y)), high = Math.max(...points.map(p => p.y))
    // From the middle of the head, level with the cuff.
    const from = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length).setY(low + .4*(high - low))
    let seen = 0
    for (const name of ['Skin', 'Hair']) {
      const { position } = root.getObjectByName(name).geometry.attributes
      const under = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i)).filter(p => p.y > from.y + .012 && p.distanceTo(from) > .03)
      for (let i = 0; i < under.length; i += Math.ceil(under.length/60)) {
        const p = under[i], far = p.distanceTo(from)
        const hits = new Raycaster(from, p.sub(from).normalize()).intersectObject(hat)
        assert.ok(hits.length && hits.at(-1).distance > far, name + ' through the cap ' + what)
        seen++
      }
    }
    assert.ok(seen > 15, what + seen)
  }
})

test('a peaked cap clears the brows and ears, holds the crown and turns half round', () => {
  for (const shape of [[.067,.095,.086,false],[.081,.116,.101,true],[.086,.126,.112,true]]) for (const hatDetail of ['high', 'low']) for (const hatSize of [.85, 1.15]) {
    const { head, gap } = fixture(...shape)
    for (const [kind, way] of [['cap', 1], ['cap-back', -1]]) {
      const options = { hat: kind, hatDetail, hatSize, colour: 0x1f2a44, tilt: 0 }, { parts, form } = run(hatSteps(head, options, () => true))
      const { hat } = fitHeadHat(head, options), all = vertices(hat), what = JSON.stringify({ kind, shape, hatDetail, hatSize })
      assert.deepEqual(hat.geometry.attributes.position.array, Float32Array.from(form.position))
      assert.equal(hat.material.name, 'twill')
      assert.deepEqual([parts.crown[0], parts.crown[1], parts.band[1], parts.peak[1], parts.button[1]], [0, parts.band[0], parts.peak[0], parts.button[0], all.length])
      assert.ok(all.slice(...parts.crown).every(p => gap(p) > .002), 'the scalp shows through ' + what)
      const crown = all.slice(...parts.crown), peak = all.slice(...parts.peak), out = list => Math.max(...list.map(p => way*p.z))
      assert.ok(out(peak) > out(crown) + .05*hatSize && out(peak) < out(crown) + .08*hatSize, 'the peak ' + what)
      // The opening faces the other way, above the strap. The cap sits lower at the back.
      const up = new Vector3(0, 1, Math.sin(-.08)).normalize()
      const foot = list => Math.min(...list.filter(p => Math.abs(p.x) < .012).map(p => p.dot(up))), behind = crown.filter(p => way*p.z < -.03), before = crown.filter(p => way*p.z > .03)
      assert.ok(foot(behind) > foot(before) + .02*hatSize, 'no opening ' + what)
      const band = all.slice(...parts.band), lowest = Math.min(...band.map(p => p.dot(up)))
      for (const [marks, clear] of [[head.ears, .001], [head.brows, .01]]) for (const p of marks) assert.ok(lowest > new Vector3(...p).dot(up) + clear, 'the band on the brows or ears ' + what)
    }
  }
})

test('a felt hat without a feather is the felt hat with nothing behind its cord', () => {
  const { head } = fixture(.081,.116,.101,true), look = hat => run(hatSteps(head, { hat, seed: 3 })), plain = look('felt-plain'), felt = look('felt')
  assert.deepEqual(plain.form.position, felt.form.position.slice(0, 3*plain.parts.cord[1]))
  assert.equal(plain.parts.trim[0], plain.parts.trim[1])
})
