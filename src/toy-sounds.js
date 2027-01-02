import { calls } from './short-sounds.js'
import { cyclic, each, Filter, lerp, sawWave, TAU } from './sound-parts.js'

// Toys and games: a light sabre, a blaster with foam darts, balls, billiards and soft toys. Each short one is written into
// `samples` from `at` seconds, like those in short-sounds.js.
// The levels between them are right as they are. Hiss gets a little back of what the sound sheet takes from its highs. `force` and `speed` go from 0 to 1.

const contacts = { tip: 1450, ball: 2100, rail: 480, pocket: 130 }
export const billiardContacts = Object.keys(contacts)
/** The magazine pressed home, let out, or dropped on the floor. */
export const magazineMoves = ['in', 'out', 'drop']

export const toys = {
  /** A light sabre lit: a click, and a growl that rises with the blade. */
  'sabre-on'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .9)
    noise(0, .05, 2500, 1, .3, .005, 'highpass')
    tone(0, .35, 80, 140, .12, 'saw')
    noise(.02, .3, 1800, 1, .15, .05)
  },
  /** The blade drawn back in: the growl falls. */
  'sabre-off'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .9)
    tone(0, .3, 140, 50, .1, 'saw')
    noise(0, .25, 1200, 1, .1)
  },
  /** A swing, louder and higher with its speed. */
  'sabre-swing'(samples, rate, random, at, vary, { speed }) {
    const { tone, noise } = calls(samples, rate, random, at, .9)
    noise(0, .28, 500 + 900 * speed, 1.2, .12 + .18 * speed, .06)
    tone(0, .25, 110 + 60 * speed, 80, .05 + .05 * speed, 'saw')
  },
  /** The blade against something: it fries and spits. */
  'sabre-sizzle'(samples, rate, random, at) {
    const { noise } = calls(samples, rate, random, at, 1.35)
    noise(0, .45, 3200, 1, .22, .01, 'highpass')
    noise(0, .2, 900, .8, .18)
    for (let i = 0; i < 6; i++) noise(random() * .35, .02, 2000, 1, .3 + random() * .2, .001, 'highpass')
  },
  /** A foam dart let go: the spring's thump, and the air after the dart. */
  'blaster-shot'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .8)
    noise(0, .05, 900, 1, .35, .005, 'lowpass')
    tone(0, .07, 260, 120, .12, 'triangle')
    noise(.03, .2, 1600, 1, .08, .02)
  },
  'blaster-magazine'(samples, rate, random, at, vary, { move }) {
    const { tone, noise } = calls(samples, rate, random, at, move === 'in' ? .8 : move === 'out' ? .7 : .6)
    if (move === 'in') {
      noise(0, .03, 3200, 4, .35)
      noise(.09, .03, 2400, 4, .3)
      tone(.09, .03, 1400, 900, .05, 'square')
    } else if (move === 'out') {
      noise(0, .05, 2600, 3, .25)
      tone(.02, .04, 900, 600, .05, 'square')
    } else for (const t of [0, .07, .12]) noise(t, .05, 1800 + 4000 * t, 2, .25 - t)
  },
  /** A ball full of air on a hard floor. */
  'ball-bounce'(samples, rate, random, at, vary, { force }) {
    const { tone, noise } = calls(samples, rate, random, at, .9 * force)
    tone(0, .14, 150, 75, .4)
    noise(0, .04, 700, 1, .3, .001, 'lowpass')
  },
  /** A ball through a net. */
  'net-swish'(samples, rate, random, at) {
    const { noise } = calls(samples, rate, random, at, 1.1)
    noise(0, .35, 2600, .7, .3, .04)
    noise(.05, .25, 4000, 1, .12, .03, 'highpass')
  },
  /** The tip of a cue, a ball or a cushion against a ball, or a ball that drops and rattles in its pocket. */
  billiard(samples, rate, random, at, vary, { contact, force }) {
    const { tone, noise } = calls(samples, rate, random, at, .75 * force)
    const hz = contacts[contact], pocket = contact === 'pocket', seconds = pocket ? .12 : .045
    tone(0, seconds, hz, hz * .6, .35, 'triangle')
    noise(0, seconds, hz, 1, pocket ? .3 : .14)
    if (pocket) noise(.045, .08, 720, 1, .24)
  },
  /** A soft toy squeezed until it squeaks twice. */
  'toy-squeak'(samples, rate, random, at, vary, { pitch }) {
    const { tone, noise } = calls(samples, rate, random, at, .9), p = pitch * vary()
    noise(0, .3, 700, 1, .16, .08, 'lowpass')
    tone(.12, .11, 950 * p, 1500 * p, .09, 'triangle')
    tone(.26, .16, 1150 * p, 1900 * p, .08, 'triangle')
  },
  /** A soft toy picked up or put down. */
  'toy-plush'(samples, rate, random, at) {
    const { tone, noise } = calls(samples, rate, random, at, .8)
    noise(0, .16, 900, 1, .18, .02, 'lowpass')
    tone(0, .1, 140, 80, .08)
  }
}

/** Seconds of hum before it goes round. Both notes then end on whole turns at every speed. */
export const humLoop = 2
/** A lit sabre: two notes that beat against each other. They rise and grow with the speed of the blade. */
export function* sabreHum({ speed }, random, rate, spent) {
  const samples = new Float32Array(humLoop * rate), low = new Filter(rate, 'lowpass', 420, 10 ** .05)
  const notes = [lerp(90, 130, speed), lerp(92.5, 134.5, speed)].map(hz => ({ turns: Math.round(hz * humLoop), from: random() * TAU }))
  const harmonics = Math.floor(rate / 2 / (notes[1].turns / humLoop)), level = .8 * .7 * (.06 + .06 * speed)
  yield* each(samples.length, i => {
    for (const { turns, from } of notes) samples[i] += level * sawWave(from + TAU * turns * i / samples.length, harmonics)
  }, spent)
  yield* cyclic(samples, rate, x => low.step(x), .25, spent)
  return { channels: [samples] }
}
