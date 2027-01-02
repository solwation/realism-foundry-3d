import test from 'node:test'
import assert from 'node:assert/strict'
import { shorts } from '../src/short-sounds.js'
import { doorShut, sound, soundRecipe, sounds, soundSheet, soundSheetSteps, soundSteps } from '../src/sounds.js'

const kinds = Object.keys(sounds), loud = samples => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
const every = kind => Object.entries(sounds[kind].settings)
/** How bright it is: the second difference grows with the square of the frequency. */
function bright(samples) {
  let bend = 0, all = 0
  for (let i = 2; i < samples.length; i++) { bend += (samples[i] - 2 * samples[i - 1] + samples[i - 2]) ** 2; all += samples[i] ** 2 }
  return bend / all
}

// Regression references for the bar at seed 7: the length, how loud each tenth is, and seven samples.
const before = {
  pour: { length: 90240, tenths: [0.0616726, 0.0688149, 0.0535336, 0.0781747, 0.0578186, 0.0551307, 0.0399259, 0.050841, 0.0458516, 0.0407086], seven: [0.0054967, 0.0120974, -0.2460715, 0.0222276, -0.0023544, 0.175384, 0.0425982] },
  tap: { length: 90240, tenths: [0.0332432, 0.0359937, 0.0335849, 0.0347472, 0.0315076, 0.032081, 0.0301176, 0.031119, 0.0275741, 0.0308468], seven: [0.0196268, -0.012644, -0.0073005, 0.0193877, -0.0328977, -0.01341, -0.0094895] },
  fizz: { length: 86400, tenths: [0.0035446, 0.0034031, 0.0031412, 0.0027099, 0.0024313, 0.0021939, 0.0020266, 0.0017707, 0.0015676, 0.0006054], seven: [0.0060981, -0.0037867, -0.0050435, 0.0002949, -0.0009401, 0.0001105, -0.0006013] },
  rinse: { length: 18000, tenths: [0.0162014, 0.0204267, 0.0190646, 0.0181163, 0.0188137, 0.0174441, 0.0206072, 0.0183708, 0.0104919, 0.0022356], seven: [0.0097605, -0.0349145, 0.0047488, -0.0107526, -0.0549487, -0.016289, 0.0003501] },
  murmur: { length: 312000, tenths: [0.0549885, 0.0583099, 0.0474532, 0.0550647, 0.0544648, 0.0637114, 0.0719324, 0.0811516, 0.0644288, 0.0620692], seven: [-0.0373054, 0.0600823, 0.0593897, -0.0205931, 0.0141056, -0.0529937, 0.0577501] },
  glasses: { length: 447600, tenths: [0.0043108, 0.0007695, 0, 0, 0.014012, 0, 0, 0.0058679, 0, 0], seven: [0, 0, 0, 0, 0, -0.0012303, 0] },
  weather: { length: 276000, tenths: [0.0279686, 0.0264094, 0.026023, 0.02515, 0.024727, 0.0258671, 0.0231834, 0.0270114, 0.0239488, 0.0251734], seven: [-0.0151446, -0.0209727, 0.0481312, -0.0268349, -0.0181423, 0.0343757, 0.0007985] },
  sheet: { length: 619680, tenths: [0.0286084, 0.0222551, 0.0224939, 0.0178044, 0.0260595, 0.0247624, 0.0279103, 0.0380968, 0.0369054, 0.0274477], seven: [0.0684222, -0.0343395, 0, -0.0381285, 0, -0.0313781, -0.0084593] }
}
const taken = { pour: ['pour', { vessel: 'bottle', seconds: 2.5 }], tap: ['pour', { vessel: 'tap', seconds: 2.5, fizz: false }], fizz: ['fizz'], rinse: ['rinse'], murmur: ['murmur'], glasses: ['glasses'], weather: ['weather', { rain: .6, wind: .5 }] }
const bar = [['step', 4], ['glass', 2], ['vessel', 2], ['lever-open'], ['lever-close'], ['cap-pop', 2], ['tab-hiss', 2], ['creak', 2], ['door', 2], ['fridge-open', 2], ['fridge-shut', 2], ['lift-bottle', 2], ['lift-can', 2], ['clink', 3], ['stopper', 2], ['ice', 3], ['cork'], ['sigh'], ['shake', 3], ['spoon', 3], ['bell'], ['woof', 3], ['tick', 2], ['grind'], ['espresso'], ['milk-steam']]
const marks = samples => ({
  length: samples.length,
  tenths: Array.from({ length: 10 }, (_, i) => loud(samples.subarray(Math.floor(samples.length * i / 10), Math.floor(samples.length * (i + 1) / 10)))),
  seven: Array.from({ length: 7 }, (_, i) => samples[Math.floor(samples.length * (i + .5) / 7)])
})
// #546 changed the vessel in the first tenth, #498 and #482 revised openings in the second tenth, #500 glass and ice and #520 the stopper in the fifth,
// #545 both fridge movements in the third and fourth, #543 the bottle lift in the fourth, #522 the separate fizz, #504 the cork across the midpoint, #506 and #509 the sparkling wine and mixing tools in the sixth, #424 the barks in the seventh and #548 the coffee machine in the last four.
test('the bar keeps its original levels outside the revised drink sounds, coffee machine and dog barks', () => {
  for (const [name, was] of Object.entries(before)) {
    const now = marks(name === 'sheet' ? soundSheet(bar, 7).samples : sound(...taken[name], ...taken[name].length < 2 ? [{}] : [], 7).channels.at(-1))
    assert.equal(now.length, was.length, name)
    for (const part of ['tenths', 'seven']) now[part].forEach((x, i) => assert.ok(Math.abs(x - was[part][i]) < 2e-6, `${name} ${part} ${i}: ${x}, was ${was[part][i]}`))
  }
})

test('a bottle opens with a hollow pop and the air outlasts the metal ring', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('cap-pop', {}, seed)
    assert.equal(x.length, .24 * rate)
    assert.ok(loud(x.subarray(0, .005 * rate)) > .02)
    assert.ok(band(x, rate, .015, 500, 1300) > .00003)
    assert.ok(band(x, rate, .055, 3600, 8500) > band(x, rate, .055, 2500, 3400))
    assert.equal(loud(x.subarray(.21 * rate)), 0)
  }
})

test('the tab snaps after the seal gives and before the finger presses it flat', () => {
  const times = []
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('tab-hiss', {}, seed)
    const level = (ms, width) => loud(x.subarray(ms * rate / 1000, (ms + width) * rate / 1000))
    let snap = 80
    for (let t = 85; t < 175; t += 5) if (level(t, 5) > level(snap, 5)) snap = t
    assert.ok(level(0, 20) > .05 && level(snap, 5) > 3 * level(75, 20))
    assert.ok(snap >= 100 && snap <= 160)
    assert.equal(level(310, 10), 0)
    times.push(snap)
  }
  assert.ok(Math.max(...times) - Math.min(...times) >= 30)
})

test('every sound is heard, never clips and is the same again for a seed', () => {
  for (const kind of kinds) {
    const { channels, rate, loop } = sound(kind), again = sound(kind), other = sound(kind, {}, 2)
    assert.equal(rate, sounds[kind].rate)
    for (const [c, samples] of channels.entries()) {
      assert.ok(samples.every(Number.isFinite), kind)
      const peak = samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0)
      assert.ok(peak > .01 && peak < 1, `${kind} peaks at ${peak}`)
      assert.deepEqual(samples, again.channels[c], kind)
      assert.notDeepEqual(samples, other.channels[c], kind)
    }
    assert.equal(!!loop, !!sounds[kind].loops, kind)
    if (loop) assert.ok(loop[0] >= 0 && loop[1] > loop[0] && loop[1] * rate <= channels[0].length + .5, kind)
    // What does not loop begins and ends in silence.
    else assert.ok(Math.abs(channels[0][0]) < .02 && Math.abs(channels[0].at(-1)) < .001, `${kind} is cut off`)
    if (sounds[kind].length) assert.ok(Math.abs(channels[0].length / rate - sounds[kind].length) < 1 / rate, kind)
  }
})

test('a loop has no seam', () => {
  for (const [kind, options] of [['murmur'], ['weather', { rain: 0, wind: 1 }], ['pour', { fizz: false }]]) {
    const { channels, rate, loop } = sound(kind, options), from = Math.round(loop[0] * rate), to = Math.round(loop[1] * rate)
    for (const samples of channels) {
      let steepest = 0
      for (let i = from + 1; i < to; i++) steepest = Math.max(steepest, Math.abs(samples[i] - samples[i - 1]))
      assert.ok(Math.abs(samples[from] - samples[to - 1]) <= steepest, kind)
    }
  }
})

test('every setting works from end to end and changes the sound', () => {
  for (const kind of kinds) for (const [name, { min, max, choices, default: usual }] of every(kind)) {
    // The street door has fixed timing. Exercise travel on a moving panel.
    const options = kind === 'door' && name === 'travelSeconds' ? { cue: 'slide' } : {}
    const same = sound(kind, options).channels[0]
    for (const value of choices ?? [min, max]) {
      const { channels: [samples] } = sound(kind, { ...options, [name]: value })
      assert.ok(samples.every(Number.isFinite), `${kind} ${name} ${value}`)
      assert.ok(samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0) < 1, `${kind} ${name} ${value} clips`)
      if (value !== usual) assert.notDeepEqual(samples, same, `${kind} ${name} ${value}`)
    }
  }
})

