import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { faceSurface, human, savedSkin, skinLayout, skinMap, skinNames } from '../src/people.js'
import { byteGain, gainByte } from '../src/skin-map.js'
import { lidShade, lipAt } from '../src/face-detail.js'
import { photoViews, pointAt, skinFromPhotos } from '../src/skin-photo.js'

const mean = map => { let s = 0; for (let i = 0; i < map.data.length; i += 4) s += Math.log(byteGain(map.data[i + 1])); return s/(map.data.length/4) }
const plain = gainByte(1)

test('a seed gives the same skin again, another seed another skin', () => {
  const a = skinMap({ seed: 7, size: 256 }), b = skinMap({ seed: 7, size: 256 }), c = skinMap({ seed: 8, size: 256 })
  assert.deepEqual(a.data, b.data)
  assert.notDeepEqual(a.data, c.data)
})
test('each skin option leaves its mark and age brings lines', () => {
  const none = { size: 256, pores: 0, freckles: 0, moles: 0, blotches: 0, lines: 0, age: 25 }, base = mean(skinMap(none))
  for (const more of [{ pores: 1 }, { freckles: 1 }, { moles: 12 }, { lines: 1 }]) assert.ok(mean(skinMap({ ...none, ...more })) < base - 1e-4, JSON.stringify(more))
  assert.ok(mean(skinMap({ ...none, lines: null, age: 85 })) < mean(skinMap({ ...none, lines: null })) - 1e-3)
  for (const bad of [{ seed: -1 }, { pores: 2 }, { size: 300 }, { tan: 1 }]) assert.throws(() => skinMap(bad), RangeError)
})
test('every map ends in plain skin, so its edges never show', () => {
  for (const { data, width, height } of [skinMap({ seed: 3, freckles: 1, age: 80 }), ...skinNames.map(name => savedSkin(name))]) {
    for (let i = 0; i < width; i++) for (const k of [i, (height - 1)*width + i, i*width, i*width + width - 1]) for (let c = 0; c < 3; c++) assert.ok(Math.abs(data[4*k + c] - plain) <= 2)
  }
})
test('a human wears a saved skin, a random skin or a map of its own', () => {
  const map = o => human(o).root.getObjectByName('Skin').material.map.image.data
  assert.notDeepEqual(map({ complexion: 'freckled' }), map({}))
  const own = skinMap({ seed: 99, freckles: 1 })
  assert.notDeepEqual(map({ skinMap: own }), map({ skinMap: skinMap({ seed: 98 }) }))
  for (const complexion of skinNames) assert.ok(human({ complexion }).root)
  assert.throws(() => human({ complexion: 'marble' }), RangeError)
  assert.throws(() => human({ skinMap: { data: new Uint8Array(4), width: 2, height: 2 } }), RangeError)
})

test('a host may leave the saved skins out', () => {
  const people = new URL('../src/people.js', import.meta.url).href, script = `
    import { registerHooks } from 'node:module'
    registerHooks({ load: (url, context, next) => url.endsWith('/skin-library.js')
      ? { format: 'module', shortCircuit: true, source: 'export const skinLibrary = {}' } : next(url, context) })
    const { human, child, skinNames } = await import('${people}'), refused = []
    for (const make of [human, child]) { make(); make({ detail: 'low', seed: 4, freckles: 1 }) }
    try { human({ complexion: 'sunny' }) } catch ({ message }) { refused.push(message) }
    console.log(JSON.stringify([skinNames, refused]))`
  assert.ok(skinNames.includes('sunny'))
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' }).trim(), '[[],["Unknown complexion: sunny"]]')
})

