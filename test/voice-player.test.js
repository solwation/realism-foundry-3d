import test from 'node:test'
import assert from 'node:assert/strict'
import { drain } from '../src/steps.js'
import { shapeVoice, shapeVoiceSteps, voiceRecipe, voiceRoom, voiceSettings } from '../src/voice-shape.js'
import { createVoicePlayer } from '../src/voice-player.js'

const rate = 24000, TAU = Math.PI * 2

// A made-up speaker: pulses through two resonances, with a hiss in the middle.
function vowel({ pitch = 120, tones = [700, 1700], seconds = .6, hiss = true } = {}) {
  const out = new Float32Array(rate * seconds), state = tones.map(hz => ({ c: 2 * Math.exp(-Math.PI * 90 / rate) * Math.cos(TAU * hz / rate), d: -Math.exp(-TAU * 90 / rate), a: 0, b: 0 }))
  let phase = 0, seed = 3
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length, breath = hiss && t > .44 && t < .56
    phase += pitch / rate
    const pulse = phase >= 1 ? 1 : 0
    phase -= pulse
    seed = seed * 48271 % 2147483647
    for (const s of state) { const y = (breath ? 0 : pulse * .05) + s.c * s.a + s.d * s.b; s.b = s.a; s.a = y; out[i] += y }
    if (breath) out[i] = (seed / 1073741823.5 - 1) * .05
  }
  return out
}
/** How strong one frequency is in the middle of the first half. */
function at(samples, hz, n = Math.min(4800, samples.length >> 2)) {
  let re = 0, im = 0
  const from = Math.floor(samples.length * .1)
  for (let i = 0; i < n; i++) { const w = .5 - .5 * Math.cos(TAU * i / n), x = samples[from + i] * w; re += x * Math.cos(TAU * hz * i / rate); im += x * Math.sin(TAU * hz * i / rate) }
  return Math.hypot(re, im) / n
}
const strongest = (samples, from, to, step) => { let best = 0, hz = 0; for (let f = from; f <= to; f += step) { const v = at(samples, f); if (v > best) { best = v; hz = f } } return hz }
/** The voice's pitch, from how like itself it is a pulse later. */
function pitchOf(samples) {
  const from = Math.floor(samples.length * .1), score = []
  let best = 0
  for (let lag = 40; lag < 400; lag++) {
    let both = 0, here = 0, there = 0
    for (let i = from; i < from + 1500; i++) { both += samples[i] * samples[i + lag]; here += samples[i] ** 2; there += samples[i + lag] ** 2 }
    score[lag] = both / Math.sqrt(here * there); best = Math.max(best, score[lag])
  }
  const lag = score.findIndex((s, i) => s > best * .95 && s >= score[i - 1] && s >= score[i + 1])
  return rate / lag
}
/** The resonance as the centre of what sounds between two frequencies. */
function resonance(samples, pitch, from, to) {
  let sum = 0, weight = 0
  for (let hz = pitch * Math.ceil(from / pitch); hz < to; hz += pitch) { const v = at(samples, hz) ** 2; sum += v * hz; weight += v }
  return sum / weight
}
const loud = samples => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
const near = (value, expected, share, what) => assert.ok(Math.abs(value / expected - 1) < share, `${what}: ${value}, expected ${expected}`)

test('a take is untouched until something is asked of it', () => {
  const take = vowel(), same = take.slice()
  assert.equal(shapeVoice(take, rate), take)
  assert.equal(shapeVoice(take, rate, { room: .5 }), take)
  // The smallest change gives nearly the same samples: the pieces add up to the recording.
  const next = shapeVoice(take, rate, { pitch: 1e-9 })
  assert.deepEqual(take, same)
  let off = 0
  for (let i = 0; i < take.length; i++) off = Math.max(off, Math.abs(next[i] - take[i]))
  assert.ok(off < .001, 'off by ' + off)
})