test('the settings do what they say', () => {
  const pour = options => sound('pour', options)
  assert.deepEqual(pour({ seconds: 5 }).loop.map(t => +t.toFixed(3)), [5.06, 6.26])
  const still = pour({ fizz: false }), fizzy = pour({ fizz: true })
  assert.ok(bright(fizzy.channels[0]) > 1.4 * bright(still.channels[0]))
  // The glugs of a bottle come and go. A tap runs evenly.
  const swing = ({ channels: [x] }) => { const parts = Array.from({ length: 40 }, (_, i) => loud(x.subarray(12000 + i * 1200, 13200 + i * 1200))); return Math.max(...parts) / Math.min(...parts) }
  assert.ok(swing(pour({ vessel: 'bottle', fizz: false })) > 1.5 * swing(still))
  const weather = (rain, wind) => loud(sound('weather', { rain, wind }).channels[0])
  assert.equal(weather(0, 0), 0)
  assert.ok(weather(1, 0) > 1.5 * weather(.25, 0) && weather(0, 1) > 3 * weather(0, .3))
  assert.ok(loud(sound('fizz', { amount: 2 }).channels[0]) > 1.6 * loud(sound('fizz').channels[0]))
  assert.equal(sound('murmur', { seconds: 10 }).channels[0].length, 120000)
  assert.equal(sound('grind', { seconds: 4 }).channels[0].length, 96000)
})

test('what is not known or out of bounds is refused', () => {
  for (const [kind, options] of [['toString'], ['quack'], ['pour', { vessel: 'bucket' }], ['pour', { seconds: 0 }], ['pour', { seconds: NaN }], ['pour', { seconds: '3' }], ['pour', { colour: 'red' }], ['murmur', { people: 2.5 }], ['step', { seconds: 1 }]]) {
    assert.throws(() => soundRecipe(kind, options), Error, kind + JSON.stringify(options))
  }
  assert.deepEqual(soundRecipe('pour', { seconds: 2 }), { vessel: 'tap', seconds: 2, fizz: true })
  for (const list of [[['murmur']], [['step', 0]], [['step', 1.5]], [['step'], ['step']]]) assert.throws(() => soundSheet(list), Error)
})

test('a sheet holds each take where it says, with silence between them', () => {
  const { samples, rate, shots } = soundSheet([['cork'], ['ice', 3], ['grind', 1, { seconds: 1 }]], 3)
  assert.deepEqual(Object.values(shots).map(takes => takes.length), [1, 3, 1])
  assert.equal(shots.grind[0][1], 1)
  for (const takes of Object.values(shots)) for (const [at, seconds] of takes) {
    const from = Math.round(at * rate), to = Math.round((at + seconds) * rate)
    assert.ok(loud(samples.subarray(from, to)) > .001)
    assert.ok(samples.subarray(to, to + Math.round(.03 * rate)).every(x => !x))
  }
  const [a, b] = shots.ice.map(([at, seconds]) => samples.slice(Math.round(at * rate), Math.round((at + seconds) * rate)))
  assert.notDeepEqual(a, b)
  // Every short sound fits in a sheet, and the door shuts within its own.
  assert.deepEqual(Object.keys(shorts).filter(kind => !sounds[kind]), [])
  assert.ok(doorShut < sounds.door.length)
})

test('the work can be spread over many short moments with the same result', () => {
  const run = steps => { let turns = 0; for (;;) { const { done, value } = steps.next(); if (done) return { turns, value }; turns++ } }
  for (const kind of ['pour', 'fizz', 'rinse', 'murmur', 'glasses', 'weather', 'grind', 'bird', 'kitchen', 'brew']) {
    const { turns, value } = run(soundSteps(kind, {}, 5, () => true))
    // At least once in some 8000 samples, and not at all unless asked to.
    assert.ok(turns >= (kind === 'glasses' ? 6 : value.channels[0].length / 8192), `${kind} pauses ${turns} times`)
    assert.deepEqual(value, sound(kind, {}, 5))
    assert.equal(run(soundSteps(kind, {}, 5)).turns, 0)
  }
  assert.ok(run(soundSheetSteps(bar, 1, () => true)).turns > 300)
})

test('surface steps stay soft and close to the original shoe contacts', () => {
  // Lunden 9f1a3d0, Chromium 161 OfflineAudioContext at 24 kHz. Mean RMS and
  // peak in the first 240 ms, seeds 1–16 for variation and 201–216 for noise.
  const reference = {
    wood: [.033857, .175536], hard: [.031252, .185881], grass: [.015117, .078168],
    gravel: [.019448, .126590], snow: [.013503, .105449], snowCold: [.014702, .104194],
    wet: [.030107, .214588], stair: [.045111, .216441], leaves: [.014208, .120672]
  }
  assert.deepEqual(sound('step'), sound('step', { surface: 'boards' }))
  assert.throws(() => sound('step', { surface: 'mud' }), /surface/)
  for (const [surface, [rms, peak]] of Object.entries(reference)) {
    let level = 0, highest = 0
    for (let seed = 1; seed <= 16; seed++) {
      const [x] = sound('step', { surface }, seed).channels
      level += loud(x) / 16
      highest += x.reduce((p, v) => Math.max(p, Math.abs(v)), 0) / 16
    }
    assert.ok(level > rms * .8 && level <= rms, surface)
    assert.ok(highest > peak * .75 && highest <= peak, surface)
  }
})

test('pony calls and movement retain their soft levels before host gain', () => {
  // Lunden 9f1a3d0, Chromium 161 OfflineAudioContext at 24 kHz with the
  // default pitch, mean RMS and peak for seeded noise and offsets 1–16.
  const reference = {
    snort: [.021080, .245228], nicker: [.012370, .096846], whinny: [.010238, .101452],
    step: [.076111, .452734], shuffle: [.026967, .194204], tear: [.012420, .119958]
  }
  for (const [kind, [rms, peak]] of Object.entries(reference)) {
    let level = 0, highest = 0
    for (let seed = 1; seed <= 16; seed++) {
      const [x] = sound('pony-' + kind, {}, seed).channels
      level += loud(x) / 16
      highest += x.reduce((p, v) => Math.max(p, Math.abs(v)), 0) / 16
    }
    assert.ok(level > rms * .75 && level <= rms, kind)
    assert.ok(highest > peak * .7 && highest <= peak, kind)
  }
})

test('a hoof on dirt has a brief, varying contact above the low thud', () => {
  for (const pitch of [.7, 1, 1.4]) {
    const peaks = []
    for (const seed of [1, 7, 13, 91]) {
      const { channels: [x], rate } = sound('pony-step', { pitch }, seed)
      const low = band(x, rate, 0, 25, 200), contact = band(x, rate, 0, 275, 1000)
      assert.ok(contact > low && low > contact / 6)
      assert.ok(band(x, rate, .04, 275, 1000) < contact / 10)
      let peak = 0, strongest = 0
      for (let hz = 275; hz <= 1000; hz += 25) {
        const power = band(x, rate, 0, hz, hz)
        if (power > strongest) { peak = hz; strongest = power }
      }
      assert.ok(peak >= 400 * pitch && peak <= 700 * pitch)
      // No single 25 Hz bin should dominate the knock. A little grit
      // continues into the second 40 ms as the hoof settles.
      assert.ok(strongest < contact / 3)
      assert.ok(band(x, rate, .04, 1400, 3200) > contact * .001)
      peaks.push(peak)
    }
    assert.ok(Math.max(...peaks) - Math.min(...peaks) >= 50)
  }
})

test('loose grit outlasts some hoof strikes on a walk', () => {
  const tails = Array.from({ length: 9 }, (_, i) => {
    const { channels: [x], rate } = sound('pony-step', {}, i + 1)
    return loud(x.subarray(Math.round(.09 * rate)))
  })
  assert.ok(Math.max(...tails) > .001 && Math.min(...tails) < .0001)
})

test('a pony snort holds one breath through the pulses and varies its release', () => {
  for (const pitch of [.7, 1, 1.4]) {
    const ends = []
    for (const seed of [1, 7, 13, 91]) {
      const { channels: [x], rate } = sound('pony-snort', { pitch }, seed)
      const frame = rate / 100
      const levels = Array.from({ length: 35 }, (_, i) => loud(x.subarray(i * frame, (i + 1) * frame)))
      const quiet = .05 * Math.max(...levels)
      let gap = 0
      for (const level of levels) {
        gap = level < quiet ? gap + 1 : 0
        assert.ok(gap < 4, 'air stops for 40 ms inside a snort')
      }
      ends.push(x.findLastIndex(v => Math.abs(v) > .0001) / rate)
    }
    assert.ok(Math.max(...ends) - Math.min(...ends) > .02)
  }
})

// Energy in a 40 ms window, sampled at the 25 Hz Fourier bins.
function band(x, rate, at, lo, hi) {
  const start = Math.round(at * rate), length = Math.round(rate * .04)
  let power = 0
  for (let hz = lo; hz <= hi; hz += 25) {
    let re = 0, im = 0
    for (let i = 0; i < length; i++) {
      const phase = 2 * Math.PI * hz * i / rate
      re += x[start + i] * Math.cos(phase)
      im += x[start + i] * Math.sin(phase)
    }
    power += re ** 2 + im ** 2
  }
  return power / length ** 2
}

