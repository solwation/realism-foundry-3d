import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { GLASS_SHAPES, outerRadius } from '../src/glass.ts'
import { reach } from '../src/jackets.js'
import { livePose, newPose } from '../src/live-pose.js'
import { figurePart, partBox } from '../src/merged-figure.js'
import { human, humanActions } from '../src/people.js'
import { skirtHanger } from '../src/skirt.js'

const uniform = { skeleton: 'humanoid', shirt: 'white', top: 'button-up', tucked: 'yes', apron: '#223338' }
const points = (root, name) => {
  const mesh = root.getObjectByName(name) ?? root.getObjectByName('Figure')
  const [offset, count] = mesh.userData.parts?.[name] ?? [0, mesh.geometry.attributes.position.count]
  return Array.from({ length: count }, (_, i) => mesh.getVertexPosition(offset + i, new Vector3()).applyMatrix4(mesh.matrixWorld))
}
const front = (root, name) => reach(figurePart(root, name).geometry.index.array, points(root,name), ['x','y','z'])

test('an apron takes a private top-first print on the bib, including the merged atlas', () => {
  const data = new Uint8ClampedArray([255,0,0,255, 0,255,0,255, 0,0,255,255, 255,255,255,0])
  const apronMap = { data, width: 2, height: 2 }
  for (const options of [{}, { detail: 'low', meshes: 'merged' }]) {
    const { root } = human({ ...uniform, apronMap, ...options })
    const { uv, position } = figurePart(root, 'Apron').geometry.attributes
    const { image } = (root.getObjectByName('Apron') ?? root.getObjectByName('Figure')).material.map
    const pixel = i => {
      const row = Math.min(image.height-1, Math.floor(uv.getY(i)*image.height))
      const col = Math.min(image.width-1, Math.floor(uv.getX(i)*image.width))
      const start = 4*(image.width*row + col)
      return [...image.data.slice(start,start+3)]
    }
    // The atlas numbers vertices in draw order. Locate corners by position.
    const corner = (x,y) => pixel(Array.from({ length: uv.count }, (_, i) => i).reduce((a,b) =>
      x*position.getX(a) + y*position.getY(a) > x*position.getX(b) + y*position.getY(b) ? a : b))
    assert.ok(corner(1,1)[1] > 220)
    assert.ok(corner(-1,-1)[2] > 220)
    assert.ok(corner(-1,1)[0] > 220)
    assert.ok(corner(1,-1).every(t => t < 95))
    assert.equal(data.at(-1), 0)
  }
  for (const value of [null, {}, { ...apronMap, width: 3 }]) assert.throws(() => human({ ...uniform, apronMap: value }), RangeError)
  assert.throws(() => human({ apronMap }), RangeError)
})

test('crossed leather and cloth neck straps, either hem, and the bow follow the same figure', () => {
  for (const short of [false, true]) {
    const { root } = human({ ...uniform, ...short && { detail: 'low', apronLength: 'short', apronBack: 'neck', apronStraps: 'cloth' } })
    const bib = partBox(root,'Apron'), skirt = partBox(root,'ApronSkirt'), straps = partBox(root,'ApronStraps')
    assert.ok(bib.min.y < skirt.max.y && bib.max.y > 1.3)
    assert.ok(short ? skirt.min.y > .7 && straps.min.y > 1.25 : skirt.min.y < .62 && straps.min.y < 1.1)
    assert.ok(partBox(root,'ApronTies').min.z < straps.min.z)
    assert.equal(root.getObjectByName('ApronRivets').material.name,'brass')
    assert.equal(root.getObjectByName('ApronSkirt').material.color.getHex(),0x223338)
    assert.equal(root.getObjectByName('ApronStraps').material.name, short ? 'canvas' : 'leather')
  }
  assert.equal(human({ ...uniform, shirt: 'none' }).root.getObjectByName('Apron'), undefined)
})

