import assert from 'node:assert/strict'
import test from 'node:test'
import { faceSurface, human, savedSkin, skinLayout, skinMap, skinNames } from '../src/people.js'
import { byteGain, gainByte } from '../src/skin-map.js'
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