// A drawn photo of the base face: a skin map under a lamp from one side, turned by yaw.
function photograph(map, yaw, tone = [.55, .33, .24], width = 640, height = 800) {
  const { at, uv, index } = faceSurface(), s = 3, data = new Uint8Array(width*height*4).fill(120), near = new Float32Array(width*height).fill(-1e9)
  const see = ([x, y, z]) => { const u = Math.cos(yaw)*x - Math.sin(yaw)*z, w = Math.sin(yaw)*x + Math.cos(yaw)*z, k = s*800/(800 - w); return [width/2 + k*u, 340 - k*y, w] }
  const seen = at.map(see)
  for (let t = 0; t < index.length; t += 3) {
    const ids = [...index.subarray(t, t + 3)], [a, b, c] = ids.map(i => seen[i]), det = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0])
    if (det >= -1e-9 || ids.some(i => at[i][1] < -134)) continue
    for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(height - 1, Math.max(a[1], b[1], c[1])); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(width - 1, Math.max(a[0], b[0], c[0])); x++) {
      const v = ((x-a[0])*(c[1]-a[1]) - (y-a[1])*(c[0]-a[0]))/det, w = ((b[0]-a[0])*(y-a[1]) - (b[1]-a[1])*(x-a[0]))/det, mix = f => f(0)*(1-v-w) + f(1)*v + f(2)*w
      if (v < 0 || w < 0 || v + w > 1) continue
      const z = mix(n => seen[ids[n]][2]), k = y*width + x
      if (z <= near[k]) continue
      near[k] = z
      const i = Math.min(511, Math.floor(mix(n => uv[2*ids[n]])*512)), j = Math.min(511, Math.floor(mix(n => uv[2*ids[n] + 1])*512))
      const lamp = .75 + .25*Math.sin(x/220 + 1)*Math.cos(y/300)
      for (let q = 0; q < 3; q++) data[4*k + q] = 255*Math.min(1, tone[q]*lamp*byteGain(map.data[4*(j*512 + i) + q]))**(1/2.2)
    }
  }
  return { data, width, height, see }
}
const pointsOf = (view, see, shift = 0) => Object.fromEntries(photoViews[view].map((name, i) => {
  const [x, y] = see(pointAt(name))
  return [name, [x + shift*Math.cos(i*2), y + shift*Math.sin(i*2)]]
}))
// How well two maps agree on the front of the face, from -1 to 1.
function agreement(a, b, [x0, x1]) {
  const left = [], right = []
  for (let y = 120; y < 330; y += 1) for (let x = x0; x < x1; x += 1) {
    const k = 4*(y*512 + x) + 1
    if (Math.abs(b.data[k] - plain) > 0) { left.push(Math.log(byteGain(a.data[k]))); right.push(Math.log(byteGain(b.data[k]))) }
  }
  const m = v => v.reduce((s, x) => s + x, 0)/v.length, ma = m(left), mb = m(right), sum = f => left.reduce((s, _, i) => s + f(left[i] - ma, right[i] - mb), 0)
  assert.ok(left.length > 5000)
  return sum((p, q) => p*q)/Math.sqrt(sum(p => p*p)*sum((_, q) => q*q))
}
test('photos give back the skin they show, whatever the light and tone', () => {
  const skin = skinMap({ seed: 5, freckles: 1, moles: 8, pores: .3, blotches: 0, lines: .4 })
  const views = [['front', 0], ['left', .9], ['right', -.9]].map(([view, yaw]) => { const { see, ...photo } = photograph(skin, yaw); return { ...photo, view, points: pointsOf(view, see) } })
  const front = skinFromPhotos([views[0]])
  assert.ok(front.error < 1, 'error ' + front.error)
  assert.ok(agreement(skin, front, [190, 322]) > .7, 'front ' + agreement(skin, front, [190, 322]))
  const all = skinFromPhotos(views)
  assert.ok(agreement(skin, all, [90, 180]) > .55, 'left cheek ' + agreement(skin, all, [90, 180]))
  const dark = photograph(skin, 0, [.12, .06, .04]), darkMap = skinFromPhotos([{ ...dark, points: pointsOf('front', dark.see) }])
  assert.ok(agreement(front, darkMap, [190, 322]) > .85)
})
test('a fringe in the photo leaves no print on the brow', () => {
  const photo = photograph(skinMap({ seed: 5 }), 0), points = pointsOf('front', photo.see), clear = skinFromPhotos([{ ...photo, points }])
  // Black locks down to just above the brows.
  for (let y = 0; y < 270; y++) for (let x = 0; x < photo.width; x++) if (y < 250 + 20*Math.sin(x/3)) photo.data.fill(12, 4*(y*photo.width + x), 4*(y*photo.width + x) + 3)
  const { data } = skinFromPhotos([{ ...photo, points }])
  let most = 0
  for (let k = 0; k < data.length; k += 4) most = Math.max(most, Math.log(byteGain(clear.data[k + 1])/byteGain(data[k + 1])))
  assert.ok(most < .45, 'darkest print ' + most)
})
test('misplaced and missing points are refused', () => {
  const photo = photograph(skinMap({ seed: 1 }), 0), points = pointsOf('front', photo.see)
  assert.ok(skinFromPhotos([{ ...photo, points: pointsOf('front', photo.see, 6) }]).error < 4)
  assert.throws(() => skinFromPhotos([{ ...photo, points: { ...points, nose: [600, 20] } }]), /tip of the nose/)
  assert.throws(() => skinFromPhotos([{ ...photo, points: { ...points, chin: undefined } }]), /chin/)
  for (const name of ['extra', 'constructor']) assert.throws(() => skinFromPhotos([{ ...photo, points: { ...points, [name]: points.nose } }]), { name: 'RangeError', message: /Unknown point/ })
  assert.throws(() => skinFromPhotos([]), RangeError)
})
test('a failed fit identifies the view and suspects without changing the marks', () => {
  const width = 640, height = 800, data = new Uint8Array(width*height*4).fill(127)
  const photo = (view, yaw) => {
    const points = pointsOf(view, ([x,y,z]) => {
      const u = Math.cos(yaw)*x - Math.sin(yaw)*z, w = Math.sin(yaw)*x + Math.cos(yaw)*z
      const k = 3*800/(800-w), roll = .68
      return [320 + k*(Math.cos(roll)*u - Math.sin(roll)*y), 260 - k*(Math.sin(roll)*u + Math.cos(roll)*y)]
    })
    return { data, width, height, view, points }
  }
  const front = photo('front', 0), left = photo('left', 1.2), right = photo('right', -1.2)
  const retry = (input, points, message, suspect, correction) => {
    const before = structuredClone(points)
    const photos = input === front ? [] : [front]
    assert.throws(() => skinFromPhotos([...photos, { ...input, points }]), error => {
      assert.ok(error instanceof RangeError)
      assert.equal(error.view, input.view)
      assert.match(error.message, message)
      if (suspect) assert.deepEqual(error.marks, suspect)
      assert.deepEqual(error.correction, correction)
      return true
    })
    assert.deepEqual(points, before)
  }
  const eyes = ['rightEye','leftEye'], mouth = ['rightMouth','leftMouth']
  for (const swap of [[eyes],[mouth],[eyes,mouth]]) {
    const points = { ...front.points }
    for (const [a,b] of swap) [points[a],points[b]] = [points[b],points[a]]
    retry(front, points, /reverse order/, swap.flat(), { swap })
  }
  retry(front, { ...front.points, rightEye: [600,20] }, /right eye/, ['rightEye'])
  retry(front, { ...front.points, chin: [70,55], nose: [520,600] }, /No single point/)
  retry(left, { ...left.points, nose: [600,20] }, /nose/, ['nose'])
  retry(front, { ...front.points, leftEye: front.points.rightEye }, /overlap/, eyes)
  retry(front, Object.fromEntries(photoViews.front.map(name => [name, [2,2]])), /overlap/, eyes)
  for (const profile of [left, right]) {
    const flipped = Object.fromEntries(Object.entries(profile.points).map(([name,[x,y]]) => [name, [width-x,y]]))
    retry(profile, flipped, /mirrored/, ['nose', profile.view + 'Ear'], { flip: true })
  }
  assert.ok(skinFromPhotos([front, left, right], { size: 256 }).error < 1)
})
test('no triangle of the skin stretches over the map', () => {
  const { uv, index } = faceSurface()
  for (let t = 0; t < index.length; t += 3) {
    for (const k of [0, 1]) {
      const at = [...index.subarray(t, t + 3)].map(i => uv[2*i + k])
      assert.ok(Math.max(...at) - Math.min(...at) < .26, 'triangle ' + t/3)
    }
  }
})
test('a beard never paints the neck', () => {
  const { data, width } = human({ beard: 'full', hairColour: 'black', pores: 0, freckles: 0, moles: 0, blotches: 0 }).root.getObjectByName('Skin').material.map.image
  for (let k = 0; k < 16*width; k++) for (let c = 0; c < 3; c++) assert.ok(Math.abs(data[4*k + c] - plain) <= 2)
})