test('pitch, size and pace each leave the others alone', () => {
  const take = vowel(), pitch = pitchOf(take), first = resonance(take, 120, 400, 1100)
  near(pitch, 120, .01, 'the made-up speaker')
  for (const [settings, height, throat, length] of [
    [{ pitch: 5 }, 2 ** (5 / 12), 1, 1], [{ pitch: -5 }, 2 ** (-5 / 12), 1, 1],
    [{ size: 1.2 }, 1, 1 / 1.2, 1], [{ size: .85 }, 1, 1 / .85, 1],
    [{ pace: 1.5 }, 1, 1, 1 / 1.5], [{ pace: .7 }, 1, 1, 1 / .7],
    [{ pitch: 3, size: 1.15, pace: 1.3 }, 2 ** (3 / 12), 1 / 1.15, 1 / 1.3]
  ]) {
    const name = JSON.stringify(settings), made = shapeVoice(take, rate, settings)
    near(made.length, take.length * length, .001, name + ' length')
    const now = pitchOf(made)
    near(now, pitch * height, .03, name + ' pitch')
    near(resonance(made, now, 400 * throat, 1100 * throat), first * throat, .07, name + ' throat')
    near(loud(made), loud(take), .02, name + ' loudness')
  }
})

test('warmth and strength change the colour and the loudness, and no peak is cut off', () => {
  const take = vowel({ hiss: false }), share = x => at(x, 120) / at(x, 1680)
  assert.ok(share(shapeVoice(take, rate, { warmth: 1 })) > share(take) * 1.3)
  assert.ok(share(shapeVoice(take, rate, { warmth: -1 })) < share(take) / 1.3)
  const raised = shapeVoice(take, rate, { strength: 1 }), low = shapeVoice(take, rate, { strength: -1 })
  assert.ok(loud(raised) > loud(take) * 1.9 && loud(low) < loud(take) / 1.9)
  assert.ok(share(raised) < share(take) && share(low) > share(take))
  const top = Math.max(...take.map(Math.abs)), full = take.map(x => x * .95 / top)
  const most = Math.max(...shapeVoice(full, rate, { strength: 1, warmth: 1 }).map(Math.abs))
  assert.ok(most <= .951 && most > .7, 'peak ' + most)
})

test('every limit works, on silence, on a click and on one sample too', () => {
  const click = new Float32Array(900)
  click[450] = 1
  for (const take of [vowel({ seconds: .2 }), vowel({ pitch: 560, tones: [1100, 2600], seconds: .2 }), new Float32Array(3000), click, new Float32Array(1), new Float32Array()]) {
    for (const [name, { min, max }] of Object.entries(voiceSettings)) for (const value of [min, max]) {
      const made = shapeVoice(take, rate, { [name]: value })
      assert.ok(made.every(Number.isFinite) && made.every(x => Math.abs(x) <= 1), name + ' ' + value)
    }
  }
  assert.throws(() => voiceRecipe({ tone: 1 }), /Unknown voice setting: tone/)
  for (const bad of [{ pitch: 9 }, { size: 0 }, { pace: '1' }, { room: NaN }, { warmth: -2 }]) assert.throws(() => voiceRecipe(bad), /must be from/)
})

test('the work pauses when asked to and comes to the same end', () => {
  const take = vowel(), settings = { pitch: 2, pace: 1.1, warmth: .4 }, steps = shapeVoiceSteps(take, rate, settings, () => true)
  let pauses = 0
  for (;;) { const { done, value } = steps.next(); if (done) { assert.deepEqual(value, shapeVoice(take, rate, settings)); break } pauses++ }
  assert.ok(pauses > 100)
  assert.deepEqual(drain(shapeVoiceSteps(take, rate, settings)), shapeVoice(take, rate, settings))
})

test('a room is none, or the same each time, longer the larger it is', () => {
  assert.equal(voiceRoom(rate, 0), null)
  const small = voiceRoom(rate, .2), large = voiceRoom(rate, 1)
  assert.deepEqual(small, voiceRoom(rate, .2))
  assert.ok(large.seconds > small.seconds * 2 && large.level > small.level)
  for (const { sides } of [small, large]) {
    for (const side of sides) near(loud(side) ** 2 * side.length, 1, .001, 'energy')
    assert.notDeepEqual(sides[0], sides[1])
    assert.ok(loud(sides[0].slice(-100)) < loud(sides[0].slice(200, 1200)) / 50)
  }
})

