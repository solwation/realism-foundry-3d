import test from 'node:test'
import assert from 'node:assert/strict'
import { Group } from 'three'
import { child, human, rainOn } from '../src/people.js'

const meshes = root => { const all = []; root.traverse(mesh => { if (mesh.isMesh) all.push(mesh) }); return all }
/** How much falls on each part, with where it lies. */
const fallen = root => meshes(root).flatMap(({ name, userData: { parts }, geometry: { attributes: { _fallen, position } } }) => _fallen
  ? Object.entries(parts ?? { [name]: [0, position.count] }).map(([part, [from, count]]) => ({ part, at: Array.from({ length: count }, (_, i) => [position.getY(from + i), _fallen.getX(from + i)]) })) : [])

test('rain wets hair, hat and shoulders and nothing else, on adults and children at both details', () => {
  for (const make of [human, child]) for (const o of [{ detail: 'low', meshes: 'merged', jacket: 'blazer', hat: 'felt' }, { detail: 'low', bottom: 'dress' }, { jacket: 'blazer', hair: 'bob' }]) {
    const { root } = make(o), count = meshes(root).length
    rainOn(root)
    const what = JSON.stringify(o), on = fallen(root), most = name => Math.max(...on.find(({ part }) => part === name)?.at.map(([, wet]) => wet) ?? [0]), tall = Math.max(...on.flatMap(({ at }) => at.map(([y]) => y)))
    assert.equal(meshes(root).length, count)
    for (const dry of ['Skin', 'Eyes', 'Mouth', 'Trousers', 'Shoes', 'Skirt', 'Glasses']) assert.equal(most(dry), 0, dry + what)
    assert.ok(most(o.jacket ? 'Jacket' : 'Shirt') > .9, what)
    assert.ok(Math.min(...on.find(({ part }) => part === 'Hair').at.map(([, wet]) => wet)) >= .59, what)
    if (o.hat) assert.ok(most('Hat') > .9)
    for (const { part, at } of on) for (const [y, wet] of at) {
      assert.ok(wet >= 0 && wet <= 1, part)
      if (y < .55*tall) assert.ok(wet === 0 || part === 'Hair', part + what)
    }
  }
})

test('how wet they are is two numbers of their own', () => {
  const [one, other] = [human({ detail: 'low' }).root, human({ detail: 'low' }).root], weather = rainOn(one), rest = rainOn(other)
  const uniform = root => { const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <metalnessmap_fragment>' }; meshes(root).find(({ name }) => name === 'Hair').material.onBeforeCompile(shader); return shader.uniforms.fallenNow.value.toArray() }
  weather.set(1, .5)
  assert.deepEqual([uniform(one), uniform(other)], [[1, .5], [0, 0]])
  rest.set(.25)
  assert.deepEqual(uniform(other), [.25, 0])
  for (const bad of [[-1], [2], [NaN], [0, 2], []]) assert.throws(() => weather.set(...bad), RangeError)
  assert.throws(() => rainOn(new Group()), RangeError)
})