test('hands and a held tumbler clear the bib while reaching and leaning', () => {
  const shape = GLASS_SHAPES.tumbler, at = shape.hold.at
  const held = { radius: y => outerRadius(shape, y*1000)/1000, at: at/1000, to: shape.outer.at(-1)[1]/1000 }
  for (const options of [{}, { detail: 'low', meshes: 'merged' }]) {
    const { root } = human({ ...uniform, ...options, hold: 'left', held, expressions: 'live' })
    const live = livePose(root), pose = Object.assign(newPose(), { risen: 1, afoot: 1 })
    for (const side of ['left','right']) Object.assign(pose.feet[side], live.feet[side])
    pose.hands.left.elbow.set(.3,-1,-.2)
    const { skeleton, geometry } = figurePart(root, 'Skin')
    let upright
    for (const z of [.32,.8]) {
      pose.hands.left.at.set(.09, 1.18, z)
      live.pose(pose)
      root.updateMatrixWorld(true)
      const neck = root.getObjectByName('neck').getWorldPosition(new Vector3())
      if (upright) assert.ok(neck.z > upright + .02)
      upright = neck.z
      const bib = front(root,'Apron'), grip = root.getObjectByName('leftGrip')
      const hands = points(root,'Skin').filter((p,i) => /Hand|Thumb|Index|Middle|Ring|Little/.test(skeleton.bones[geometry.attributes.skinIndex.getX(i)].name))
      const glass = shape.outer.flatMap(([r,y]) => Array.from({ length: 32 }, (_, i) =>
        new Vector3(r*Math.cos(i*Math.PI/16), y-at, r*Math.sin(i*Math.PI/16)).multiplyScalar(.001).applyMatrix4(grip.matrixWorld)))
      for (const group of [glass,hands]) {
        const gap = Math.min(...group.map(p => p.z - bib(p.x,p.y)))
        assert.ok(Number.isFinite(gap) && gap > .002, String(gap))
      }
    }
  }
})

test('the open panel follows a step and covers the moving thighs', () => {
  for (const options of [{}, { detail: 'low', meshes: 'merged' }, { bottom: 'shorts', socks: 'white' }, { bottom: 'shorts', socks: 'white', detail: 'low', meshes: 'merged' }]) {
    const { root } = human({ ...uniform, ...options })
    const walk = humanActions(root).find(a => a.name === 'Walk')
    const rest = points(root,'ApronSkirt')
    for (const t of [.2,.7]) {
      walk.sample(t*walk.duration)
      root.updateMatrixWorld(true)
      const cloth = front(root,'ApronSkirt')
      const gaps = points(root,'Trousers').filter(p => p.y > .66 && p.y < .92 && Math.abs(p.x) < .14).map(p => cloth(p.x,p.y) - p.z)
      const least = Math.min(...gaps)
      assert.ok(gaps.length && least > 0, String(least))
      assert.ok(points(root,'ApronSkirt').some((p,i) => p.distanceTo(rest[i]) > .04))
    }
  }
})

test('an apron hangs over every top and bottom, with bent legs, in every detail', () => {
  const tops = ['t-shirt', 'tank-top', 'long-sleeve', 'polo', 'button-up', 'roll-neck', 'hoodie', 'christmas-jumper'], bottoms = ['trousers', 'wide', 'shorts', 'skirt', 'dress']
  for (const [d, detail] of ['high', 'medium', 'low'].entries()) for (const [i, top] of tops.entries()) {
    const bottom = bottoms[(i + d) % 5], what = [detail, top, bottom].join(' ')
    const { root } = human({ skeleton: 'humanoid', apron: 'purple', socks: 'white', detail, top, bottom, meshes: i % 2 ? 'merged' : 'parts' })
    const hanger = skirtHanger(root, figurePart(root, 'Skin').skeleton), before = points(root, 'ApronSkirt')
    for (const side of ['left', 'right']) root.getObjectByName(side + 'UpperLeg').rotateX(-1.4)
    root.updateMatrixWorld(true)
    hanger.hang()
    root.updateMatrixWorld(true)
    const after = points(root, 'ApronSkirt')
    assert.ok(after.every(p => Number.isFinite(p.x + p.y + p.z)), what)
    assert.ok(Math.max(...after.map(p => p.z)) > Math.max(...before.map(p => p.z)) + .15, what + ' follows the thighs')
  }
})

test('the front clears both points and the last button of a standalone waistcoat', () => {
  for (const options of [{}, { figure: 0, weight: -1, detail: 'low' }, { waist: -1, weight: -1, detail: 'medium' }]) {
    const { root } = human({ ...uniform, ...options, waistcoat: 'charcoal', tie: 'bow' })
    const surface = name => reach(root.getObjectByName(name).geometry.index.array, points(root, name), ['x', 'y', 'z'])
    const panel = surface('ApronSkirt'), vest = surface('Waistcoat'), buttons = surface('WaistcoatButtons')
    const waist = points(root, 'ApronSkirt')[0].y
    // To the apron's own edges, which come in with the waist.
    const edge = Math.min(150, 5*Math.floor(200*Math.max(...points(root, 'ApronSkirt').filter(p => p.y > waist - .03).map(p => p.x))) - 5)
    assert.ok(edge > (options.waist ? 115 : 145), 'the apron is narrow: ' + edge)
    for (let i = -edge; i <= edge; i += 5) for (let j = 20; j <= 95; j += 3) {
      const x = i/1000, y = waist - j/1000
      assert.ok(panel(x, y) > Math.max(vest(x, y), buttons(x, y)), 'vest visible at ' + [i, j])
    }
  }
})