test('a pony greeting carries a low voice between uneven chuffs', () => {
  for (const pitch of [.7, 1, 1.4]) {
    const ends = []
    for (const seed of [1, 7, 16, 42]) {
      const { channels: [x], rate } = sound('pony-nicker', { pitch }, seed)
      assert.equal(x.length, Math.round(.85 * rate))
      for (const at of [.09, .23, .36]) {
        assert.ok(band(x, rate, at, 25, 150) > band(x, rate, at, 250, 375))
      }
      for (let i = 1200; i < .55 * rate; i += 240) {
        assert.ok(loud(x.subarray(i, i + 240)) > .0005)
      }
      ends.push(x.findLastIndex(v => Math.abs(v) > .0001) / rate)
    }
    assert.ok(Math.max(...ends) - Math.min(...ends) > .03)
  }
})

test('a pony whinny has a high whistle and lower voice together, then releases the whistle', () => {
  // Compare energy at the two pitches within the same 40 ms of the call.
  for (const seed of [1, 7, 16]) {
    const { channels: [x], rate } = sound('pony-whinny', {}, seed)
    const high = band(x, rate, .48, 1700, 2300)
    assert.ok(high > .000001 && band(x, rate, .48, 325, 550) > .0000002)
    assert.ok(band(x, rate, .96, 1700, 2300) < high * .25)
    assert.equal(x.length, Math.round(1.1 * rate))
  }
})

test('a hedgehog breathes between sniffs without a row of bright taps', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { channels: [x], rate } = sound('hedgehog-snuffle', {}, seed)
    const frame = Math.round(.01 * rate), threshold = .05 * loud(x)
    let last = -1
    for (let i = 0; i < x.length; i += frame) {
      if (loud(x.subarray(i, i + frame)) <= threshold) continue
      // Only gaps inside the active part count. The end of the slot can be silent.
      if (last >= 0) assert.ok(i - last <= 4 * frame, 'a break longer than 30 ms')
      last = i
    }
    assert.ok(last > .35 * rate)
    assert.ok(bright(x) < .055)
  }
  // The next animal on the same sheet keeps its samples from before #432.
  const { samples, shots, rate } = soundSheet([['hedgehog-snuffle', 2], ['squirrel-chirp']], 7)
  const at = Math.round(shots['squirrel-chirp'][0][0] * rate) + 285
  const expected = [.00395722, .04234510, .04160148, .00285582]
  expected.forEach((v, i) => assert.ok(Math.abs(samples[at + i] - v) < 1e-6))
})

test('the bark builds as the jaw opens, then lets go at different times', () => {
  const ends = []
  for (const pitch of [.7, 1, 1.4]) {
    let level = 0
    for (let seed = 1; seed <= 16; seed++) {
      const { channels: [x], rate } = sound('woof', { pitch }, seed)
      assert.equal(x.length, .3 * rate)
      const energy = x.reduce((sum, v) => sum + v * v, 0)
      let sum = 0, i = 0
      while (sum < .05 * energy) sum += x[i++] ** 2
      assert.ok(i / rate > .02 && i / rate < .05)
      while (sum < .95 * energy) sum += x[i++] ** 2
      assert.ok(i / rate < .18)
      if (pitch === 1) ends.push(i / rate)
      level += loud(x) / 16
    }
    assert.ok(level > .025 && level < .04)
  }
  assert.ok(Math.max(...ends) - Math.min(...ends) > .035)
})

test('cat calls keep their timing and stay below the mean levels of the original renders', () => {
  // RMS and peak before the host mix, Chromium 161 at 24 kHz, seeds 1–16.
  const limits = {
    meow: { ordinary: [.03115, .18445], kitten: [.01583, .12704], rasp: [.04804, .28079], trill: [.00991, .06939] },
    purr: { ordinary: [.03447, .25955], kitten: [.02619, .21244], rasp: [.06512, .52956], trill: [.03470, .25955] },
    chatter: { default: [.02584, .44171] }, hiss: { default: [.05259, .53291] }
  }
  for (const [call, voices] of Object.entries(limits)) for (const [voice, [rms, peak]] of Object.entries(voices)) {
    let level = 0, top = 0
    for (let seed = 1; seed <= 16; seed++) {
      const [x] = sound('cat-' + call, voice === 'default' ? {} : { voice }, seed).channels
      level += loud(x)
      top += x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
      if (call === 'meow' && voice === 'kitten') assert.ok(x.subarray(12000).every(v => Math.abs(v) < .0001))
      if (call === 'purr') assert.ok(loud(x.subarray(22000, 26000)) > loud(x.subarray(15500, 19000)))
    }
    assert.ok(level / 16 > rms * .35 && level / 16 <= rms && top / 16 <= peak, call + ' ' + voice)
  }
})

test('the hoarse meow varies in level through the vowel', () => {
  // Adjacent 40 ms windows, 20 ms apart. Ignore quiet tails. This
  // full-band check is cheaper than the spectral comparison in #481.
  const changes = []
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('cat-meow', { voice: 'rasp' }, seed)
    const power = []
    for (let i = 0; i + rate / 25 <= x.length; i += rate / 50) power.push(loud(x.subarray(i, i + rate / 25)) ** 2)
    const floor = .08 * Math.max(...power)
    for (let i = 1; i < power.length; i++) {
      if (Math.min(power[i], power[i - 1]) > floor) changes.push(10 * Math.abs(Math.log10(power[i] / power[i - 1])))
    }
  }
  changes.sort((a, b) => a - b)
  const median = changes[Math.floor(changes.length / 2)]
  assert.ok(median > .7 && median < 1.5)
})

test('purring swells and recedes between breaths without dropping out', () => {
  // 200 ms RMS every 50 ms. The two recordings in #466 span about
  // 11 and 22 dB between the 10th and 90th percentiles over eight seconds.
  for (const voice of ['ordinary', 'kitten', 'rasp', 'trill']) for (const seed of [1, 4, 7, 13]) {
    const { channels: [x], rate } = sound('cat-purr', { voice, seconds: 8 }, seed)
    const levels = []
    for (let i = 0; i + rate / 5 < x.length; i += rate / 20) levels.push(loud(x.subarray(i, i + rate / 5)))
    levels.sort((a, b) => a - b)
    const percentile = fraction => levels[Math.floor(fraction * levels.length)]
    const span = 20 * Math.log10(percentile(.9) / percentile(.1))
    assert.ok(span > 10 && span < 23 && levels[0] > .001, voice + ' ' + seed)
  }
})

test('cat calls change colour, pulse through a breath and group the jaw strokes', () => {
  for (const seed of [1, 4, 7, 13]) {
    const [meow] = sound('cat-meow', {}, seed).channels
    const end = meow.findLastIndex(x => Math.abs(x) > .001)
    assert.ok(bright(meow.subarray(.2 * end, .4 * end)) > 2 * bright(meow.subarray(.75 * end, .9 * end)))

    // A pitched pulse train repeats about every 40 ms on the first breath.
    const [purr] = sound('cat-purr', { seconds: .6 }, seed).channels
    const cycle = 24000 / 25
    let repeated = 0, power = 0
    for (let i = 3000; i < 11000; i++) {
      repeated += purr[i] * purr[i + cycle]
      power += purr[i] ** 2
    }
    assert.ok(repeated > .3 * power)

    // The two groups of clicks have a break. The hiss is one continuous breath.
    for (const kind of ['cat-chatter', 'cat-hiss']) {
      const [x] = sound(kind, {}, seed).channels
      let previous = -1, gap = 0
      for (let i = 0; i < x.length; i += 240) {
        if (loud(x.subarray(i, i + 240)) < .003) continue
        if (previous >= 0) gap = Math.max(gap, i - previous - 240)
        previous = i
      }
      assert.ok(previous > 7200)
      assert.ok(kind === 'cat-chatter' ? gap >= 1440 : gap < 480, kind)
    }
  }
})

test('air overlaps between three distinct duck wing strokes', () => {
  for (const water of [false, true]) for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('duck-wings', { water }, seed)
    const frame = rate / 100
    const levels = Array.from({ length: 45 }, (_, i) => loud(x.subarray(i * frame, (i + 1) * frame)))
    const peak = Math.max(...levels)
    assert.ok(levels.filter(v => v < .05 * peak).length < 9)
    for (const start of [0, 16, 32]) {
      const beat = Math.max(...levels.slice(start, start + 9))
      assert.ok(beat > 2 * levels[start + 12])
    }
    assert.equal(x.length, .63 * rate)
    assert.equal(loud(x.subarray(.57 * rate)), 0)
  }
})

test('one hoof takes the weight after a variable brush through grass', () => {
  const times = []
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('pony-shuffle', {}, seed)
    const frame = rate / 100
    assert.equal(x.length, rate / 2)
    const levels = Array.from({ length: 50 }, (_, i) => loud(x.subarray(i * frame, (i + 1) * frame)))
    const peak = Math.max(...levels), at = levels.indexOf(peak)
    assert.ok(at >= 12 && at <= 27)
    assert.ok(Math.max(...levels.slice(0, at - 5)) > .06 * peak)
    assert.ok(levels.every((v, i) => Math.abs(i - at) < 10 || v < .5 * peak))
    times.push(at)
  }
  assert.ok(Math.max(...times) - Math.min(...times) >= 7)
})

