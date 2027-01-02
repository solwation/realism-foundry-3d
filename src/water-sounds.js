import { calls } from './short-sounds.js'
import { cyclic, each, Filter } from './sound-parts.js'

// Water in a home and out of doors: a tap, a shower, hands washed, a toilet, a plunge, swimming and diving. Each short one
// is written into `samples` from `at` seconds, like those in short-sounds.js. The levels between them are right as they are.

/** Seconds of running water before it goes round. Too long to hear that it comes back. */
export const waterLoop = 7
const flows = { tap: { hz: 2600, q: .7, level: .224 }, shower: { hz: 1600, q: .35, level: .5 } }
export const waterFlows = Object.keys(flows)

/** Noise through a filter that slides. `level(t)` and `hz(t)` are given in seconds from `start`. `q` is in dB for a low-pass. */
function stream(samples, rate, random, start, seconds, type, hz, q, level) {
  const filter = new Filter(rate), offset = Math.round(start * rate), width = type === 'bandpass' ? q : 10 ** (q / 20)
  for (let i = 0; i < Math.round(seconds * rate); i++) {
    const t = i / rate
    if (i % 16 === 0) filter.set(type, hz(t), width)
    samples[offset + i] += .9 * level(t) * filter.step(random() * 2 - 1)
  }
}
const slide = (from, to, seconds) => t => from * (to / from) ** Math.min(1, t / seconds)
/** Up in a line, then down by as many dB every moment. */
const swell = (gain, attack, seconds, end = .0001) => t => t < attack ? gain * t / attack : gain * (end / gain) ** ((t - attack) / (seconds - attack))

