import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, BoxGeometry, Color, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { pixelRows } from '../ci/pixels.js'
import { board, markBoard, markPlain, timberAt, timberDefaults, weathered } from '../src/timber.js'

const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, [a, b].join(' vs '))
const small = [1, .1, .04, 1], large = [1.5, .2, .04, 1]

test('grain and wear are metric, whatever the board size', () => {
  const bare = { ...timberDefaults, wear: 0 }
  // The same distance from the centre shows the same grain on both boards.
  for (let i = 0; i < 200; i++) {
    const place = [i * .002 - .2, (i * 37 % 90 - 45) / 1000, .02]
    assert.deepEqual(timberAt(place, small, bare), timberAt(place, large, bare))
  }
  // The same distance from a long edge is worn the same on average.
  const worn = (size, depth) => {
    let sum = 0
    for (let i = 0; i < 400; i++) {
      const place = [i / 400 - .5, size[1] / 2 - depth, .02]
      sum += timberAt(place, size, { ...bare, wear: 1 }).color[1] - timberAt(place, size, bare).color[1]
    }
    return sum / 400
  }
  assert.ok(worn(small, .001) > .1)
  near(worn(small, .001), worn(large, .001), .02)
  for (const size of [small, large]) near(worn(size, .009), 0)
})

test('ring spacing follows the grain setting', () => {
  // Strongest period across the face, as a share of the setting.
  for (const grain of [.004, .006, .012]) {
    const power = new Map()
    for (let seed = 0; seed < 12; seed++) for (let row = 0; row < 12; row++) {
      const line = Array.from({ length: 400 }, (_, i) => timberAt([row / 12 - .5, i * .0005 - .1, .02], [1, .3, .04, seed], { ...timberDefaults, wear: 0, grain }).color[1])
      const mean = line.reduce((a, b) => a + b) / 400
      for (let share = .5; share < 2; share *= 1.03) {
        let a = 0, b = 0
        line.forEach((n, i) => {
          const angle = 2 * Math.PI * i * .0005 / (grain * share), window = 1 - Math.cos(2 * Math.PI * i / 400)
          a += (n - mean) * window * Math.cos(angle)
          b += (n - mean) * window * Math.sin(angle)
        })
        power.set(share, (power.get(share) ?? 0) + a * a + b * b)
      }
    }
    const [share] = [...power].reduce((a, b) => b[1] > a[1] ? b : a)
    near(share, 1, .15)
  }
})

test('fading, edge wear and seed change the surface in the stated direction', () => {
  const mean = (settings, size = small, y = 0) => {
    const sum = new Color(0, 0, 0)
    for (let i = 0; i < 300; i++) sum.add(new Color(...timberAt([i / 300 - .5, y + i % 20 / 1000, .02], size, { ...timberDefaults, ...settings }).color))
    return sum.multiplyScalar(1 / 300)
  }
  const fresh = mean({ fade: 0 }), old = mean({ fade: 1 })
  assert.ok(fresh.r / fresh.b > 3 && old.r / old.b < 1.3)
  assert.ok(mean({ wear: 1 }, small, .045).g > mean({ wear: 0 }, small, .045).g)
  assert.notDeepEqual(timberAt([.1, .02, .02], small), timberAt([.1, .02, .02], [1, .1, .04, 2]))
  assert.deepEqual(timberAt([.1, .02, .02], small), timberAt([.1, .02, .02], small))
})

test('marks survive rotation and merging and leave positions alone', () => {
  const plain = new BoxGeometry(.04, 1.5, .2), marked = markBoard(plain.clone(), { grain: 'y', seed: 9 })
  assert.deepEqual(marked.attributes.position.array, plain.attributes.position.array)
  const { timberPlace: place, timberBoard: size } = marked.attributes
  for (let i = 0; i < place.count; i++) {
    near(Math.abs(place.getX(i)), .75)
    near(Math.abs(place.getY(i)), .1)
    near(Math.abs(place.getZ(i)), .02);
    [1.5, .2, .04, 9].forEach((n, k) => near(size.getComponent(i, k), n))
  }
  const turned = marked.clone().applyMatrix4(new Matrix4().makeRotationX(1).setPosition(3, 0, 1))
  assert.deepEqual(turned.attributes.timberPlace.array, place.array)
  const merged = mergeGeometries([turned, markPlain(new BoxGeometry(1, 1, 1))])
  assert.deepEqual(merged.attributes.timberPlace.array.slice(0, place.array.length), place.array)
  assert.ok(merged.attributes.timberBoard.array.slice(size.array.length).every(n => n === 0))
  assert.throws(() => markBoard(plain, { grain: 'w' }), RangeError)
  assert.throws(() => markBoard(plain, { seed: .5 }), RangeError)
})