test('ducks fade between calls and splash only on the first wing beats', () => {
  // Upper bounds from Lunden at 24 kHz in Chromium 161, averaged over seeds 1–16.
  for (const [kind, options, rms, peak] of [
    ['duck-call', { voice: 'female' }, .00681, .06662], ['duck-call', { voice: 'male' }, .00396, .047],
    ['duck-wings', { water: false }, .00736, .07035], ['duck-wings', { water: true }, .00862, .09891]
  ]) {
    const counts = new Set()
    let level = 0, top = 0
    for (let seed = 1; seed <= 16; seed++) {
      const { channels: [x], rate } = sound(kind, options, seed)
      level += loud(x)
      top += x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
      if (options.voice) {
        // Count audible notes, allowing their onsets to move between takes.
        const notes = []
        let last = -rate
        for (let j = 0; j < x.length; j++) if (Math.abs(x[j]) > .0001) {
          if (j - last > .012 * rate) notes.push({ start: j })
          last = j
          notes.at(-1).end = j
        }
        counts.add(notes.length)
        assert.equal(x.length, .96 * rate)
        assert.ok(last < (options.voice === 'male' ? .4 : .94) * rate)
        for (const [i, note] of notes.entries()) {
          assert.ok(note.end - note.start > .1 * rate)
          note.level = loud(x.subarray(note.start, note.end))
          if (i) {
            assert.ok(note.start - notes[i - 1].start > .15 * rate)
            if (options.voice === 'female') assert.ok(note.level < notes[i - 1].level)
          }
        }
      }
      if (options.water) {
        const [dry] = sound(kind, {}, seed).channels
        assert.ok(loud(x.subarray(0, .1 * rate)) > loud(dry.subarray(0, .1 * rate)))
        assert.deepEqual(x.subarray(.3 * rate), dry.subarray(.3 * rate))
      }
    }
    if (options.voice) assert.deepEqual([...counts].sort(), options.voice === 'female' ? [2, 3, 4] : [1, 2])
    assert.ok(level / 16 > rms * .6 && level / 16 <= rms && top / 16 <= peak)
  }
})

function birdPitches(call, seed) {
  const { channels: [x], rate } = sound('bird', { call }, seed)
  const hz = [], frame = rate / 100
  // Count rising zero crossings only in voiced windows clear of note edges.
  for (let i = frame; i + frame < x.length; i += frame) {
    if (loud(x.subarray(i, i + frame)) < .015 || !x[i] || !x[i + frame]) continue
    let rises = 0
    for (let j = i; j < i + frame; j++) if (x[j] <= 0 && x[j + 1] > 0) rises++
    hz.push(rises * 100)
  }
  return hz
}

test('a blackbird turns mid-whistle and can end in a higher, changing twitter', () => {
  const song = birdPitches('blackbird', 7)
  const opening = song.slice(0, 40)
  const top = Math.max(...opening.slice(0, 15))
  assert.ok(top > opening[0] + 250 && top > Math.min(...opening.slice(15)) + 250)
  const end = song.slice(-12)
  assert.ok(Math.max(...end) > 4000 && Math.min(...end) < 3600)
  assert.ok(Math.max(...birdPitches('blackbird', 2)) < 3800)
})

test('a robin can drop from a high cluster into a lower whistle or stay low', () => {
  const pitches = seed => birdPitches('robin', seed)
  for (const seed of [1, 4, 9]) {
    const hz = pitches(seed)
    assert.ok(hz.some((f, i) => f > 7100 && hz.slice(i + 1).some(next => next < 3400)))
  }
  const low = pitches(7)
  assert.ok(low.length > 0 && Math.max(...low) < 5100)
})

test('a crow sustains the caw and a jackdaw starts with a noisy edge', () => {
  let sustain = 0, edge = 0
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [crow], rate } = sound('bird', { call: 'crow' }, seed)
    const [jackdaw] = sound('bird', { call: 'jackdaw' }, seed).channels
    sustain += band(crow, rate, .15, 200, 3500) / band(crow, rate, .035, 200, 3500)
    edge += band(jackdaw, rate, .03, 3000, 6000) / band(jackdaw, rate, .03, 1000, 3000)
  }
  assert.ok(sustain / 16 > .75 && sustain / 16 < 2.5)
  assert.ok(edge / 16 > .08 && edge / 16 < .25)
})

test('corvid calls occupy different bands and magpie chatter breaks the fixed beat', () => {
  for (const [call, lo, hi] of [['crow', 1200, 1900], ['jackdaw', 1900, 2600], ['magpie', 2400, 3500]]) {
    let own = 0, lower = 0
    for (const seed of [1, 4, 7, 16]) {
      const { channels: [x], rate } = sound('bird', { call }, seed)
      own += band(x, rate, .025, lo, hi)
      lower += band(x, rate, .025, lo - 700, lo - 25)
      if (call === 'magpie') {
        const onsets = []
        let last = -rate
        for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > .001) {
          if (i - last > .005 * rate) onsets.push(i)
          last = i
        }
        assert.ok(onsets.length >= 5 && onsets.length <= 8)
        const gaps = onsets.slice(1).map((t, i) => t - onsets[i])
        assert.ok(Math.max(...gaps) - Math.min(...gaps) > .003 * rate)
      }
    }
    assert.ok(own > lower, call)
  }
})

test('a great tit scoops into the first whistle and a chaffinch speeds up', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [tit], rate } = sound('bird', { call: 'greatTit' }, seed)
    function cycles(start) {
      let count = 0
      for (let i = Math.round(start * rate); i < Math.round((start + .012) * rate); i++) {
        if (tit[i] <= 0 && tit[i + 1] > 0) count++
      }
      return count
    }
    assert.ok(cycles(.045) > cycles(.021))

    const [finch] = sound('bird', { call: 'chaffinch' }, seed).channels
    const starts = []
    let last = -rate
    for (let i = 0; i < finch.length; i++) if (Math.abs(finch[i]) > .001) {
      if (i - last > rate * .007) starts.push(i)
      last = i
    }
    starts.splice(-3) // Leave out the flourish.
    assert.ok(starts.length >= 6 && starts.length <= 9)
    assert.ok(starts[1] - starts[0] > starts.at(-1) - starts.at(-2) + .02 * rate)
  }
})

test('great tits lead with a longer whistle and chaffinches turn before the final accent', () => {
  for (const seed of [1, 7, 16]) {
    const { channels: [tit], rate } = sound('bird', { call: 'greatTit' }, seed)
    const slice = (x, t, seconds) => x.subarray(Math.round(rate * t), Math.round(rate * (t + seconds)))
    for (let t = .02; t < tit.length / rate - .1; t += .48) {
      assert.ok(loud(slice(tit, t + .11, .01)) > .003)
      assert.equal(loud(slice(tit, t + .16, .04)), 0)
      assert.ok(loud(slice(tit, t + .22, .04)) > .02)
      assert.equal(loud(slice(tit, t + .32, .1)), 0)
    }
    const [finch] = sound('bird', { call: 'chaffinch' }, seed).channels
    const end = finch.length / rate - .05
    assert.ok(loud(slice(finch, end - .13, .02)) > .01)
    assert.equal(loud(slice(finch, end - .097, .01)), 0)
    assert.ok(band(finch, rate, end - .075, 3700, 4800) > .0001)
  }
})

test('gull flight calls turn down, laughter and alarm leave different gaps', () => {
  for (const seed of [1, 4, 7, 16]) {
    const { channels: [x], rate } = sound('bird', { call: 'gull-call' }, seed)
    const end = x.findLastIndex(v => Math.abs(v) > .001) / rate
    assert.ok(end > .35 && end < .51)
    assert.ok(band(x, rate, .1, 1200, 1500) > band(x, rate, .1, 800, 1050))
    assert.ok(band(x, rate, end - .11, 800, 1100) > band(x, rate, end - .11, 1200, 1500))

    for (const [call, lo, hi] of [['gull-alarm', .39, .64], ['gull-laugh', .26, .40]]) {
      const [samples] = sound('bird', { call }, seed).channels
      let last = -rate
      const starts = []
      for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) > .001) {
        if (i - last > .015 * rate) starts.push(i / rate)
        last = i
      }
      assert.ok(starts.length >= 3 && starts.length <= 5)
      const gaps = starts.slice(1).map((t, i) => t - starts[i])
      assert.ok(gaps.every(dt => dt > lo && dt < hi), call + ' ' + seed)
    }
  }
})

test('a grazing pony rustles through several brief snaps inside its original slot', () => {
  const active = []
  for (let seed = 1; seed <= 32; seed++) {
    const { channels: [x], rate } = sound('pony-tear', {}, seed)
    assert.equal(x.length, rate * .16)
    const frame = rate / 200, levels = []
    // First differences emphasise the edges of the stems breaking.
    for (let i = 1; i + frame < x.length; i += frame) {
      let sum = 0
      for (let j = i; j < i + frame; j++) sum += (x[j] - x[j - 1]) ** 2
      levels.push(Math.sqrt(sum / frame))
    }
    const threshold = .15 * Math.max(...levels)
    active.push(5 * levels.filter(value => value >= threshold).length)
  }
  active.sort((a, b) => a - b)
  assert.ok(active[16] >= 65 && active[16] <= 125)
  assert.ok(active.at(-1) - active[0] >= 15)
})