test('skin relief follows pores and folds, independently of pigment and the nail swatch', () => {
  const skin = options => human({ hair: 'none', ...options }).root.getObjectByName('Skin').material
  const plain = skin({ age: 25, pores: 0 }), young = skin({ age: 25 }), older = skin({ age: 78, pores: 0 })
  const at = (x, y) => 4*(Math.floor((y - skinLayout.from)*512/250)*512 + 256 + x)
  const slopes = (material, y) => {
    const data = material.normalMap.image.data
    let count = 0
    for (let i = at(0, y); i < at(0, y + 15); i += 4) if (data[i] !== 128 || data[i+1] !== 128) count++
    return count
  }
  assert.equal(slopes(plain, 29), 0)
  assert.ok(slopes(young, 29) > 500 && slopes(older, 29) > 500)
  assert.ok(slopes(plain, -80) > 100)
  const finish = young.roughnessMap.image.data
  assert.ok(finish[at(0, -22)+1] < 190 && finish[at(0, 33)+1] < 205)
  assert.ok(finish[at(90, -32)+1] > 240)
  assert.equal(young.metalness, 0)
  const painted = skin({ age: 25, freckles: 1, skin: 'deep', nails: '#771125' })
  for (const key of ['normalMap', 'roughnessMap']) {
    const { width, height, data } = painted[key].image
    assert.equal(width, painted.map.image.width)
    assert.equal(height, painted.map.image.height)
    assert.deepEqual(data.subarray(0, 512*512*4), young[key].image.data)
  }
  const low = skin({ detail: 'low' })
  assert.equal(low.normalMap, null)
  assert.equal(low.roughnessMap, null)
})

