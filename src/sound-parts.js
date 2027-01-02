import { never } from './steps.js'

// What synthesised sounds are built of: seeded noise, filters, rings, knocks and a small room. Plain numbers in and out,
// with no Web Audio, so that a browser, a test and an export to a file get the same samples.

export const TAU = 2 * Math.PI
/** Samples between two chances to pause. Well under a millisecond of work. */
export const chunk = 2048
export const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
export const lerp = (a, b, t) => a + (b - a) * t

export function squareWave(phase, harmonics) {
  let x = Math.sin(phase)
  for (let k = 3; k <= harmonics; k += 2) x += Math.sin(k * phase) / k
  return x * (4 / Math.PI)
}

export function sawWave(phase, harmonics) {
  let x = Math.sin(phase)
  for (let k = 2; k <= harmonics; k++) x += (k % 2 ? 1 : -1) * Math.sin(k * phase) / k
  return x * (2 / Math.PI)
}

/** The same numbers from 0 to 1 every time for one seed. Mulberry32. */
export function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), s | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A filter of two poles, as in the Audio EQ Cookbook: `lowpass`, `highpass` or `bandpass` with unity gain at its centre. */
export class Filter {
  b0 = 1; b1 = 0; b2 = 0; a1 = 0; a2 = 0; z1 = 0; z2 = 0
  constructor(rate, type, hz = 1000, q = Math.SQRT1_2) {
    this.rate = rate
    if (type) this.set(type, hz, q)
  }
  set(type, hz, q) {
    const w = TAU * hz / this.rate, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha
    if (type === 'lowpass') {
      this.b0 = this.b2 = (1 - cos) / 2 / a0
      this.b1 = (1 - cos) / a0
    } else if (type === 'highpass') {
      this.b0 = this.b2 = (1 + cos) / 2 / a0
      this.b1 = -(1 + cos) / a0
    } else {
      this.b0 = alpha / a0
      this.b1 = 0
      this.b2 = -alpha / a0
    }
    this.a1 = -2 * cos / a0
    this.a2 = (1 - alpha) / a0
  }
  step(x) {
    const y = this.b0 * x + this.z1
    this.z1 = this.b1 * x - this.a1 * y + this.z2
    this.z2 = this.b2 * x - this.a2 * y
    return y
  }
}

/** `body(i)` for every i below `n`. */
export function* each(n, body, spent = never) {
  for (let from = 0; from < n; from += chunk) {
    for (let i = from, end = Math.min(n, from + chunk); i < end; i++) body(i)
    if (spent()) yield
  }
}

/** A filter over a loop, as if the loop had already gone round: its last `warm` seconds come first. */
export function* cyclic(samples, rate, step, warm = 2, spent = never) {
  const from = Math.max(0, samples.length - Math.round(warm * rate))
  yield* each(samples.length - from, i => { step(samples[from + i]) }, spent)
  yield* each(samples.length, i => { samples[i] = step(samples[i]) }, spent)
}

/** Little is left above some 5 kHz: four poles at 4.5 kHz. */
export function* soften(samples, rate, spent = never) {
  const a = new Filter(rate, 'lowpass', 4500), b = new Filter(rate, 'lowpass', 4500)
  yield* each(samples.length, i => { samples[i] = b.step(a.step(samples[i])) }, spent)
}

/** A small Schroeder room: damped combs into two allpasses. */
export function room(rate, combsMs, feedback, damp) {
  const line = ms => new Float32Array(Math.round(ms * rate / 1000))
  const combs = combsMs.map(ms => ({ line: line(ms), at: 0, low: 0 })), passes = [5.1, 1.7].map(ms => ({ line: line(ms), at: 0 }))
  return x => {
    let y = 0
    for (const comb of combs) {
      const out = comb.line[comb.at]
      comb.low = out * (1 - damp) + comb.low * damp
      comb.line[comb.at] = x + comb.low * feedback
      comb.at = (comb.at + 1) % comb.line.length
      y += out
    }
    y /= combs.length
    for (const pass of passes) {
      const out = pass.line[pass.at]
      pass.line[pass.at] = y + out * .5
      pass.at = (pass.at + 1) % pass.line.length
      y = out - y * .5
    }
    return y
  }
}

// Each of the following adds itself to `samples` from `at` seconds.

/** A short, damped tone. Two that do not fit together make glass or metal. */
export function ring(samples, rate, at, hz, decay, level, attack = .0007) {
  const offset = Math.round(at * rate), length = Math.min(samples.length - offset, decay * 7 * rate)
  for (let i = 0; i < length; i++) {
    const t = i / rate
    samples[offset + i] += level * Math.sin(TAU * hz * t) * Math.exp(-t / decay) * (1 - Math.exp(-t / attack))
  }
}