test('bird calls keep their phrase length and the level differences between species', () => {
  // Seed 7 frames and mean RMS and peak for seeds 1–16 from Lunden rendered in Chromium 161.
  const calls = {
    blackbird: [50378, .055746, .179266], greatTit: [59280, .048159, .191792], chaffinch: [20880, .040069, .149023],
    robin: [24437, .037696, .163531], 'gull-call': [15896, .058315, .182858], 'gull-laugh': [25680, .037992, .192376],
    'gull-alarm': [40560, .065823, .256626], jackdaw: [8930, .029404, .209173], crow: [33925, .039600, .271639],
    magpie: [13080, .067247, .295621]
  }
  for (const [call, [frames, rms, peak]] of Object.entries(calls)) {
    let level = 0, top = 0
    for (let seed = 1; seed <= 16; seed++) {
      const [x] = sound('bird', { call }, seed).channels
      if (seed === 7) assert.equal(x.length, frames, call)
      assert.equal(loud(x.subarray(0, 480)), 0)
      assert.equal(loud(x.subarray(-1199)), 0)
      level += loud(x)
      top += x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    }
    assert.ok(level / 16 > rms * .75 && level / 16 <= rms && top / 16 <= peak, call)
  }
})

test('outdoor weather loops keep the window intact and change rain and wind independently', () => {
  const render = (setting, rain, wind) => sound('weather', { setting, rain, wind }, 7).channels[0]
  assert.deepEqual(render('window', .6, .3), sound('weather', {}, 7).channels[0])
  assert.equal(loud(render('leaves', 0, 0)), 0)
  assert.deepEqual(render('roof', 0, 1), render('metal', 0, 1))
  assert.ok(loud(render('grass', 1, 0)) < loud(render('pavement', 1, 0)))
  assert.ok(bright(render('leaves', 0, 1)) > bright(render('branches', 0, 1)))
  for (const setting of sounds.weather.settings.setting.choices.slice(1)) {
    const { channels: [x], loop, rate } = sound('weather', { setting, rain: 1, wind: 1 })
    assert.deepEqual(loop, [0, 23])
    assert.equal(x.length, 23 * rate)
    assert.ok(x.every(v => Math.abs(v) < 1))
    let max = 0
    for (let i = 1; i < x.length; i++) max = Math.max(max, Math.abs(x[i] - x[i - 1]))
    assert.ok(Math.abs(x.at(-1) - x[0]) <= max, setting)
  }
})

test('interior doors keep the latch audible and cupboard movement quiet', () => {
  // Lunden 9f1a3d001 audio.js at 48 kHz, mean RMS of 16 dry renders over each slot.
  for (const [cue, travelSeconds, reference] of [
    ['swing-open', .5, .016701], ['swing-shut', .5, .054097], ['slide', .22, .016648],
    ['slide', 1.4, .015696], ['wardrobe', .5, .017050], ['cupboard-open', .32, .001104],
    ['cupboard-shut', .32, .004581]
  ]) {
    let level = 0
    for (let seed = 1; seed <= 16; seed++) {
      level += loud(sound('door', { cue, travelSeconds }, seed).channels[0]) / 16
    }
    assert.ok(level > reference * .75 && level < reference * 1.05, cue)
  }
})

test('doors stop with the movement and leave room for the catch before the next shot', () => {
  const door = (cue, travelSeconds, seed = 7) => sound('door', { cue, travelSeconds }, seed).channels[0]
  for (const cue of sounds.door.settings.cue.choices) {
    const fast = door(cue, .2), slow = door(cue, 2)
    if (cue === 'street' || cue === 'cupboard-open') assert.deepEqual(fast, slow)
    else assert.notDeepEqual(fast, slow)
  }
  assert.deepEqual(door('street', 2), sound('door', {}, 7).channels[0])
  for (const cue of sounds.door.settings.cue.choices.slice(1)) {
    const x = door(cue, .45)
    assert.deepEqual(x, door(cue, .45))
    assert.notDeepEqual(x, door(cue, .45, 8))
    assert.ok(x.every(v => Math.abs(v) <= 1) && loud(x) > .0005)
  }
  for (const [cue, travel] of [['slide', .22], ['slide', 1.4], ['swing-shut', 2], ['cupboard-shut', .32]]) {
    const x = door(cue, travel), stop = Math.round((travel - (cue === 'slide' ? .03 : 0)) * 24000)
    assert.ok(loud(x.slice(stop, stop + 480)) > .02)
    assert.ok(loud(x.slice(-480)) < .0001)
  }
  const { shots } = soundSheet([['door', 1, { cue: 'slide', travelSeconds: 1.4 }], ['tick']])
  assert.ok(shots.tick[0][0] > shots.door[0][0] + 1.6)
  assert.throws(() => door('slide', 2.1), /travelSeconds/)
})

test('kitchen motors loop at steady state and events keep time separately', () => {
  for (const appliance of sounds.kitchen.settings.appliance.choices) {
    const { channels: [x], loop, rate } = sound('kitchen', { appliance })
    assert.deepEqual(loop, [0, 20])
    assert.equal(x.length, rate * 20)
    let steepest = 0
    for (let i = 1; i < x.length; i++) steepest = Math.max(steepest, Math.abs(x[i] - x[i - 1]))
    assert.ok(Math.abs(x.at(-1) - x[0]) <= steepest, appliance)
    if (appliance === 'toaster') {
      for (let i = 0; i < x.length; i += rate / 2) {
        assert.ok(loud(x.subarray(i, i + 100)) > loud(x.subarray(i + 1000, i + 1100)))
      }
    }
  }
  const cue = name => sound('kitchen-cue', { cue: name }).channels[0]
  assert.equal(loud(cue('microwave-shut').subarray(0, .42 * 24000)), 0)
  assert.ok(loud(cue('microwave-open').subarray(0, 400)) > 0)
  for (const [name, times] of [['fridge-beep', [0, .18]], ['fryer-beep', [0, .32, .64]]]) {
    const x = cue(name)
    for (const t of times) assert.ok(loud(x.subarray(t * 24000, t * 24000 + 200)) > .01)
  }
  const coffee = sound('brew', { seconds: 6 }).channels[0]
  assert.equal(coffee.length, 6 * 24000)
  assert.ok(loud(coffee.subarray(0, 2400)) < .1 * loud(coffee.subarray(48000, 50400)))
})

test('noise-heavy calls and kitchen sounds stay within dry 48 kHz playback levels', () => {
  // Lunden 9f1a3d001 in Chromium 161 at 48 kHz, without the host mix.
  // Compare the conservative source levels before browser resampling.
  for (const [kind, options, rms, peak] of [
    ['cat-purr', { voice: 'ordinary' }, .024430, .186624],
    ['cat-purr', { voice: 'kitten' }, .018658, .146319],
    ['cat-purr', { voice: 'rasp' }, .046258, .361408],
    ['cat-purr', { voice: 'trill' }, .024754, .186624],
    ['pony-snort', {}, .015840, .203319], ['pony-tear', {}, .009197, .087813],
    ['kitchen', { appliance: 'hood' }, .014015, .059431], ['brew', { seconds: 6 }, .009035, .090665]
  ]) {
    const seeds = kind === 'kitchen' || kind === 'brew' ? 4 : 16
    let level = 0, top = 0
    for (let seed = 1; seed <= seeds; seed++) {
      const { channels: [samples], rate } = sound(kind, options, seed)
      // The reference fan takes 1.2 seconds to reach its steady speed.
      const x = kind === 'kitchen' ? samples.subarray(2 * rate) : samples
      level += loud(x) / seeds
      top += x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / seeds
    }
    assert.ok(level > rms * .75 && level <= rms * 1.03 && top <= peak * 1.1, kind + JSON.stringify(options))
  }
})

