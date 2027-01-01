import test from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Triangle, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { child, human } from '../src/people.js'
import { figurePart } from '../src/merged-figure.js'
import { installCanvas } from '../tools/node-canvas.js'
import { pixelRows } from '../ci/pixels.js'
import { modelHash, readModel } from '../tools/share.js'
import catalog from '../catalog.json' with { type: 'json' }

test('both figures keep the three sock colours in links and reject unknown choices', () => {
  for (const [kind, make] of [['human', human], ['child', child]]) {
    for (const socks of ['white', 'dark', 'grey', 'red', 'mint', 'none']) {
      const hash = modelHash(catalog, kind, { bottom: 'dress', socks })
      assert.equal(readModel(catalog, hash).options.socks, socks)
    }
    assert.throws(() => make({ socks: 'infrared' }), RangeError)
    assert.throws(() => modelHash(catalog, kind, { socks: 'infrared' }), RangeError)
  }
})

// The cut is made before posing. Find each pair on the rest surface, then check
// that the two sides still meet in the pose that the viewer actually sees.
function cuff(root, upper, height) {
  const leg = root.getObjectByName(upper), sock = root.getObjectByName('Socks')
  const rows = (mesh, extreme) => {
    const { position } = mesh.geometry.attributes
    const ids = Array.from({ length: position.count }, (_, i) => i)
    const y = extreme(...ids.map(i => position.getY(i)))
    return ids.filter(i => position.getY(i) === y).sort((a, b) => position.getX(a) - position.getX(b) || position.getZ(a) - position.getZ(b))
  }
  const up = rows(leg, Math.min), down = rows(sock, Math.max)
  assert.ok(down.length > 10)
  assert.equal(up.length, down.length)
  if (height) {
    const ankle = root.getObjectByName('leftFoot').getWorldPosition(new Vector3())
    assert.ok(Math.abs(sock.geometry.attributes.position.getY(down[0]) - ankle.y - .13*height/1.75) < 1e-6)
  }
  return () => {
    root.updateMatrixWorld(true)
    for (const [i, id] of down.entries()) {
      const a = sock.getVertexPosition(id, new Vector3()), b = leg.getVertexPosition(up[i], new Vector3())
      assert.ok(a.distanceTo(b) < 1e-6)
    }
  }
}

test('the knit continues through each foot opening and leaves the shoes and floor contact intact', () => {
  for (const [make, options, opening, dye] of [
    [human, { bottom: 'skirt', socks: 'white' }, 'Ankles', 0xf2f0ec],
    [human, { bottom: 'dress', socks: 'dark', shoeStyle: 'heels', tights: 'navy' }, 'Instep', 0x25262b],
    [human, { bottom: 'shorts', socks: 'grey', shoes: 'none' }, 'Feet', 0x8b8e95],
    [child, { bottom: 'dress', socks: 'white', shoeStyle: 'leather' }, 'Instep', 0xf2f0ec]
  ]) {
    const look = { hair: 'none', detail: 'low', ...options }
    const before = make({ ...look, socks: 'none' }).root, after = make(look).root
    assert.equal(before.getObjectByName('Socks'), undefined)
    for (const name of [opening, 'Socks']) {
      const { material, geometry } = after.getObjectByName(name)
      assert.equal(material.color.getHex(), dye)
      assert.equal(geometry.attributes.tights, undefined)
    }
    for (const name of [opening, 'Shoes', 'Soles']) if (before.getObjectByName(name)) {
      assert.deepEqual(after.getObjectByName(name).geometry.attributes.position.array, before.getObjectByName(name).geometry.attributes.position.array)
    }
  }
})

test('the cuffs follow the walk on both legs at either detail and meet the leggings on children', () => {
  for (const [make, upper, height] of [[child, 'Trousers', 1.1], [human, 'Legs', 1.9]]) for (const detail of ['low', 'high']) {
    const { root } = make({ detail, height, bottom: 'skirt', socks: 'white', hair: 'none', skeleton: 'humanoid', animation: 'walk' })
    const check = cuff(root, upper, height)
    check()
    const mixer = new AnimationMixer(root), [clip] = root.animations
    mixer.clipAction(clip).play()
    for (const phase of [.2, .5, .8]) { mixer.setTime(phase*clip.duration); check() }
  }
})

test('a child’s sock ends on the foot with no flared trouser hem or turned triangles', () => {
  for (const [age, detail, shoeStyle] of [[4, 'low', 'leather'], [14, 'high', 'trainers']]) {
    const { root } = child({ age, detail, shoeStyle, bottom: 'dress', socks: 'dark', skeleton: 'humanoid', stand: 'seat' })
    const sock = root.getObjectByName('Socks'), foot = root.getObjectByName('Instep')
    const { attributes: { position, normal }, index } = sock.geometry
    const key = (p, i) => new Vector3().fromBufferAttribute(p, i).toArray().join()
    const at = foot.geometry.attributes.position
    const ids = new Map(Array.from({ length: at.count }, (_, i) => [key(at, i), i]))
    const top = Math.max(...Array.from({ length: position.count }, (_, i) => position.getY(i)))
    root.updateMatrixWorld(true)
    for (let i = 0; i < position.count; i++) if (position.getY(i) < top) {
      const j = ids.get(key(position, i))
      assert.ok(j !== undefined)
      const point = sock.getVertexPosition(i, new Vector3())
      assert.ok(point.distanceTo(foot.getVertexPosition(j, new Vector3())) < 1e-6)
    }
    for (let i = 0; i < index.count; i += 3) {
      const points = a => [0, 1, 2].map(k => new Vector3().fromBufferAttribute(a, index.getX(i+k)))
      const face = new Triangle(...points(position)).getNormal(new Vector3())
      assert.ok(face.dot(points(normal).reduce((a, b) => a.add(b))) > 0)
    }
  }
})

test('seated socks survive GLB, including merged figures with sheer tights', async () => {
  installCanvas()
  for (const [make, options] of [[child, { detail: 'high' }], [human, { detail: 'low', meshes: 'merged', tights: 'navy' }]]) {
    const { root } = make({ ...options, bottom: 'dress', stand: 'seat', socks: 'grey', skeleton: 'humanoid', hair: 'none' })
    const bytes = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(bytes, '')
    if (make === child) {
      cuff(scene, 'Trousers')()
      assert.equal(scene.getObjectByName('Socks').material.color.getHex(), 0x8b8e95)
    } else {
      for (const part of ['Legs', 'Socks', 'Ankles']) {
        const { _tights } = figurePart(scene, part).geometry.attributes
        assert.ok(_tights.array.every(n => n === Number(part === 'Legs')))
      }
    }
  }
})