test('skin tone leaves eye centres, neck, rig and every facial target in place at both details', () => {
  for (const detail of ['high', 'low']) {
    const make = skin => human({ detail, skin, hair: 'none', skeleton: 'humanoid', expressions: 'live' }).root
    const base = make('fair'), changed = make('deep')
    const eyes = base.getObjectByName('Eyes').geometry.attributes.position
    const spacing = eyes.getX(0) - eyes.getX(eyes.count/2)
    assert.ok(spacing > .05 && spacing < .08)
    for (const name of ['Eyes', 'Skin', 'Shirt']) {
      const a = base.getObjectByName(name).geometry, b = changed.getObjectByName(name).geometry
      for (const key of ['position', 'skinIndex', 'skinWeight']) assert.deepEqual(a.attributes[key].array, b.attributes[key].array)
      assert.deepEqual(a.morphAttributes.position?.map(t => t.array), b.morphAttributes.position?.map(t => t.array))
    }
  }
})

test('the lip boundary fades over several millimetres and the upper lid shades the eye', () => {
  const lip = y => lipAt([0, y, 15]).red
  assert.ok(lip(-61) === 0 && lip(-63.5) > 0 && lip(-63.5) < lip(-65) && lip(-65) < lip(-68))
  assert.ok(lip(-78) > lip(-80) && lip(-80) > lip(-82) && lip(-82) > 0 && lip(-85) === 0)
  const lines = { inner: -13, outer: 13, upper: Array(64).fill(4), lower: Array(64).fill(-5) }
  const shade = y => lidShade(lines, 0, y)[0]
  assert.ok(shade(4) < .35 && shade(4) < shade(2) && shade(2) < shade(0) && shade(0) > .9)
})