test('the sounds from Lunden keep their levels and are never louder', () => {
  // Mean RMS and peak from Lunden 2da21d120 rendered in Chromium 161 at 48 kHz, as browsers play it, before the host's distance
  // and volume. White noise spreads over twice the band there, so a render at 24 kHz would be up to 3 dB louder.
  for (const [kind, options, rms, peak] of [
    ['sabre-on', {}, 0.02179, 0.40206], ['sabre-off', {}, 0.01129, 0.09224], ['sabre-swing', {}, 0.01089, 0.08126],
    ['sabre-swing', { speed: 1 }, 0.01652, 0.13008], ['sabre-sizzle', {}, 0.03684, 0.45004], ['sabre-hum', {}, 0.02954, 0.08796],
    ['blaster-shot', {}, 0.00994, 0.11455], ['blaster-magazine', { move: 'in' }, 0.00633, 0.08252],
    ['blaster-magazine', { move: 'out' }, 0.00467, 0.05291], ['blaster-magazine', { move: 'drop' }, 0.00392, 0.04717],
    ['ball-bounce', {}, 0.05263, 0.35428], ['ball-bounce', { force: 0.3 }, 0.01707, 0.10775], ['net-swish', {}, 0.02506, 0.18257],
    ['billiard', { contact: 'tip' }, 0.01891, 0.24465], ['billiard', { contact: 'ball' }, 0.01913, 0.24216],
    ['billiard', { contact: 'rail' }, 0.01883, 0.23668], ['billiard', { contact: 'pocket' }, 0.03104, 0.23035], ['toy-squeak', {}, 0.01048, 0.07905],
    ['toy-plush', {}, 0.01009, 0.06194], ['water-run', {}, 0.05745, 0.21292], ['water-run', { flow: 'shower' }, 0.14111, 0.53197],
    ['hand-wash', {}, 0.01014, 0.12473], ['towel-rub', {}, 0.00554, 0.05337], ['flush', {}, 0.02483, 0.3348], ['splash', {}, 0.05689, 0.50984],
    ['swim-stroke', {}, 0.0139, 0.14419], ['swim-stroke', { under: true }, 0.00604, 0.05388], ['bubbles', {}, 0.01489, 0.14016],
    ['bubbles', { count: 12 }, 0.02548, 0.14094], ['heartbeat', {}, 0.05803, 0.40389], ['heartbeat', { strain: 1 }, 0.1053, 0.73435],
    ['gasp', {}, 0.02187, 0.21811], ['last-breath', {}, 0.03019, 0.22886], ['mussel-knock', {}, 0.03563, 0.30542],
    ['mussel-knock', { crack: true }, 0.04332, 0.58475], ['gulp', {}, 0.02764, 0.21748], ['bite', {}, 0.0079, 0.19307], ['chop', {}, 0.01265, 0.09995],
    ['scoop-grounds', {}, 0.00329, 0.03087], ['pour-frozen', {}, 0.00646, 0.06508], ['shatter', {}, 0.0407, 0.87605],
    ['shatter', { material: 'china' }, 0.03543, 0.80539], ['paper', {}, 0.00431, 0.06164], ['paper', { move: 'crumple' }, 0.00878, 0.09318],
    ['paper', { move: 'drop' }, 0.00078, 0.02255], ['paper', { move: 'tape' }, 0.00848, 0.14155], ['crayon', {}, 0.0035, 0.03516],
    ['crayon', { speed: 1 }, 0.00529, 0.05301], ['cushion', {}, 0.00776, 0.05838], ['spray', {}, 0.01303, 0.12235], ['splat', {}, 0.0185, 0.17798],
    ['landing', {}, 0.06559, 0.49515], ['landing', { force: 1 }, 0.14828, 1.0017], ['dig', {}, 0.01143, 0.1615],
    ['hedgehog-snuffle', {}, 0.00182, 0.02124], ['squirrel-chirp', {}, 0.04297, 0.33586], ['machine', {}, 0.00621, 0.022],
    ['machine', { machine: 'lift', speed: 0.5 }, 0.02495, 0.05685], ['machine', { machine: 'lift' }, 0.02504, 0.05853],
    ['machine', { machine: 'garage-door' }, 0.05383, 0.12162], ['machine', { machine: 'computer' }, 0.00487, 0.01878],
    ['machine', { machine: 'electric-car', speed: 0.5 }, 0.01942, 0.05344], ['machine', { machine: 'electric-car' }, 0.02289, 0.07465],
    ['machine', { machine: 'jet-pack' }, 0.06165, 0.27938], ['machine', { machine: 'jet-pack', speed: 0.4 }, 0.02046, 0.09149],
    ['fire', {}, 0.02289, 0.0929], ['smoke-alarm', {}, 0.07735, 0.14824], ['vacuum-slurp', {}, 0.01325, 0.0884], ['lift-chime', {}, 0.01836, 0.09139],
    ['lift-chime', { direction: 'passing' }, 0.00147, 0.01045], ['fire-catch', {}, 0.04196, 0.28035], ['fire-crackle', {}, 0.01876, 0.37328],
    ['fuse-buzz', {}, 0.0468, 0.66403], ['fuse-blow', {}, 0.06713, 1.43317], ['breaker', {}, 0.07973, 1.01795],
    ['firework', { stage: 'launch' }, 0.00701, 0.07797], ['thunder', {}, 0.01609, 0.21126], ['thunder', { near: 1 }, 0.0239, 0.61042],
    ['thunder', { near: 0 }, 0.0115, 0.13977], ['firework', {}, 0.02411, 0.633], ['firework', { stage: 'crackle' }, 0.02586, 0.633]
  ]) {
    const seeds = sounds[kind].length > 5 || kind === 'flush' ? 3 : 12
    let level = 0, top = 0
    for (let seed = 1; seed <= seeds; seed++) {
      const [x] = sound(kind, options, seed).channels
      level += loud(x) / seeds
      top += x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / seeds
    }
    assert.ok(level > rms * .6 && level <= rms * 1.03 && top <= peak * 1.1, `${kind} ${JSON.stringify(options)}: ${level}, ${top}`)
  }
})

test('toys follow how hard and how fast', () => {
  const level = (kind, options) => loud(sound(kind, options).channels[0])
  assert.ok(level('ball-bounce', { force: .5 }) < .55 * level('ball-bounce') && level('billiard', { force: .25 }) < .3 * level('billiard'))
  assert.ok(level('sabre-hum', { speed: 1 }) > 1.5 * level('sabre-hum'))
})

test('the settings of water are heard', () => {
  // The tank fills until just before the end, however long it takes.
  for (const seconds of [4, 10]) {
    const { channels: [x], rate } = sound('flush', { seconds })
    assert.ok(loud(x.subarray((seconds - 1) * rate, (seconds - .7) * rate)) > .005 && loud(x.subarray(-.02 * rate)) < .001)
  }
  assert.ok(bright(sound('swim-stroke').channels[0]) > 2 * bright(sound('swim-stroke', { under: true }).channels[0]))
  assert.ok(loud(sound('bubbles', { count: 12 }).channels[0]) > 1.3 * loud(sound('bubbles').channels[0]))
})

test('what breaks keeps its highs in a sheet', () => {
  // A glass that breaks between two soft sounds is as bright as on its own, and they stay as soft.
  const { samples, rate, shots } = soundSheet([['step'], ['shatter'], ['cushion']], 4), cut = kind => samples.subarray(...[0, 1].map(end => Math.round((shots[kind][0][0] + end * shots[kind][0][1]) * rate)))
  assert.ok(bright(cut('shatter')) > 3 && bright(cut('cushion')) < .1)
})

test('machines, fire, alarm, hum and water go round without a seam at any speed', () => {
  const list = [['fire'], ['smoke-alarm'], ...sounds['water-run'].settings.flow.choices.map(flow => ['water-run', { flow }]), ...[0, .333, 1].map(speed => ['sabre-hum', { speed }])]
  for (const machine of sounds.machine.settings.machine.choices) for (const speed of [.123, 1]) list.push(['machine', { machine, speed }])
  for (const [kind, options] of list) {
    const { channels: [x], loop, rate } = sound(kind, options)
    assert.deepEqual(loop, [0, sounds[kind].length])
    assert.equal(x.length, loop[1] * rate)
    let steepest = 0
    for (let i = 1; i < x.length; i++) steepest = Math.max(steepest, Math.abs(x[i] - x[i - 1]))
    assert.ok(steepest > 0 && Math.abs(x[0] - x.at(-1)) <= steepest, kind + JSON.stringify(options))
  }
  const { channels: [beep], rate } = sound('smoke-alarm')
  const on = Array.from({ length: 1000 }, (_, i) => loud(beep.subarray(i * rate / 100, (i + 1) * rate / 100)) > .05)
  assert.equal(on.filter((now, i) => now && !on.at(i - 1)).length, 22)
})

test('thunder is brighter near and rolls longer far off', () => {
  const near = sound('thunder', { near: 1 }, 3), far = sound('thunder', { near: 0 }, 3), part = ({ channels: [x], rate }, from, to) => x.subarray(from * rate, to * rate)
  assert.ok(bright(part(near, 0, .2)) > 10 * bright(part(far, 0, .2)))
  assert.ok(loud(part(far, 4, 6)) > 2 * loud(part(near, 4, 6)))
})

test('glass rings above 5 kHz and ice hits low and settles sooner than a toast', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [toast], rate } = sound('clink', {}, seed)
    const ice = sound('ice', {}, seed).channels[0]
    for (const x of [toast, ice]) {
      assert.ok(loud(x.subarray(0, rate * .005)) > .025)
      assert.ok(band(x, rate, 0, 5000, 8200) > .0001)
      assert.ok(loud(x.subarray(-480)) < .0002)
    }
    assert.ok(band(ice, rate, 0, 100, 1100) > band(toast, rate, 0, 100, 1100))
    assert.ok(loud(toast.subarray(2880, 3840)) > 5 * loud(ice.subarray(2880, 3840)))
  }
})

test('glass and ice leave the following shot untouched even at the longest bounce delay', () => {
  for (const [kind, seconds] of [['clink', .34], ['ice', .24]]) {
    const x = new Float32Array(24000)
    shorts[kind](x, 24000, () => .999, 0, () => 1)
    assert.ok(x.subarray(Math.round(seconds * 24000)).every(v => v === 0))
  }
})

test('wine cork releases near the hand cue and leaves a short hollow note', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('cork', {}, seed)
    assert.equal(x.length, rate * .3)
    const blocks = Array.from({ length: 60 }, (_, i) => loud(x.subarray(i * 120, (i + 1) * 120)))
    const peak = blocks.indexOf(Math.max(...blocks)) * .005
    assert.ok(peak >= .045 && peak <= .065)
    const neck = band(x, rate, peak + .01, 750, 1125)
    assert.ok(neck > .0001 && neck > 4 * band(x, rate, peak + .01, 200, 450))
    assert.ok(loud(x.subarray(rate * .15)) < .001)
  }
})

