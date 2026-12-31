import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeThumbnailHash, planThumbnails } from '../tools/thumbnails.js'

test('computeThumbnailHash is deterministic and changes with bytes, options or salt', () => {
  const entry = { kind: 'clock', path: 'examples/clock.glb', options: { diameter: 0.32 } }
  const a = computeThumbnailHash(Buffer.from('glb-bytes'), entry, 'salt-1')
  const b = computeThumbnailHash(Buffer.from('glb-bytes'), entry, 'salt-1')
  assert.equal(a, b)
  assert.notEqual(a, computeThumbnailHash(Buffer.from('glb-bytes-2'), entry, 'salt-1'))
  assert.notEqual(a, computeThumbnailHash(Buffer.from('glb-bytes'), { ...entry, options: { diameter: 0.4 } }, 'salt-1'))
  assert.notEqual(a, computeThumbnailHash(Buffer.from('glb-bytes'), entry, 'salt-2'))
})

test('planThumbnails skips unchanged models and regenerates modified, missing or forced entries', () => {
  const dir = mkdtempSync(join(tmpdir(), 'foundry-thumbs-'))
  try {
    mkdirSync(join(dir, 'examples'), { recursive: true })
    mkdirSync(join(dir, 'thumbnails'), { recursive: true })
    writeFileSync(join(dir, 'examples/a.glb'), 'A1')
    writeFileSync(join(dir, 'examples/b.glb'), 'B1')
    writeFileSync(join(dir, 'thumbnails/a.webp'), 'webp-a')
    writeFileSync(join(dir, 'thumbnails/b.webp'), 'webp-b')

    const saved = [
      { name: 'A', kind: 'clock', path: 'examples/a.glb', options: {} },
      { name: 'B', kind: 'mug', path: 'examples/b.glb', options: {} }
    ]

    const first = planThumbnails(saved, { rootDir: dir, manifest: null, salt: 'v1' })
    assert.equal(first.toGenerate.length, 2)
    assert.equal(first.upToDate.length, 0)

    const manifest = { schemaVersion: 1, entries: first.nextEntries }
    const second = planThumbnails(saved, { rootDir: dir, manifest, salt: 'v1' })
    assert.equal(second.toGenerate.length, 0)
    assert.equal(second.upToDate.length, 2)

    // Mutate only b.glb -> only b is regenerated.
    writeFileSync(join(dir, 'examples/b.glb'), 'B2')
    const third = planThumbnails(saved, { rootDir: dir, manifest, salt: 'v1' })
    assert.deepEqual(third.toGenerate.map(x => x.entry.path), ['examples/b.glb'])
    assert.deepEqual(third.upToDate.map(x => x.entry.path), ['examples/a.glb'])

    // --force regenerates everything.
    const forced = planThumbnails(saved, { rootDir: dir, manifest, salt: 'v1', force: true })
    assert.equal(forced.toGenerate.length, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('thumbnails manifest and committed WebP files are structurally valid', () => {
  const rootDir = join(import.meta.dirname, '..')
  const manifest = JSON.parse(readFileSync(join(rootDir, 'thumbnails/manifest.json'), 'utf8'))
  assert.equal(manifest.schemaVersion, 1)
  assert.ok(manifest.settings && manifest.settings.size > 0)
  const entries = Object.entries(manifest.entries ?? {})
  assert.ok(entries.length > 0, 'manifest must contain thumbnail entries')
  for (const [glbPath, meta] of entries) {
    assert.ok(typeof meta.thumbnail === 'string' && meta.thumbnail.endsWith('.webp'), glbPath)
    assert.match(meta.hash, /^[a-f0-9]{32}$/, glbPath)
    const file = join(rootDir, meta.thumbnail)
    assert.ok(existsSync(file), 'missing thumbnail file: ' + meta.thumbnail)
    assert.ok(statSync(file).size > 0, 'empty thumbnail file: ' + meta.thumbnail)
  }
})
