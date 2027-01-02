// node --test ci/recipes.js
// PART=2/6 runs the second of six equal parts, for CI. Without it everything runs.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { Box3, REVISION } from 'three'
import project from '../package.json' with { type: 'json' }
import { casesFor, catalog, dealer, rejectedFor } from './cases.js'
import { inspect } from './glb.js'
import { partBox } from '../src/merged-figure.js'

const root = join(import.meta.dirname, '..'), out = mkdtempSync(join(tmpdir(), 'foundry-recipes-'))
after(() => rmSync(out, { recursive: true, force: true }))
let serial = 0
async function make(kind, options) {
  const path = join(out, ++serial + '.glb')
  try { await promisify(execFile)(process.execPath, ['tools/make.js', kind, path, JSON.stringify(options)], { cwd: root }) }
  catch (error) { return { path, error: error.stderr || String(error) } }
  return { path, bytes: readFileSync(path) }
}
async function each(items, work) {
  const queue = [...items]
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
    while (queue.length) await work(queue.shift())
  }))
}
const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-5, `${what}: ${a} instead of ${b}`)

const deal = dealer(process.env.PART)
for (const kind of Object.keys(catalog.recipes)) {
  const cases = deal(casesFor(kind)), refused = deal(rejectedFor(kind))
  test(kind + ' generates a sound file at every limit and choice', async () => {
    const { origin, parameters } = catalog.recipes[kind], problems = []
    const plain = await make(kind, {})
    assert.ok(plain.bytes, plain.error)
    await each(cases, async ({ name, key, value, options, isDefault }) => {
      const { bytes, error } = await make(kind, options)
      if (!bytes) return problems.push(name + ': ' + error)
      const { problems: found, bounds, size, meshes } = await inspect(bytes)
      problems.push(...found.map(text => name + ': ' + text))
      // A houseplant hangs below its shelf, and its pot stands on it.
      const standing = kind === 'houseplant' && options.ledge ? new Box3().setFromObject(meshes.find(mesh => mesh.name === 'Pot'), true) : bounds
      // The same recipe gives the same file. Any other value has to change it.
      if (!key || isDefault) {
        if (name !== 'example' && !bytes.equals(plain.bytes)) problems.push(name + ': output is not repeatable')
      } else if (bytes.equals(plain.bytes)) {
        // What it needs may look like the default once it is turned off, such as the flowers of a meadow in January.
        const { [key]: _, ...others } = options
        if (!Object.keys(others).length || bytes.equals((await make(kind, others)).bytes)) problems.push(name + ': has no effect')
      }
      if (kind === 'spotlights' || kind === 'lampshade') {
        if (Math.abs(bounds.max.y) > 1e-5) problems.push(name + ': ceiling mount at ' + bounds.max.y)
      } else if (/Y=0/.test(origin) && Math.abs(standing.min.y) > 1e-5) problems.push(name + ': base at ' + standing.min.y)
      if (kind === 'lampshade') {
        // The drop ends at the upper hem. Only the cloth spans the requested height.
        const cloth = meshes.find(mesh => mesh.name === 'Cloth')
        if (!cloth) return problems.push(name + ': missing shade cloth')
        const { min, max } = new Box3().setFromObject(cloth, true)
        const drop = options.drop ?? parameters.drop.default, height = options.height ?? parameters.height.default
        if (Math.abs(-max.y - drop) > 1e-5) problems.push(name + ': drop measures ' + -max.y)
        if (Math.abs(max.y - min.y - height) > 1e-5) problems.push(name + ': shade measures ' + (max.y - min.y))
      }
      for (const [param, axis] of [['height', 'y'], ['diameter', 'x']]) {
        // typical: a height that single blades differ from.
        if (param === 'height' && kind === 'lampshade' || parameters[param]?.typical) continue
        // measure names the mesh whose top is the stated height, such as a crown under hair.
        const { measure } = parameters[param] ?? {}, measured = measure ? meshes.map(m => partBox(m, measure)).find(Boolean).max[axis] : size[axis]
        const expected = value ?? parameters[param]?.naturalDefault ?? value
        if (key === param && Math.abs(measured - expected) > 1e-5) problems.push(`${name}: measures ${measured}`)
      }
    })
    assert.deepEqual(problems, [])
  })

  test(kind + ' refuses invalid options and writes nothing', async () => {
    const accepted = []
    await each(refused, async options => {
      const { path, bytes } = await make(kind, options)
      if (bytes || existsSync(path)) accepted.push(options)
    })
    assert.deepEqual(accepted, [])
  })
}

// Three.js itself shapes some parts, so saved files belong to the locked version.
const skip = REVISION !== project.devDependencies.three.split('.')[1] && 'made with the locked Three.js'
for (const { name, path, kind, options } of deal(catalog.saved)) {
  test('saved model is current: ' + name, { skip }, async () => {
    const [saved, fresh] = await Promise.all([readFileSync(join(root, path)), (await make(kind, options)).bytes].map(inspect))
    assert.deepEqual(saved.problems, [])
    // Compare each clip’s actual keys, leaving out the UUID assigned on load.
    // Another computer rounds the last digits otherwise, so times and values are only as equal as the shapes below.
    const clips = glb => glb.animations.map(({ name, tracks }) => ({ name, tracks: tracks.map(({ name, times, values, ...rest }) => ({ name, keys: times.length, numbers: values.length, ...rest })) }))
    assert.deepEqual(clips(saved), clips(fresh))
    for (const [i, clip] of saved.animations.entries()) {
      const next = fresh.animations[i]
      close(clip.duration, next.duration, clip.name + ' duration')
      for (const [j, track] of clip.tracks.entries()) for (const key of ['times', 'values']) track[key].forEach((n, k) => close(n, next.tracks[j][key][k], `${clip.name} ${track.name} ${key}`))
    }
    assert.deepEqual(saved.meshes.map(m => m.name), fresh.meshes.map(m => m.name))
    for (const [i, mesh] of saved.meshes.entries()) {
      const next = fresh.meshes[i]
      assert.deepEqual(Object.keys(mesh.geometry.attributes), Object.keys(next.geometry.attributes), mesh.name)
      for (const [key, { array }] of Object.entries(mesh.geometry.attributes)) {
        const other = next.geometry.attributes[key].array
        assert.equal(array.length, other.length, mesh.name + ' ' + key)
        for (let k = 0; k < array.length; k++) if (Math.abs(array[k] - other[k]) > 1e-5) assert.fail(`${mesh.name} ${key} differs. Regenerate ${path}.`)
      }
      mesh.matrixWorld.elements.forEach((n, k) => close(n, next.matrixWorld.elements[k], mesh.name + ' placement'))
      assert.equal(mesh.material.name, next.material.name)
      assert.equal(mesh.material.color.getHex(), next.material.color.getHex())
      const [map, other] = [mesh, next].map(m => m.material.map?.userData)
      assert.deepEqual([map?.width, map?.height], [other?.width, other?.height], mesh.name + ' texture')
      if (map) {
        // For a second UV set GLTFLoader clones the texture. Three serializes
        // its userData, so the PNG rows can be the JSON form of a Buffer.
        const [a, b] = [map, other].map(({ rows }) => rows.type === 'Buffer' ? rows.data : rows)
        assert.equal(a.length, b.length)
        assert.ok(a.every((v, k) => { const d = v - b[k] & 255; return d < 4 || d > 252 }), `${mesh.name} texture differs. Regenerate ${path}.`)
      }
      for (const key of ['roughness', 'metalness']) close(mesh.material[key], next.material[key], mesh.name + ' ' + key)
    }
  })
}
