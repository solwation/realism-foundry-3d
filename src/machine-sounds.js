import { calls } from './short-sounds.js'
import { cyclic, each, Filter, lerp, sawWave, smooth, squareWave, stream, swell, TAU } from './sound-parts.js'

// Machines, fire, fuses, fireworks and thunder. What runs is a loop, and what happens once is written into `samples` from
// `at` seconds, like the sounds in short-sounds.js. The levels between them are right as they are.

/** Seconds before a machine, a fire or an alarm goes round. Every tone then ends on whole turns. */
export const machineLoop = 10
const turns = hz => Math.round(hz * machineLoop) / machineLoop

// `hum` is a saw or a sine, `air` is noise. Both follow the speed from 0 to 1. Hz, and levels before anything else.
const engines = {
  vacuum: s => ({ hum: { hz: 580 * lerp(.7, 1, s), level: .01, cut: 1800 }, air: { type: 'bandpass', hz: 1100 * lerp(.8, 1, s), q: 2, level: .035 * lerp(.5, 1, s) } }),
  lift: s => ({ hum: { hz: 50 + 28 * s, level: .05, cut: 260 }, air: { type: 'bandpass', hz: 700, q: .8, level: .008 + .012 * s } }),
  'garage-door': s => ({ hum: { hz: 62 * lerp(.8, 1, s), level: .108, cut: 260 }, air: { type: 'bandpass', hz: 1800, q: 3, level: .027 * lerp(.5, 1, s) } }),
  computer: s => ({ air: { type: 'lowpass', hz: 600 * lerp(.6, 1, s), q: 1, level: .04 * lerp(.4, 1, s) } }),
  'electric-car': s => ({ hum: { hz: 220 + 700 * s, level: .025 }, air: { type: 'lowpass', hz: 500, q: 1, level: .01 + .12 * s } }),
  'jet-pack': s => ({ hum: { hz: 48, level: .05 * s }, air: { type: 'lowpass', hz: 500 + 900 * s, q: 1, level: .32 * s }, hiss: { type: 'bandpass', hz: 2400, q: .7, level: .07 * s } })
}
export const machines = Object.keys(engines)

function* blow(samples, rate, random, { type, hz, q, level }, spent) {
  const air = new Float32Array(samples.length), filter = new Filter(rate, type, hz, type === 'bandpass' ? q : 10 ** (q / 20))
  yield* each(air.length, i => { air[i] = .6 * level * (random() * 2 - 1) }, spent)
  yield* cyclic(air, rate, x => filter.step(x), .25, spent)
  yield* each(air.length, i => { samples[i] += air[i] }, spent)
}
export function* engine({ machine, speed }, random, rate, spent) {
  const samples = new Float32Array(machineLoop * rate), { hum, air, hiss } = engines[machine](speed)
  if (hum) {
    // One turn in a table, with no more overtones than are heard past the filter.
    const hz = turns(hum.hz), size = 2048, over = Math.max(1, Math.floor(Math.min(rate / 2, hum.cut ? 12 * hum.cut : rate / 2) / hz))
    const turn = Float32Array.from({ length: size + 1 }, (_, i) => machine === 'electric-car' ? Math.sin(TAU * i / size) : sawWave(TAU * i / size, over))
    const from = random()
    yield* each(samples.length, i => {
      const x = (from + hz * i / rate) % 1 * size, k = Math.floor(x)
      samples[i] = .8 * hum.level * lerp(turn[k], turn[k + 1], x - k)
    }, spent)
    if (hum.cut) {
      const low = new Filter(rate, 'lowpass', hum.cut, 10 ** .05)
      yield* cyclic(samples, rate, x => low.step(x), .25, spent)
    }
  }
  yield* blow(samples, rate, random, air, spent)
  if (hiss) yield* blow(samples, rate, random, hiss, spent)
  return { channels: [samples] }
}
/** A fire that burns: its roar. Play `fire-crackle` over it. */
export function* fire(recipe, random, rate, spent) {
  const samples = new Float32Array(machineLoop * rate)
  yield* blow(samples, rate, random, { type: 'bandpass', hz: 380, q: .6, level: .155 }, spent)
  return { channels: [samples] }
}
/** A smoke alarm: 22 shrill beeps in ten seconds. */
export function* alarm(recipe, random, rate, spent) {
  const samples = new Float32Array(machineLoop * rate), from = random()
  yield* each(samples.length, i => {
    const t = i / rate, beat = t * 2.2 % 1 / 2.2
    samples[i] = .112 * smooth(beat / .004) * smooth((.5 / 2.2 - beat) / .004) * squareWave(TAU * (from + 3150 * t), 3)
  }, spent)
  return { channels: [samples] }
}

