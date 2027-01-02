import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { voiceRecipe } from '../src/voice-shape.js'
import { voices, voiceTake } from '../src/voices.js'

const root = new URL('../', import.meta.url)
const files = voices.flatMap(v => v.takes.map(t => t.file))

test('Swedish dialogue has fixed IDs, transcripts, recipes and intact audio frames', () => {
  const sources = new Set(), hashes = new Set()
  assert.equal(voices.length, 10)
  assert.equal(files.length, 80)
  assert.deepEqual(voices.find(v => v.id === 'sv-host').takes.slice(16, 19).map(t => t.id), ['bye', 'thanks', 'cheers'])
  for (const guest of voices.filter(v => /^sv-[fm][1-4]$/.test(v.id))) {
    assert.deepEqual(guest.takes.slice(0, 4).map(t => t.id), ['hi', 'hello', 'welcome', 'cheers'])
    for (const take of guest.takes.slice(4)) {
      assert.ok(Math.abs(take.lufs + 19) <= 2 && take.peakDbtp <= -1, take.file)
    }
  }
  for (const id of ['cry', 'scream']) {
    const take = voiceTake('sv-m5', id)
    assert.ok(Math.abs(take.lufs + 19) <= 2 && take.peakDbtp <= -1, take.file)
  }
  assert.equal(voices.flatMap(v => v.takes).reduce((sum, take) => sum + take.bytes, 0), 1200592)
  assert.deepEqual(voices.find(v => v.id === 'sv-m5').takes.map(t => t.id),
    ['cheers', 'ask', 'like', 'try', 'hi', 'bye', 'thanks', 'laugh', 'ouch', 'cry', 'scream'])
  assert.deepEqual(readdirSync(new URL('src/', root)).filter(f => /^sv-.*\.mp3$/.test(f)).sort(), files.slice().sort())
  for (const voice of voices) {
    assert.equal(voice.language, 'sv-SE')
    assert.ok(voice.settings)
    assert.deepEqual(voiceRecipe(voice.settings), { pitch: 0, size: 1, pace: 1, warmth: 0, strength: 0, room: 0 })
    assert.ok(voice.description && voice.recipe.source && voice.licence)
    sources.add(voice.recipe.source)
    for (const take of voice.takes) {
      assert.equal(voiceTake(voice.id, take.id), take)
      assert.ok(take.text.trim())
      assert.match(take.file, /^sv-[a-z0-9]+-[a-z]+\.mp3$/)
      const bytes = readFileSync(new URL('src/' + take.file, root))
      assert.equal(bytes.length, take.bytes)
      assert.equal(createHash('sha256').update(bytes).digest('hex'), take.sha256)
      hashes.add(take.sha256)
      // Skip the ID3v2 tag. MPEG-2 Layer III, 64 kb/s, 24 kHz, mono.
      assert.equal(bytes.toString('ascii', 0, 3), 'ID3')
      const at = 10 + bytes.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0)
      assert.equal(bytes.readUInt16BE(at) & 0xfffe, 0xfff2, take.file)
      assert.equal(bytes[at + 2] & 0xfc, 0x84, take.file)
      assert.equal(bytes[at + 3] >> 6, 3, take.file)
      assert.ok(take.lufs > -24 && take.lufs < -16 && take.peakDbtp < 1)
    }
  }
  assert.equal(sources.size, 2)
  assert.equal(hashes.size, files.length)
  assert.throws(() => voiceTake('toString', 'hello'), RangeError)
  assert.throws(() => voiceTake('sv-f1', '../anything'), RangeError)
})

test('each voice can travel alone and unrelated modules carry no speech', () => {
  const modules = JSON.parse(execFileSync(process.execPath, ['tools/sync.js', 'modules'], { cwd: root }))
  assert.deepEqual(modules.voices.sort(), ['voices.js', ...files].sort())
  for (const voice of voices) {
    assert.deepEqual(modules[voice.module].sort(), ['voices.js', ...voice.takes.map(t => t.file)].sort())
  }
  for (const name of ['human', 'people', 'mannequin']) {
    assert.ok(!modules[name].some(file => file.endsWith('.mp3')))
  }
})