// What the player asks of Web Audio. ci/shaders.js runs it in a browser's own.
function stage() {
  const made = []
  const param = value => ({ value, setTargetAtTime(v) { this.value = v }, setValueAtTime(v) { this.value = v }, linearRampToValueAtTime(v) { this.value = v } })
  const node = (kind, more = {}) => { const n = { kind, to: [], connect(next) { n.to.push(next) }, disconnect() { n.to = []; n.cleared = true }, ...more }; made.push(n); return n }
  const context = {
    sampleRate: rate, currentTime: 0, state: 'running', destination: { kind: 'out' }, decoded: 0,
    createBuffer: (count, length, sampleRate) => { const data = Array.from({ length: count }, () => new Float32Array(length)); return { numberOfChannels: count, length, sampleRate, duration: length / sampleRate, getChannelData: c => data[c], copyToChannel: (from, c) => data[c].set(from) } },
    createBufferSource: () => node('source', { playbackRate: param(1), start() { this.started = true }, stop() { this.stopped = true } }),
    createGain: () => node('gain', { gain: param(1) }),
    createPanner: () => node('panner', { positionX: param(0), positionY: param(0), positionZ: param(0) }),
    createConvolver: () => node('convolver'),
    async decodeAudioData(bytes) { context.decoded++; if (!bytes.byteLength) throw Error('Not a recording'); return clip() }
  }
  const clip = (samples = vowel({ seconds: .2 })) => { const buffer = context.createBuffer(1, samples.length, rate); buffer.copyToChannel(samples, 0); return buffer }
  return { context, made, clip, of: kind => made.filter(n => n.kind === kind), left: () => made.filter(n => !n.cleared) }
}
const later = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms))

test('a buffer starts in the call itself, straight to the output, and the mouth follows the clock', async () => {
  const { context, clip, of, left } = stage(), player = createVoicePlayer(context), samples = new Float32Array(rate).fill(.1)
  samples.fill(0, rate / 2)
  context.currentTime = 5
  const take = clip(samples), turn = player.play(take, { rate: 2 })
  assert.equal(turn.state, 'playing')
  assert.equal(of('source')[0].buffer, take)
  assert.equal(of('source')[0].playbackRate.value, 2)
  assert.deepEqual(of('source')[0].to[0].to, [context.destination])
  assert.ok(Math.abs(turn.speech() - .6) < 1e-6)
  // At twice the rate the second half, which is silent, begins after a quarter of a second.
  context.currentTime = 5.2
  assert.ok(turn.speech() > .5)
  context.currentTime = 5.26
  assert.equal(turn.speech(), 0)
  context.currentTime = 5.1
  context.state = 'suspended'
  assert.equal(turn.speech(), 0)
  of('source')[0].onended()
  assert.equal(await turn.ended, 'ended')
  assert.equal(turn.speech(), 0)
  assert.equal(player.size, 0)
  assert.deepEqual(left(), [])
})

test('a clip is loaded, changed, placed and moved', async () => {
  const { context, of } = stage(), asked = [], bus = { kind: 'bus' }
  const player = createVoicePlayer(context, { output: bus, load: async url => { asked.push(url); return new ArrayBuffer(8) }, space: { refDistance: 2 } })
  const turn = player.play('hi.mp3', { pace: 1.25, position: { x: 1, y: 2, z: 3 } })
  assert.equal(turn.state, 'loading')
  assert.equal(player.size, 1)
  turn.move({ x: 4, y: 5, z: 6 })
  while (turn.state === 'loading') await later()
  const [pan] = of('panner')
  assert.deepEqual([pan.positionX.value, pan.positionY.value, pan.positionZ.value, pan.refDistance, pan.panningModel], [4, 5, 6, 2, 'HRTF'])
  assert.deepEqual(pan.to, [bus])
  assert.equal(of('source')[0].buffer.length, Math.round(rate * .2 / 1.25))
  turn.move({ x: 7, y: 5, z: 6 })
  assert.equal(pan.positionX.value, 7)
  assert.deepEqual(asked, ['hi.mp3'])
  // Made ready beforehand it starts at once, and nothing is fetched again.
  const ready = await player.prepare('hi.mp3', { size: 1.1 })
  assert.equal(player.play(ready).state, 'playing')
  assert.deepEqual(asked, ['hi.mp3', 'hi.mp3'])
  player.close()
})

