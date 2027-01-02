import { Filter, ring, seeded, smooth, TAU } from './sound-parts.js'
import { calls } from './short-sounds.js'

// Small sounds of a home and a garden: food, paper, cloth, things that break, a spade, a hedgehog and a squirrel. Each is
// written into `samples` from `at` seconds, like those in short-sounds.js. The levels between them are right as they are.

/** What is done with a sheet of paper: handled, crumpled into a ball, dropped as a ball, or taped up. */
export const paperMoves = ['rustle', 'crumple', 'drop', 'tape']
export const brittle = ['glass', 'china']

export const homely = {
  /** A bite, its crumbs, and three chews. Crisp things crunch more. */
  bite(samples, rate, random, at, vary, { crunch }) {
    const { noise } = calls(samples, rate, random, at, .74 * crunch)
    noise(0, .06, 2600, .7, .3, .002)
    for (let i = 0; i < 6; i++) noise(.03 + i * .012, .012, 2200, 1, .01 + .24 * random(), .001, 'highpass')
    for (let i = 0; i < 3; i++) noise(.25 + i * .22, .09, 500, 1, .18, .02, 'lowpass')
  },
  /** A knife through something crisp and onto a wooden board. */
  chop(samples, rate, random, at) {
    // The timing takes one draw from the 25 ms attack. Use a separate stream for the cut to keep later shots unchanged.
    const first = random(), cut = seeded(first * 0x100000000)
    const { tone, noise } = calls(samples, rate, random, at, .63)
    const hit = .027 + .036 * first, weight = .85 + .3 * cut()
    const snap = calls(samples, rate, cut, at, .62)
    for (let i = 0; i < 6; i++) {
      const t = hit * (i + cut()) / 7
      snap.noise(t, .019, 4300 + cut() * 3200, 1, .09 + cut() * .34, .0005)
    }
    noise(hit, .025 - 1 / rate, 2900, 1.8, .36 * weight, .001)
    noise(hit, .06, 1350, 1.1, .23, .0015)
    tone(hit, .046, 720, 710, .068 * weight)
    tone(hit, .061, 340, 330, .032 * weight)
  },
  /** Ground coffee that slides off a scoop. */
  'scoop-grounds'(samples, rate, random, at) {
    const { noise } = calls(samples, rate, random, at, .5)
    const filter = new Filter(rate, 'bandpass', 5800, .65)
    const offset = Math.round(at * rate)
    const flutter = 4 + 4 * random()
    // The stream builds while the scoop tips and thins as the last grains slide off.
    for (let i = 1; i < Math.round(.45 * rate); i++) {
      const t = i / rate
      const flow = smooth(t / .12) * smooth((.45 - t) / .23)
      samples[offset + i] += .012 * filter.step(2 * random() - 1) * flow * (1 + .26 * Math.sin(TAU * flutter * t))
    }
    for (let i = 0; i < 10; i++) noise(random() * .45, .015, 3000, 1, .002 + .032 * random(), .001, 'highpass')
  },
  /** Frozen chips out of a crinkling bag and into a basket. */
  'pour-frozen'(samples, rate, random, at) {
    const { noise } = calls(samples, rate, random, at, .67)
    noise(0, .7, 3200, .6, .08, .05)
    // The first sticks hit the bare basket. Later ones land on a growing layer of chips.
    for (let i = 0; i < 26; i++) {
      const t = .15 + random() * .6, pitch = random(), weight = .08 + .12 * random()
      noise(t, .02, 680 + pitch * pitch * 2640, 1.65, .91 * weight, .001)
      ring(samples, rate, at + t, 485 + pitch * 60, .006, .062 * weight * (1 - t))
    }
  },
  /** Something brittle on a hard floor. Glass rings as it scatters, china is duller. */
  shatter(samples, rate, random, at, vary, { material }) {
    const glass = material === 'glass', { tone, noise } = calls(samples, rate, random, at)
    noise(0, .09, glass ? 2500 : 1200, 1, .7, .001, 'highpass')
    noise(0, .05, glass ? 1200 : 700, 1, .35, .001, 'lowpass')
    for (let i = 0; i < 14; i++) {
      const t = .02 + random() * .45 * (i / 14 + .3)
      if (glass) tone(t, .05 + random() * .08, 2800 + random() * 4500, 2600 + random() * 4000, .05 + random() * .06)
      noise(t, .03, (glass ? 4000 : 2200) + random() * 3000, 4, glass ? .2 : .3)
    }
  },
  paper(samples, rate, random, at, vary, { move }) {
    const { noise } = calls(samples, rate, random, at, { rustle: .58, crumple: .66, drop: .5, tape: .7 }[move])
    if (move === 'rustle') for (let i = 0; i < 4; i++) noise(i * .05 + random() * .03, .07, 3000 + random() * 2500, .8, .12)
    if (move === 'crumple') for (let i = 0; i < 14; i++) noise(i * .04 + random() * .03, .05, 1800 + random() * 4000, .9, .1 + random() * .08)
    if (move === 'drop') noise(0, .04, 1500, .7, .08)
    if (move === 'tape') {
      noise(0, .16, 2500, 1, .14, .01, 'highpass')
      for (let i = 0; i < 4; i++) noise(.22 + i * .09, .03, 900, 1, .18, .005, 'lowpass')
    }
  },
  /** One stroke of a crayon, sharper and louder the faster it goes. */
  crayon(samples, rate, random, at, vary, { speed }) {
    calls(samples, rate, random, at, .52).noise(0, .12, 2800 + 1500 * speed, .9, .05 + .08 * speed, .01)
  },
  /** Somebody sits down in a sofa or gets up from a bed: the cloth, and a low creak. */
  cushion(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .69)
    noise(0, .4, 900, .7, .16, .1)
    tone(.15, .2, 140, 95, .04, 'triangle')
  },
  /** A spray can, in short bursts. */
  spray(samples, rate, random, at) {
    calls(samples, rate, random, at, .6).noise(0, .3, 4200, 1, .14, .02, 'highpass')
  },
  /** Something wet and soft against a wall. */
  splat(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .76)
    noise(0, .12, 1400, 1, .35, .002, 'lowpass')
    tone(0, .08, 320, 90, .15)
  },
  /** Two feet and a body after a jump, from a soft one to a hard fall. */
  landing(samples, rate, random, at, vary, { force }) {
    const { tone, noise } = calls(samples, rate, random, at, .34 + .5 * force)
    tone(0, .12 + .2 * force, 120 - 30 * force, 35, .5 + .5 * force)
    noise(0, .08 + .15 * force, 500 + 400 * force, 1, .3 + .5 * force, .005, 'lowpass')
    if (force > .5) noise(.02, .25, 1800, .6, .12 * force)
  },
  /** A spade in a lawn: the turf tears, then loose earth falls. */
  dig(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .9)
    noise(0, .16, 520 + random() * 160, .8, .4, .01)
    tone(0, .09, 120, 70, .16, 'triangle')
    for (let i = 0; i < 9; i++) noise(.22 + random() * .25, .03, 700 + random() * 1300, 1.2, .05 + .08 * random(), .003)
  },
  /** A hedgehog that snuffles in the grass: a few short breaths through the nose. */
  'hedgehog-snuffle'(samples, rate, random, at) {
    const breaths = 3 + Math.floor(random() * 4)
    let start = at + .01
    for (let i = 0; i < breaths; i++) {
      const pace = random(), colour = random()
      const throat = new Filter(rate, 'bandpass', 310 + 170 * colour, 1.25)
      const nose = new Filter(rate, 'bandpass', 850 + 640 * pace, 1.7)
      const offset = Math.round(start * rate), gain = .013 * (.65 + .55 * pace)
      // Draw the air at half rate. An overlapping 180 ms breath uses exactly as many
      // random samples as the old 90 ms tap, keeping the next take on the sheet intact.
      let air = 0
      for (let j = 0; j < Math.round(.09 * rate); j++) {
        const next = 2 * random() - 1
        const t = 2 * j / rate
        const body = smooth(t / .035) * smooth((.18 - t) / .095)
        const sniff = smooth(t / (.035 + colour * .04)) * smooth((.12 - t) / .07)
        // Uneven flutter as the nostrils draw in air, strongest at the start of the sniff.
        const pulse = Math.sin(TAU * t * (28 + 26 * colour + 55 * t))
        const pressure = gain * (1 + .68 * sniff * pulse)
        for (let k = 0; k < 2; k++) {
          const x = k ? next : (air + next) / 2
          samples[offset + 2 * j + k] += pressure * (body * throat.step(x) + .72 * sniff * nose.step(x))
        }
        air = next
      }
      start += .108 + .062 * pace
    }
  },
  /** A squirrel that is pleased with a nut: three short rising chirps. */
  'squirrel-chirp'(samples, rate, random, at, vary, { pitch }) {
    const { tone } = calls(samples, rate, random, at, .5), hz = 3600 * pitch * (.94 + .12 * random())
    for (let i = 0; i < 3; i++) {
      const note = i % 2 ? hz * 1.06 : hz
      tone(i * .075, .06, note, note * 1.35, .6)
    }
  }
}