test('a held sparkling cork releases air after the soft impact', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('sigh', {}, seed)
    assert.equal(x.length, rate * .7)
    const impact = loud(x.subarray(rate * .01, rate * .03))
    const air = loud(x.subarray(rate * .08, rate * .12))
    assert.ok(impact > .03 && air > impact * .06 && air < impact * .55)
    assert.ok(band(x, rate, .08, 1000, 4000) > band(x, rate, .08, 100, 500))
    assert.ok(loud(x.subarray(rate * .35)) < .001)
  }
})

test('ice scatters across a shaker stroke while the spoon rings on contact', () => {
  const strongest = new Set()
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [shake], rate } = sound('shake', {}, seed)
    const spoon = sound('spoon', {}, seed).channels[0]
    assert.equal(shake.length, rate * .16)
    assert.equal(spoon.length, Math.round(rate * .14))
    const hits = Array.from({ length: 10 }, (_, i) => loud(shake.subarray(i * 240, (i + 1) * 240)))
    strongest.add(hits.indexOf(Math.max(...hits)))
    assert.ok(loud(shake.subarray(1440, 1920)) > .004)
    assert.ok(band(shake, rate, .02, 5000, 8500) > .00001)
    assert.ok(band(spoon, rate, 0, 3200, 4000) > .00015)
    assert.ok(band(spoon, rate, 0, 2500, 3050) > .000025)
  }
  assert.ok(strongest.size >= 4)
})

test('a stopper rubs before the hollow bottle note, which varies with the fill', () => {
  const tones = new Set()
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('stopper', {}, seed)
    assert.equal(x.length, .2 * rate)
    const blocks = Array.from({ length: 40 }, (_, i) => loud(x.subarray(i * 120, (i + 1) * 120)))
    const peak = blocks.indexOf(Math.max(...blocks)) * .005
    assert.ok(peak >= .05 && peak <= .075)
    assert.ok(band(x, rate, 0, 900, 3000) > .00001)
    const at = peak + .01
    assert.ok(band(x, rate, at, 150, 300) > 4 * band(x, rate, at, 350, 500))
    const bins = Array.from({ length: 7 }, (_, i) => band(x, rate, at, 150 + 25 * i, 150 + 25 * i))
    tones.add(bins.indexOf(Math.max(...bins)))
  }
  assert.ok(tones.size >= 3)
})

test('the head still crackles two seconds after the stream stops', () => {
  for (const amount of [.2, 1, 2]) for (const seed of [1, 7, 13]) {
    const { rate, channels: [x] } = sound('fizz', { amount }, seed)
    const early = loud(x.subarray(.1 * rate, .9 * rate)), late = loud(x.subarray(2.1 * rate, 2.9 * rate))
    assert.ok(late > .45 * early && late < .85 * early)
    // Compare the 95th percentile of one-millisecond blocks with the median.
    const ms = rate / 1000
    const levels = Array.from({ length: 800 }, (_, i) => loud(x.subarray((100 + i) * ms, (101 + i) * ms))).sort((a, b) => a - b)
    assert.ok(levels[760] > 2.1 * levels[400] && levels[760] < 4 * levels[400])
    assert.ok(loud(x.subarray(-50 * ms)) < .05 * late)
  }
})

test('bottle pours carry splash above the low gulps even without carbonation', () => {
  for (const seed of [1, 7, 13]) {
    const { channels: [x], rate } = sound('pour', { vessel: 'bottle', fizz: false, seconds: 4 }, seed)
    let low = 0, splash = 0
    for (let i = 1; i < 16; i++) {
      low += band(x, rate, i / 4, 50, 475)
      splash += band(x, rate, i / 4, 1000, 4000)
    }
    assert.ok(splash > .2 * low && low > .2 * splash)
  }
})

test('a can stream carries less bass than splash, with a bright crackle only when fizzy', () => {
  for (const seed of [1, 7, 13]) {
    const pour = fizz => sound('pour', { vessel: 'can', seconds: 4, fizz }, seed)
    const { channels: [dry], rate } = pour(false)
    const wet = pour(true).channels[0]
    for (const at of [.4, 1.6, 3.2]) {
      assert.ok(band(dry, rate, at, 500, 3000) > band(dry, rate, at, 50, 475))
      assert.ok(band(wet, rate, at, 6000, 9000) > 3 * band(dry, rate, at, 6000, 9000))
    }
  }
})

test('a short measure has several separate impacts within the bar animation', () => {
  for (const seed of [1, 7, 13]) {
    const { channels: [x], rate } = sound('pour', { vessel: 'measure', seconds: .45, fizz: false }, seed)
    const step = rate / 100
    const energy = Array.from({ length: 45 }, (_, i) => loud(x.subarray(i * step, (i + 1) * step)) ** 2)
    const threshold = .15 * Math.max(...energy)
    const hits = energy.filter((v, i) => v > threshold && v === Math.max(...energy.slice(Math.max(0, i - 3), i + 4)))
    assert.ok(hits.length >= 3)
  }
})

test('both tap stops carry a short metal contact above the wooden thud', () => {
  for (const kind of ['lever-open', 'lever-close']) for (const seed of [1, 7, 13]) {
    const { channels: [x], rate } = sound(kind, {}, seed)
    assert.ok(band(x, rate, 0, 500, 3000) > band(x, rate, 0, 100, 300))
    if (kind === 'lever-close') assert.ok(loud(x.subarray(.036 * rate, .05 * rate)) > .02)
    assert.ok(loud(x.subarray(.15 * rate)) < .001)
  }
})

test('the glass rinser runs until lift, then drains inside its 150 ms tail', () => {
  for (const seconds of [.2, .6, 5]) for (const seed of [1, 7, 13]) {
    const { channels: [x], rate } = sound('rinse', { seconds }, seed)
    const at = Math.round(seconds * rate)
    assert.equal(x.length, at + .15 * rate)
    const spray = loud(x.subarray(at - .1 * rate, at))
    const drops = loud(x.subarray(at + .02 * rate, at + .1 * rate))
    assert.ok(spray > .01 && drops > .04 * spray && drops < spray)
    assert.ok(loud(x.subarray(x.length - .01 * rate)) < .00001)
  }
})

test('distant glasses move between tables and leave both ends of the loop quiet', () => {
  const starts = new Set()
  for (const seed of [1, 7, 13]) {
    const { channels: [left, right], rate, loop } = sound('glasses', {}, seed)
    assert.deepEqual(loop, [0, 37.3])
    starts.add(left.findIndex(v => v !== 0))
    const balance = []
    for (const x of [left, right]) {
      assert.equal(loud(x.subarray(0, rate)), 0)
      assert.equal(loud(x.subarray(-rate)), 0)
    }
    for (const [from, to] of [[0, 10], [10, 23], [23, 37]]) {
      const [a, b] = [left, right].map(x => loud(x.subarray(from * rate, to * rate)))
      assert.ok(a > 0 && b > 0)
      balance.push(a / (a + b))
    }
    assert.ok(Math.max(...balance) - Math.min(...balance) > .05)
  }
  assert.equal(starts.size, 3)
})

test('room chatter carries consonants above the vowels, even without laughter', () => {
  for (const people of [1, 8, 12]) {
    const { channels: [x], rate } = sound('murmur', { people, seconds: 5, laughter: false }, 7)
    let upper = 0, lower = 0
    for (let i = 0; i < 20; i++) {
      upper += band(x, rate, i / 4, 2025, 4000)
      lower += band(x, rate, i / 4, 100, 2000)
    }
    assert.ok(upper > .002 * lower && upper < .15 * lower)
  }
})

test('a bottle lift has bright glass partials and leaves the next can onset clean', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { samples, rate, shots } = soundSheet([['lift-bottle'], ['lift-can']], seed)
    const [at, duration] = shots['lift-bottle'][0]
    assert.equal(duration, .3)
    const upper = band(samples, rate, at, 2500, 5750)
    assert.ok(upper > .25 * band(samples, rate, at, 1500, 2250))
    assert.ok(samples[Math.round(shots['lift-can'][0][0] * rate)] === 0)
  }
})

test('bottles behind the fridge door rattle across several frequencies', () => {
  for (const kind of ['fridge-open', 'fridge-shut']) for (const seed of [1, 7, 13]) {
    const { channels: [x], rate } = sound(kind, {}, seed)
    const start = kind === 'fridge-open' ? .15 : .05
    let strongest = 0, total = 0
    for (let i = 0; i < 6; i++) {
      const t = start + i * .04
      const bins = Array.from({ length: 181 }, (_, k) => band(x, rate, t, 1500 + k * 25, 1500 + k * 25))
      strongest += Math.max(...bins)
      total += bins.reduce((sum, power) => sum + power, 0)
    }
    assert.ok(strongest < .3 * total)
  }
})

test('a vessel settles on the counter with a short contact above the low thud', () => {
  for (const seed of [1, 7, 13]) {
    const { channels: [x], rate } = sound('vessel', {}, seed)
    assert.equal(x.length, Math.round(.22 * rate))
    assert.ok(band(x, rate, 0, 350, 1500) > .25 * band(x, rate, 0, 75, 300))
    assert.ok(loud(x.subarray(rate * .12)) < .001)
  }
})