test('a room answers from everywhere and rings on after the last word', async () => {
  const { context, clip, of, left } = stage(), player = createVoicePlayer(context)
  const turn = player.play(clip(), { room: .1, position: { x: 1, y: 0, z: 0 } }), [walls] = of('convolver')
  assert.equal(walls.normalize, false)
  assert.equal(walls.to[0].to[0], context.destination)
  of('source')[0].onended()
  assert.equal(await turn.ended, 'ended')
  assert.ok(left().length)
  assert.equal(player.size, 0)
  // Stopping the player ends that too.
  player.stop()
  await later(120)
  assert.deepEqual(left(), [])
  const other = player.play(clip(), { room: .1 })
  of('source')[1].onended()
  await other.ended
  await later(700)
  assert.deepEqual(left(), [])
})

test('a turn can be stopped while it loads and while it plays', async () => {
  const { context, clip, of, left } = stage(), signals = []
  let answer
  const player = createVoicePlayer(context, { load: (_, signal) => { signals.push(signal); return new Promise(resolve => { answer = resolve }) } })
  const loading = player.play('a.mp3')
  loading.stop()
  assert.equal(await loading.ended, 'stopped')
  assert.ok(signals[0].aborted)
  answer(new ArrayBuffer(8))
  await later(5)
  assert.equal(of('source').length, 0)
  const abort = new AbortController(), playing = player.play(clip(), { signal: abort.signal })
  abort.abort()
  assert.equal(playing.state, 'stopped')
  assert.ok(of('source')[0].stopped)
  assert.equal(of('gain')[0].gain.value, 0)
  // Its own end comes afterwards and changes nothing.
  of('source')[0].onended()
  assert.equal(await playing.ended, 'stopped')
  await later(120)
  assert.deepEqual(left(), [])
  assert.equal(player.play(clip(), { signal: abort.signal }).state, 'stopped')
  // A context that stands still is cleared without a fade.
  const still = player.play(clip())
  context.state = 'suspended'
  still.stop()
  assert.deepEqual(left(), [])
})

test('only so many speak at once', async () => {
  const { context, clip } = stage(), player = createVoicePlayer(context, { limit: 2 })
  const first = player.play(clip()), second = player.play(clip()), third = player.play(clip())
  assert.equal(await third.ended, 'refused')
  assert.equal(player.size, 2)
  const fourth = player.play(clip(), { replace: true })
  assert.deepEqual([first, second, third, fourth].map(t => t.state), ['stopped', 'playing', 'refused', 'playing'])
  player.close()
  assert.deepEqual([second, fourth].map(t => t.state), ['stopped', 'stopped'])
  assert.equal(player.play(clip(), { replace: true }).state, 'refused')
  assert.throws(() => createVoicePlayer(context, { limit: 0 }), /limit/)
  assert.throws(() => createVoicePlayer(context).play(clip(), { rate: 3 }), /rate/)
  assert.throws(() => createVoicePlayer(context).play(clip(), { volume: 3 }), /Unknown voice setting/)
})

test('a clip that is missing, broken or cannot start fails quietly and leaves nothing', async () => {
  const { context, clip, left } = stage(), broken = createVoicePlayer(context, { load: async url => { if (url === 'none') throw Error('404'); return new ArrayBuffer(0) } })
  for (const [url, message] of [['none', '404'], ['bad', 'Not a recording']]) {
    const turn = broken.play(url)
    assert.equal(await turn.ended, 'failed')
    assert.equal(turn.error.message, message)
    turn.stop()
    assert.equal(turn.state, 'failed')
  }
  const source = context.createBufferSource
  context.createBufferSource = () => Object.assign(source(), { start() { throw Error('Closed') } })
  const turn = broken.play(clip(), { position: { x: 0, y: 0, z: -1 } })
  assert.equal(await turn.ended, 'failed')
  await later(120)
  assert.equal(broken.size, 0)
  assert.deepEqual(left(), [])
  await assert.rejects(broken.prepare('none'), /404/)
})