test('the material keeps its own hook, cache key and look for unmarked parts', () => {
  const chunks = ['common', 'begin_vertex', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps'].map(name => `#include <${name}>`).join('\n')
  const compile = material => {
    const shader = { uniforms: {}, vertexShader: chunks, fragmentShader: chunks }
    material.onBeforeCompile(shader)
    return shader
  }
  const calls = [], hook = shader => { calls.push(shader); shader.fragmentShader += '\n// host' }
  const material = new MeshStandardMaterial({ roughness: .3 })
  material.onBeforeCompile = hook
  assert.equal(weathered(material, { fade: .5 }), material)
  const shader = compile(material)
  assert.equal(calls.length, 1)
  assert.match(shader.fragmentShader, /\/\/ host/)
  assert.match(shader.fragmentShader, /if \(timbered\) roughnessFactor/)
  assert.equal(material.roughness, .3)
  assert.equal(shader.uniforms.timberFade.value, .5)
  // Applying it again updates the live uniforms instead of adding the code twice.
  weathered(material, { fade: .2 })
  assert.equal(shader.uniforms.timberFade.value, .2)
  assert.equal(shader.uniforms.timberWear.value, timberDefaults.wear)
  assert.equal(compile(material).fragmentShader, shader.fragmentShader)
  const other = weathered(new MeshStandardMaterial())
  assert.notEqual(material.customProgramCacheKey(), other.customProgramCacheKey())
  const keyed = new MeshBasicMaterial()
  keyed.customProgramCacheKey = () => 'host key'
  assert.match(weathered(keyed).customProgramCacheKey(), /host key/)
  for (const bad of [{ fade: 2 }, { grain: 0 }, { wear: NaN }, { shine: 1 }, { length: 1 }]) assert.throws(() => weathered(new MeshStandardMaterial(), bad), RangeError)
})

test('board size, origin, repeatability, light mesh and refusals', () => {
  for (const [length, width, thickness] of [[1, .1, .04], [1.5, .2, .04], [.3, .03, .12]]) for (const shader of [false, true]) {
    const mesh = board({ length, width, thickness, shader }).root.children[0]
    const box = new Box3().setFromObject(mesh, true), size = box.getSize(new Vector3())
    near(size.x, length)
    near(size.y, width)
    near(size.z, thickness)
    near(box.min.y, 0)
    near(box.min.z, -thickness / 2)
    assert.equal(mesh.geometry.attributes.timberPlace !== undefined, shader)
    assert.equal(mesh.material.vertexColors, !shader)
    // Every triangle faces the same way as its normals.
    const { position: p, normal: n } = mesh.geometry.attributes, { array } = mesh.geometry.index, [a, b, c, m] = Array.from({ length: 4 }, () => new Vector3())
    for (let i = 0; i < array.length; i += 3) {
      a.fromBufferAttribute(p, array[i]); b.fromBufferAttribute(p, array[i + 1]).sub(a); c.fromBufferAttribute(p, array[i + 2]).sub(a)
      if (b.cross(c).length() > 1e-9) assert.ok(b.normalize().dot(m.fromBufferAttribute(n, array[i])) > .3)
    }
  }
  const make = options => board(options).root.children[0].geometry.attributes
  assert.deepEqual(make({ seed: 4 }).color.array, make({ seed: 4 }).color.array)
  assert.deepEqual(make({ seed: 4, fade: .1 }).position.array, make({ seed: 4, fade: .9 }).position.array)
  assert.ok(board({ length: 3, width: .4, thickness: .12, grain: .002 }).root.children[0].geometry.attributes.position.count < 170000)
  for (const bad of [{ length: 0 }, { width: NaN }, { seed: 1.5 }, { colour: 1 }]) assert.throws(() => board(bad), RangeError)
})

test('an exported board can get the live surface again', async () => {
  const bytes = readFileSync(new URL('../examples/board.glb', import.meta.url))
  const { scene } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const mesh = scene.getObjectByName('Board')
  assert.ok(mesh instanceof Mesh && mesh.material.vertexColors)
  markBoard(mesh.geometry, { seed: 7 });
  [.6, .18, .032, 7].forEach((n, k) => near(mesh.geometry.attributes.timberBoard.getComponent(0, k), n))
})

test('saw cuts have rings around the pith and no lengthwise fibre overlay', () => {
  const end = (y, z) => timberAt([.5, y, z], small, { ...timberDefaults, wear: 0 }, { end: true, detail: .003 }).color
  // Equal radii on opposite sides of the centre fall in the same growth ring.
  near(end(-.034, -.01)[0], end(.006, -.01)[0])
  assert.notEqual(end(-.014, -.01)[0], end(.006, -.01)[0])
  for (const length of [.3, .9]) {
    const mesh = board({ length }).root.children[0]
    const { width, height, data } = mesh.material.map.image
    assert.deepEqual([width, height], [512, 256])
    assert.ok(data.some(v => v < 170))
    const { position, normal, uv } = mesh.geometry.attributes
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(normal.getX(i)) > .9) {
        near(uv.getX(i), 0)
        near(uv.getY(i), 0)
      } else near(uv.getX(i) * .36, position.getX(i))
    }
  }
})