/** Air let back into a can or a bottle: a low, round tone that rises as the bubble comes loose. */
export function glug(samples, rate, at, hz, level, decay) {
  const offset = Math.round(at * rate), length = Math.min(samples.length - offset, Math.round(decay * 6 * rate))
  let phase = 0
  for (let i = 0; i < length; i++) {
    const t = i / rate
    phase += hz * (1 + .45 * (1 - Math.exp(-t / .022))) / rate
    const env = (1 - Math.exp(-t / .005)) * Math.exp(-t / decay)
    samples[offset + i] += level * env * (Math.sin(TAU * phase) + .28 * Math.sin(TAU * 2.03 * phase) * Math.exp(-t / .012))
  }
}

/** Something hard against something: low-passed noise that is soon gone. */
export function knock(samples, rate, random, at, hz, decay, level) {
  const low = new Filter(rate, 'lowpass', hz, .7), offset = Math.round(at * rate), length = Math.min(samples.length - offset, Math.round(decay * 7 * rate))
  for (let i = 0; i < length; i++) {
    const t = i / rate
    samples[offset + i] += level * low.step(random() * 2 - 1) * (1 - Math.exp(-t / .0015)) * Math.exp(-t / decay)
  }
}

/** Gas let out, over within `seconds`. */
export function puff(samples, rate, random, at, hz, q, decay, level, seconds) {
  const band = new Filter(rate, 'bandpass', hz, q), offset = Math.round(at * rate), length = Math.min(samples.length - offset, Math.round(seconds * rate))
  for (let i = 0; i < length; i++) {
    const t = i / rate
    samples[offset + i] += level * band.step(random() * 2 - 1) * (1 - Math.exp(-t / .001)) * Math.exp(-t / decay)
  }
}

/** A rubber seal that lets go: air drawn in past it, higher and stronger, and then cut short. */
export function suck(samples, rate, random, at, seconds, level) {
  const band = new Filter(rate), offset = Math.round(at * rate), length = Math.min(samples.length - offset, Math.round(seconds * rate))
  for (let i = 0; i < length; i++) {
    const s = i / length
    if (i % 32 === 0) band.set('bandpass', lerp(380, 950, s), 1.1)
    samples[offset + i] += level * band.step(random() * 2 - 1) * smooth(s / .7) * smooth((1 - s) / .25)
  }
}

/** Something that runs for `seconds`: `sound(seconds in, share of it done)`, eased in and out. */
export function machine(samples, rate, at, seconds, ease, sound) {
  const offset = Math.round(at * rate), length = Math.min(samples.length - offset, Math.round(seconds * rate))
  for (let i = 0; i < length; i++) {
    const t = i / rate
    samples[offset + i] += sound(t, i / length) * smooth(t / ease) * smooth((seconds - t) / (3 * ease))
  }
}

/** Bottles that nudge each other: small clinks at uneven moments, fainter and fainter. */
export function rattle(samples, rate, random, at, seconds, clinks, level) {
  for (let n = 0; n < clinks; n++) {
    // Keep four draws per contact so the other sounds on the bar sheet stay in step.
    const u = random(), hz = 1700 + random() * 1450, strength = random(), decay = .008 + random() * .009
    const time = at + seconds * (n + u) / clinks
    const loud = level * (1 - .6 * n / clinks) * (n === 0 ? 1 : .31 + .75 * strength * strength)
    knock(samples, rate, seeded(Math.floor(hz * 1e4)), time, 680, .009, loud * 6)
    knock(samples, rate, seeded(Math.floor(hz * 1e5)), time, 5800, .0035, loud * 3.65)
    ring(samples, rate, time, hz, decay, .47 * loud, .0005)
    ring(samples, rate, time, hz * 1.65, decay * .74, .48 * loud, .0004)
    ring(samples, rate, time, hz * 2.26, decay * .5, .36 * loud, .0004)
  }
}

/** Noise through a filter that slides. `level(t)` and `hz(t)` are given in seconds from `start`. `q` is in dB for a low-pass. */
export function stream(samples, rate, random, start, seconds, type, hz, q, level) {
  const filter = new Filter(rate), offset = Math.round(start * rate), width = type === 'bandpass' ? q : 10 ** (q / 20)
  for (let i = 0; i < Math.round(seconds * rate); i++) {
    const t = i / rate
    if (i % 16 === 0) filter.set(type, hz(t), width)
    samples[offset + i] += .9 * level(t) * filter.step(random() * 2 - 1)
  }
}
/** From one frequency to another in `seconds`, by as many tones every moment. */
export const slide = (from, to, seconds) => t => from * (to / from) ** Math.min(1, t / seconds)
/** Up in a line, then down by as many dB every moment. */
export const swell = (gain, attack, seconds, end = .0001) => t => t < attack ? gain * t / attack : gain * (end / gain) ** ((t - attack) / (seconds - attack))