export const fireworkStages = ['launch', 'bang', 'crackle']
export const bangs = {
  /** A crumb that disappears up a vacuum cleaner. */
  'vacuum-slurp'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .6)
    tone(0, .09, 480, 1200, .15)
    noise(0, .07, 1600, 3, .25)
  },
  /** The chime of a lift: two notes, rising on its way up. One faint note when it passes a floor. */
  'lift-chime'(samples, rate, random, at, vary, { direction }) {
    const passing = direction === 'passing', { tone } = calls(samples, rate, random, at, passing ? .35 : .9)
    const [a, b] = direction === 'down' ? [1175, 880] : [880, 1175], tuned = .998 + .004 * random()
    tone(0, .45, a * tuned, a * tuned, passing ? .03 : .1)
    if (!passing) tone(.22, .7, b * tuned, b * tuned, .1)
  },
  /** Charcoal or gas that catches. */
  'fire-catch'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at)
    noise(0, .7, 500, 1, .5, .08, 'lowpass')
    tone(0, .4, 70, 45, .3)
  },
  /** One to four cracks of burning wood. */
  'fire-crackle'(samples, rate, random, at) {
    const { noise } = calls(samples, rate, random, at, .7)
    for (let i = 1 + Math.floor(random() * 4); i > 0; i--) noise(random() * .12, .006 + random() * .012, 1500 + random() * 2500, 1, .25 + random() * .35, .001, 'highpass')
  },
  /** A fuse about to go: the mains swell, and sparks come thicker and thicker. */
  'fuse-buzz'(samples, rate, random, at, vary, { seconds }) {
    const low = new Filter(rate, 'lowpass', 900, 10 ** .05), offset = Math.round(at * rate), n = Math.round(seconds * rate), from = random() * TAU
    for (let i = 0; i < n; i++) {
      const t = i / rate, level = t < .3 ? .05 * t / .3 : lerp(.05, .13, (t - .3) / (seconds - .3))
      samples[offset + i] += .76 * (level + .03 * Math.sin(TAU * 7 * t)) * low.step(sawWave(from + TAU * 100 * t, 60)) * smooth(t / .02)
    }
    const { noise } = calls(samples, rate, random, at, .85)
    for (let t = .15; t < seconds - .03; t += .03 + random() * .22 * (1 - t / seconds)) {
      noise(t, .005 + random() * .02, 2000 + random() * 4000, 1, .2 + random() * .4 * (.4 + t / seconds), .001, 'highpass')
    }
  },
  /** The fuse blows: a crack, a deep thump and a fizzle. */
  'fuse-blow'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .68)
    noise(0, .05, 1500, 1, .9, .001, 'highpass')
    noise(0, .3, 600, 1, .8, .002, 'lowpass')
    tone(0, .35, 120, 32, .6)
    noise(.05, .9, 3200, .8, .12, .02)
    for (let i = 0; i < 6; i++) noise(.08 + random() * .6, .008, 3000, 1, .3, .001, 'highpass')
  },
  /** A main switch thrown back on. */
  breaker(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .9)
    tone(0, .16, 95, 45, .5)
    noise(0, .09, 700, 1, .3, .005, 'lowpass')
    noise(.01, .03, 2500, 1, .8, .005, 'highpass')
    tone(.01, .05, 1900, 1500, .2)
  },
  /** A rocket on its way up, one that goes off, or one that also crackles as it falls. */
  firework(samples, rate, random, at, vary, { stage }) {
    const { tone, noise } = calls(samples, rate, random, at, stage === 'launch' ? .4 : .45)
    if (stage === 'launch') return noise(0, .9, 1800, .8, .25, .3)
    noise(0, .5, 600, 1, .9, .003, 'lowpass')
    noise(0, .12, 1800, 1, .7, .001, 'highpass')
    tone(0, .4, 110, 38, .5)
    if (stage === 'crackle') for (let i = 0; i < 14; i++) noise(.2 + random() * 1.6, .02, 2500 + random() * 2500, 1, .25 + random() * .25, .001, 'highpass')
  },
  /** Thunder: a crack if it is near, and a roll that is longer and lower the further off it is. */
  thunder(samples, rate, random, at, vary, { near }) {
    const seconds = 3.5 + 3 * (1 - near) + random() * 2, { noise } = calls(samples, rate, random, at, .72)
    if (near > .6) noise(0, .35, 900, 1, .5 * near, .002, 'highpass')
    stream(samples, rate, random, at, seconds, 'lowpass', () => 260 + 300 * near, .7, t => .72 * swell(.55 + .35 * near, .08 + .4 * (1 - near), seconds)(t))
    for (let i = 0; i < 3; i++) noise(.4 + random() * seconds * .6, 1.2 + random() * 1.5, 140, 1, .35, .15, 'lowpass')
  }
}
