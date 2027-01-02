import test from 'node:test'
import assert from 'node:assert/strict'
import { waveFile } from '../site/audio-file.js'

test('WAV has the rendered duration, rate and interleaved channels, even at full scale', async () => {
  const sides = [[-1.2, 0, .5], [1.2, -.5, .25]]
  const file = waveFile({ numberOfChannels: 2, sampleRate: 24000, length: 3, getChannelData: c => sides[c] })
  const bytes = Buffer.from(await file.arrayBuffer())
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8)
  assert.equal(bytes.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(bytes.readUInt16LE(22), 2)
  assert.equal(bytes.readUInt32LE(24), 24000)
  assert.equal(bytes.readUInt32LE(28), 96000)
  assert.equal(bytes.readUInt16LE(34), 16)
  assert.equal(bytes.toString('ascii', 36, 40), 'data')
  assert.equal(bytes.readUInt32LE(40), 12)
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => bytes.readInt16LE(44 + 2 * i)), [-32768, 32767, 0, -16384, 16384, 8192])
})