export const waters = {
  /** Hands rubbed in running water, a little unevenly. The tap is a sound of its own. */
  'hand-wash'(samples, rate, random, at, vary, { seconds }) {
    const { noise } = calls(samples, rate, random, at, .9)
    for (let t = 0; t < seconds - .2; t += .16 + random() * .08) {
      noise(t, .14, 1700 + random() * 1600, 1.2, .16 + random() * .08, .02)
      if (random() < .35) noise(t + .05, .05, 4200, 1, .08, .005, 'highpass')
    }
  },
  /** Hands or a back rubbed with a towel. */
  'towel-rub'(samples, rate, random, at, vary, { seconds }) {
    const { noise } = calls(samples, rate, random, at, .8)
    for (let t = 0; t < seconds - .25; t += .22 + random() * .06) noise(t, .2, 700 + random() * 300, .8, .14, .06)
  },
  /** A toilet flushed: the rush, the gurgle as it drains, and the tank that fills for the rest of the time. */
  flush(samples, rate, random, at, vary, { seconds }) {
    stream(samples, rate, random, at, 2.8, 'lowpass', slide(1800, 260, 2.4), 2, t => .9 * swell(.55, .15, 2.8, .001)(t))
    const { tone } = calls(samples, rate, random, at, .9)
    for (let i = 0; i < 6; i++) tone(1.2 + i * .22 + random() * .1, .12, 220 + random() * 120, 90, .12)
    stream(samples, rate, random, at + 1.5, seconds - 1.5, 'bandpass', () => 3200, 1.2, t => .072 * Math.min(1, t / .7, (seconds - 1.5 - t) / .6))
  },
  /** Somebody or something heavy falls in, and the bubbles come up. */
  splash(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at)
    noise(0, .7, 1400, .7, .5, .02, 'lowpass')
    noise(.02, .35, 3000, 1, .18, .01, 'highpass')
    tone(0, .25, 140, 55, .5)
    for (let i = 0; i < 4; i++) tone(.25 + i * .09 + random() * .04, .08, 420 + random() * 300, 900 + random() * 500, .05)
  },
  /** One stroke: water past the ears and a dull push under it. Below the surface it is lower and has no spray. */
  'swim-stroke'(samples, rate, random, at, vary, { under }) {
    const level = under ? .35 : .5, { noise } = calls(samples, rate, random, at, level)
    stream(samples, rate, random, at, .42, 'bandpass', under ? slide(520, 190, .4) : slide(1500, 480, .4), .8, t => level * swell(.5, .07, .42)(t))
    noise(0, .3, under ? 260 : 420, .7, .3, .05, 'lowpass')
    if (!under) for (let i = 0; i < 2; i++) noise(.05 + i * .07 + random() * .03, .05, 3200, 1, .06, .005, 'highpass')
  },
  /** Air that rises past a diver. */
  bubbles(samples, rate, random, at, vary, { count }) {
    const { tone, noise } = calls(samples, rate, random, at, .9)
    noise(0, .5, 320, .8, .22, .08, 'lowpass')
    for (let i = 0; i < count; i++) tone(i * .085 + random() * .05, .07 + random() * .04, 260 + random() * 220, 620 + random() * 420, .16)
  },
  /** One heartbeat in a diver's own ears, louder and tighter with the strain. */
  heartbeat(samples, rate, random, at, vary, { strain }) {
    const { tone, noise } = calls(samples, rate, random, at, .55 + .45 * strain), second = .2 - .07 * strain
    tone(0, .14, 78, 42, .9)
    noise(0, .06, 260, 1, .35, .005, 'lowpass')
    tone(second, .12, 92, 50, .65)
    noise(second, .05, 320, 1, .25, .005, 'lowpass')
  },
  /** Air at last, after a long dive: a deep breath in and a shorter one out. */
  gasp(samples, rate, random, at) {
    stream(samples, rate, random, at, .75, 'bandpass', slide(700, 2600, .75), 1.4, t => .9 * swell(.5, .4, .75)(t))
    stream(samples, rate, random, at + .85, .5, 'bandpass', slide(1700, 800, .5), 1.4, t => .9 * swell(.22, .08, .5)(t))
    calls(samples, rate, random, at, .9).tone(0, .6, 210, 330, .07, 'triangle')
  },
  /** Out of air under water: the last of it leaves in a rush of bubbles over a choked groan. */
  'last-breath'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at)
    noise(0, 1.3, 420, .9, .5, .05, 'lowpass')
    tone(0, 1.1, 150, 62, .16, 'saw')
    for (let i = 0; i < 14; i++) tone(.05 + i * .075 + random() * .04, .09, 520 - i * 22 + random() * 120, 880 - i * 30 + random() * 200, .17 * (1 - i / 18))
  },
  /** A mussel knocked against the bed, or the knock that cracks it. */
  'mussel-knock'(samples, rate, random, at, vary, { crack }) {
    const { tone, noise } = calls(samples, rate, random, at)
    noise(0, .07, 520, 1, .55, .002, 'lowpass')
    tone(0, .09, 190, 95, .3)
    if (!crack) return
    noise(0, .035, 1500, 1.4, .9, .001)
    tone(0, .05, 880, 330, .3, 'triangle')
    for (let i = 0; i < 4; i++) noise(.04 + i * .028 + random() * .012, .014, 900 + random() * 900, 2, .5, .001)
  },
  /** A swallow. */
  gulp(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .9)
    tone(0, .12, 180, 90, .25)
    noise(0, .08, 600, 1, .25, .005, 'lowpass')
    tone(.18, .1, 150, 80, .15)
  }
}

/** A tap or a shower that runs. */
export function* runningWater({ flow }, random, rate, spent) {
  const samples = new Float32Array(waterLoop * rate), { hz, q, level } = flows[flow]
  const band = new Filter(rate, 'bandpass', hz, q), high = new Filter(rate, 'highpass', 350, 10 ** .05)
  yield* each(samples.length, i => { samples[i] = .9 * level * (random() * 2 - 1) }, spent)
  yield* cyclic(samples, rate, x => high.step(band.step(x)), .25, spent)
  return { channels: [samples] }
}
