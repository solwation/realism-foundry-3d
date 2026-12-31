import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import catalog from '../catalog.json' with { type: 'json' }
import { createLibraryIndex, DEFAULT_PAGE_SIZE, thumbnailPathFor } from '../site/library.js'
import { computeCameraFrame, disposeObject } from '../site/framing.js'

test('thumbnailPathFor maps saved GLBs to canonical WebP paths and respects overrides', () => {
  assert.equal(thumbnailPathFor({ path: 'examples/clock.glb' }), 'thumbnails/clock.webp')
  assert.equal(thumbnailPathFor('examples/loft-bed-furnished.glb'), 'thumbnails/loft-bed-furnished.webp')
  assert.equal(thumbnailPathFor({ path: 'examples/clock.glb', thumbnail: 'custom/a.png' }), 'custom/a.png')
  assert.equal(thumbnailPathFor({}), null)
})

test('createLibraryIndex classifies, filters and paginates catalog.saved', () => {
  const lib = createLibraryIndex(catalog)
  assert.equal(lib.items.length, catalog.saved.length)
  assert.ok(lib.categories.includes('Kitchen'))
  assert.ok(lib.sectionsFor('Kitchen').includes('Coffee equipment'))

  const coffee = lib.filter({ category: 'Kitchen', subcategory: 'Coffee equipment' })
  assert.ok(coffee.length >= 4)
  assert.ok(coffee.every(item => item.group === 'Kitchen' && item.section === 'Coffee equipment'))

  const clocks = lib.filter({ query: 'walnut clock' })
  assert.equal(clocks.length, 1)
  assert.equal(clocks[0].entry.name, 'Walnut clock')

  const page = lib.paginate(lib.items, 1, DEFAULT_PAGE_SIZE)
  assert.equal(page.page, 1)
  assert.equal(page.total, catalog.saved.length)
})

test('filtering 1,000+ synthetic models completes well under 100 ms', () => {
  const synthetic = Array.from({ length: 1200 }, (_, i) => {
    const base = catalog.saved[i % catalog.saved.length]
    return { ...base, name: `${base.name} #${i + 1}`, path: `examples/model-${i + 1}.glb` }
  })
  const lib = createLibraryIndex(synthetic)

  const t0 = performance.now()
  const filtered = lib.filter({ category: 'Kitchen', query: 'coffee' })
  const elapsed = performance.now() - t0
  assert.ok(filtered.length > 0)
  assert.ok(elapsed < 100, `expected < 100 ms, took ${elapsed.toFixed(2)} ms`)

  const p1 = lib.paginate(synthetic.map(e => lib.get(e)), 1, 100)
  assert.equal(p1.pages, 12)
  assert.equal(p1.items.length, 100)
  assert.equal(p1.start, 0)
  assert.equal(p1.end, 100)

  const target = synthetic[742]
  assert.equal(lib.pageOf(lib.items, target, 100), 8)
})

test('computeCameraFrame produces finite framing for tall, flat, ceiling and standard models', () => {
  const cases = [
    ['clock', {}, new T.Box3(new T.Vector3(-.16, -.16, -.02), new T.Vector3(.16, .16, .02))],
    ['lamp', { style: 'pendant' }, new T.Box3(new T.Vector3(-.1, 0, -.1), new T.Vector3(.1, 1.5, .1))],
    ['cofferedCeiling', {}, new T.Box3(new T.Vector3(-1, 2.4, -1), new T.Vector3(1, 2.7, 1))],
    ['coaster', {}, new T.Box3(new T.Vector3(-.05, 0, -.05), new T.Vector3(.05, .005, .05))]
  ]
  for (const [kind, params, box] of cases) {
    const { target, position, distance } = computeCameraFrame(box, kind, params, 1)
    assert.ok(Number.isFinite(distance) && distance > 0, kind)
    assert.ok(target.toArray().every(Number.isFinite), kind)
    assert.ok(position.toArray().every(Number.isFinite), kind)
    if (kind === 'cofferedCeiling') assert.ok(position.y < target.y, 'ceiling viewed from below')
  }
})

test('disposeObject disposes geometries, materials and owned textures while keeping shared textures', () => {
  const disposed = []
  const keep = Object.assign(new T.Texture(), { dispose: () => disposed.push('keep') })
  const owned = Object.assign(new T.Texture(), { dispose: () => disposed.push('owned') })
  const geo = new T.BoxGeometry(1, 1, 1)
  geo.dispose = () => disposed.push('geo')
  const mat = new T.MeshStandardMaterial({ map: owned, envMap: keep })
  mat.dispose = () => disposed.push('mat')
  const group = new T.Group()
  group.add(new T.Mesh(geo, mat))

  disposeObject(group, { keepTextures: new Set([keep]) })
  assert.deepEqual(disposed.sort(), ['geo', 'mat', 'owned'])
})