test('the grinder has a motor whine, the pump buzzes and steam draws air in bursts', () => {
  for (const seed of [1, 7, 13]) {
    const { channels: [grinder], rate } = sound('grind', {}, seed)
    let motor = 0, total = 0
    for (let i = 1; i <= 7; i++) {
      motor += band(grinder, rate, i / 5, 500, 975)
      total += band(grinder, rate, i / 5, 25, 5500)
    }
    assert.ok(motor > .15 * total)
    const pump = sound('espresso', {}, seed).channels[0]
    assert.ok(band(pump, rate, 1, 600, 600) > .00001)
    const steam = sound('milk-steam', {}, seed).channels[0], window = Math.round(.08 * rate)
    const levels = Array.from({ length: 32 }, (_, i) => loud(steam.subarray(i * window, (i + 1) * window)))
    levels.sort((a, b) => a - b)
    assert.ok(levels[28] > 2.5 * levels[3])
  }
})

test('chop starts with a bright cut before a harder board strike at varying times', () => {
  const strikes = []
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('chop', {}, seed)
    assert.equal(x.length, .15 * rate)
    const cut = x.subarray(0, .025 * rate)
    assert.ok(loud(cut) > .004 && bright(cut) > bright(x) && bright(x) > .15)
    const amplitude = x.map(Math.abs)
    const hit = amplitude.indexOf(Math.max(...amplitude)) / rate
    assert.ok(hit > .025 && hit < .07)
    strikes.push(hit)
  }
  assert.ok(Math.max(...strikes) - Math.min(...strikes) > .02)
})

test('the toaster carriage latches after travelling down and springs back faster', () => {
  for (const [cue, stop] of [['toaster-down', .18], ['toaster-pop', .07]]) {
    for (let seed = 1; seed <= 16; seed++) {
      const { channels: [x], rate } = sound('kitchen-cue', { cue }, seed)
      const level = (a, b) => loud(x.subarray(Math.round(a * rate), Math.round(b * rate)))
      const contact = level(stop - .005, stop + .025)
      assert.ok(level(.015, stop - .01) > .001)
      assert.ok(contact > 1.5 * level(0, stop - .01))
      assert.ok(level(stop + .03, stop + .09) > .003)
      if (cue === 'toaster-pop') assert.ok(level(.25, .3) > .001)
    }
  }
})

test('the microwave latch moves in stages and the bell rings out inside the host window', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const cue = name => sound('kitchen-cue', { cue: name }, seed).channels[0]
    const open = cue('microwave-open'), shut = cue('microwave-shut'), bell = cue('microwave-ding')
    const rate = sounds['kitchen-cue'].rate
    const part = (x, a, b) => x.subarray(Math.round(a * rate), Math.round(b * rate))
    assert.ok(loud(part(open, .04, .13)) > .003 && loud(part(open, .14, .33)) > .0005)
    assert.equal(loud(part(shut, 0, .42)), 0)
    assert.ok(loud(part(shut, .42, .44)) > .01 && loud(part(shut, .45, .49)) > .003)
    assert.ok(band(bell, rate, .02, 3000, 3250) > .0001)
    assert.ok(band(bell, rate, .02, 7500, 7800) > .00002)
    assert.equal(loud(part(bell, .72, .9)), 0)
  }
})

test('the oven opens against a rattling stop and shuts against the frame at full travel', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const cue = name => sound('kitchen-cue', { cue: name }, seed).channels[0]
    const open = cue('oven-open'), shut = cue('oven-shut'), rate = sounds['kitchen-cue'].rate
    const part = (x, a, b) => x.subarray(Math.round(a * rate), Math.round(b * rate))
    for (const x of [open, shut]) {
      assert.ok(loud(part(x, .12, .29)) > .0005)
      assert.ok(loud(part(x, .455, .49)) > 2 * loud(part(x, .375, .41)))
    }
    assert.ok(bright(part(open, .455, .5)) > bright(part(shut, .455, .5)))
    assert.ok(loud(part(open, .52, .6)) > loud(part(shut, .52, .6)))
  }
})

test('the fridge and fryer buzzers hold their note and fit the repeated host slices', () => {
  for (const [cue, period, slice, count] of [['fridge-beep', .18, .14, 2], ['fryer-beep', .32, .2, 3]]) {
    for (let seed = 1; seed <= 16; seed++) {
      const { channels: [x], rate } = sound('kitchen-cue', { cue }, seed)
      const n = Math.round(slice * rate), stride = Math.round(period * rate)
      const level = t => loud(x.subarray(Math.round(t * rate), Math.round((t + .01) * rate)))
      assert.ok(level(slice * .6) > .4 * level(0))
      assert.ok(level(slice - .01) < .00001)
      for (let i = 1; i < count; i++) {
        const start = i * stride
        assert.ok(x.subarray(start, start + n).every((v, j) => v === x[j]))
        assert.equal(loud(x.subarray(start - stride + n, start)), 0)
      }
      assert.equal(loud(x.subarray((count - 1) * stride + n)), 0)
    }
  }
})

test('the filter brewer hums before the jug fills and the trickle adds high frequencies', () => {
  for (const seconds of [4, 18, 60]) {
    const { channels: [x], rate } = sound('brew', { seconds }, 1)
    assert.equal(x.length, seconds * rate)
    assert.ok(band(x, rate, 1.8, 325, 375) > .000003)
    assert.ok(band(x, rate, 3, 4000, 6000) > 8 * band(x, rate, 1.8, 4000, 6000))
    assert.ok(loud(x.subarray(-.1 * rate)) < .1 * loud(x))
  }
})

test('microwave keeps a mains hum with air between the repeats', () => {
  for (const seed of [1, 7, 13, 16]) {
    const { channels: [x], rate } = sound('kitchen', { appliance: 'microwave' }, seed)
    const lag = rate / 100
    let dot = 0, power = 0
    for (let i = 0; i < x.length; i++) {
      dot += x[i] * x[(i + lag) % x.length]
      power += x[i] ** 2
    }
    assert.ok(dot / power > .35 && dot / power < .85)
    for (const hz of [100, 200]) assert.ok(band(x, rate, .2, hz, hz) > .000001)
  }
})

test('the dishwasher door muffles the spray without hiding the seven passes of the arm', () => {
  for (const seed of [1, 7, 13, 16]) {
    const { channels: [x] } = sound('kitchen', { appliance: 'dishwasher' }, seed)
    let change = 0, power = 0, pulse = 0
    for (let i = 1; i < x.length; i++) {
      change += (x[i] - x[i - 1]) ** 2
      power += x[i] ** 2
      pulse += x[i] ** 2 * Math.sin(2 * Math.PI * 7 * i / x.length)
    }
    assert.ok(change / power < .015)
    assert.ok(pulse / power > .1)
  }
})

test('the hood has a steady motor under non-repeating airflow', () => {
  for (const seed of [1, 7, 13, 16]) {
    const { channels: [x], rate } = sound('kitchen', { appliance: 'hood' }, seed)
    let dot = 0, power = 0
    for (let i = rate; i < x.length; i++) {
      dot += x[i] * x[i - rate]
      power += x[i] ** 2
    }
    assert.ok(dot / power > .2 && dot / power < .6)
  }
})

test('the induction hob whistles more softly than its low buzz', () => {
  for (const seed of [1, 7, 13, 16]) {
    const { channels: [x], rate } = sound('kitchen', { appliance: 'hob' }, seed)
    let buzz = 0, whistle = 0
    for (let at = 0; at < 20; at++) {
      buzz += band(x, rate, at, 100, 100)
      whistle += band(x, rate, at, 1180, 1180)
    }
    assert.ok(whistle > .15 * buzz && whistle < .7 * buzz)
  }
})

test('the toaster timer alternates two mechanical ticks over the same hum', () => {
  for (const seed of [1, 7, 13, 16]) {
    const { channels: [x], rate } = sound('kitchen', { appliance: 'toaster' }, seed)
    for (let side = 0; side < 2; side++) {
      let high = 0, low = 0
      for (let t = side / 2; t < 20; t++) {
        high += band(x, rate, t, 3140, 3140)
        low += band(x, rate, t, 2810, 2810)
      }
      assert.ok(side === 0 ? high > 4 * low : low > 4 * high)
    }
  }
})

test('ground coffee slides off the scoop over several tenths of a second', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('scoop-grounds', {}, seed)
    const start = loud(x.subarray(0, .1 * rate))
    const middle = loud(x.subarray(.1 * rate, .3 * rate))
    assert.ok(start < middle)
    assert.ok(loud(x.subarray(.3 * rate, .4 * rate)) > .2 * middle)
    assert.equal(loud(x.subarray(Math.ceil(.47 * rate))), 0)
  }
})

test('frozen chips rattle lower in the basket than the initial bag rustle', () => {
  let bag = 0, impacts = 0
  for (let seed = 1; seed <= 16; seed++) {
    const { channels: [x], rate } = sound('pour-frozen', {}, seed)
    const low = at => band(x, rate, at, 400, 975)
    const high = at => band(x, rate, at, 1000, 4000)
    bag += low(.04) / high(.04)
    let bottom = 0, top = 0
    for (let i = 4; i < 18; i++) {
      bottom += low(.04 * i)
      top += high(.04 * i)
    }
    impacts += bottom / top
  }
  assert.ok(impacts > 3 * bag && impacts / 16 > .1)
})
