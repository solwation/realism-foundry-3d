import { Color } from 'three'
import { ages, bodyOf, breeds, partsOf } from './cat-body.js'
import { coats, eyeColours, masks } from './cat-coat.js'
import { animalSteps } from './four-legs.js'
import { lithe, resting } from './four-legs-rig.js'
import { drain } from './steps.js'

export { collarColours } from './four-legs.js'

export const poses = {
  standing: {}, sitting: { hips: 0 }, lying: { hips: 0, chest: 0 }, sleeping: { hips: 0, chest: 0, curl: 1, eyes: 0 },
  grooming: { hips: 0, groom: 1, eyes: .5 }, stalking: { crouch: 1, tail: -.2 }, climbing: { climb: 1 }, carried: { hips: 0, held: 1 }
}
/** Every movement of a standing cat. setPose({ ...standing, ...state }) leaves the pose that the cat was made in. */
export const standing = { ...resting, ...lithe }
const wave = t => (1 - Math.cos(2*Math.PI*t))/2
/** From 0 to 1 between the moments a and b, starting and ending softly. */
const from = (t, a, b) => { const k = Math.min(1, Math.max(0, (t - a)/(b - a))); return k*k*(3 - 2*k) }
/** Up and down again between a and b. */
const nudge = (t, a, b) => Math.sin(Math.PI*Math.min(1, Math.max(0, (t - a)/(b - a))))**2
/** A cat looks in quick turns with rests between them: to its left, to its right and back. */
const glance = t => from(t, .04, .16) - 2*from(t, .42, .58) + from(t, .84, .97)
/** What a cat does: [seconds, state at t from 0 to 1, loops]. The Studio plays them, and `motions: 'all'` keeps them in the GLB for any other engine.
 * A looping motion ends as it starts. It stays in place: move the cat `stride(run)` metres for each stride. */
export const motions = {
  Walk: [.78, t => ({ strides: 1 + t }), true],
  Trot: [.44, t => ({ run: .5, strides: 1 + t }), true],
  Run: [.34, t => ({ run: 1, strides: 1 + t }), true],
  Stalk: [1.6, t => ({ crouch: 1, tail: -.2, strides: 1 + t }), true],
  // A walk to the left. Turn the cat by `veer` radians for each stride as well.
  Turn: [.84, t => ({ veer: .8, strides: 1 + t }), true],
  Climb: [.8, t => ({ climb: 1, strides: 1 + t }), true],
  'Tail up': [2.4, t => ({ tail: 1, wag: .12*Math.sin(2*Math.PI*t) }), true],
  // The ears are there before the head.
  'Look around': [5, t => ({ turn: .7*glance(t), tilt: .12*glance(t - .02), earLeft: .5*Math.max(0, glance(t + .03)), earRight: .5*Math.max(0, -glance(t + .03)) }), true],
  Blink: [3, t => ({ eyes: Math.min(1, 14*Math.abs(t - .5)) }), true],
  // The chest goes down first, then the tail comes up and the eyes close.
  Stretch: [3, t => ({ chest: 1 - .85*(from(t, .02, .4) - from(t, .62, .95)), tail: .7*(from(t, .14, .5) - from(t, .7, 1)), nod: -.2*nudge(t, .2, .8), eyes: 1 - .7*nudge(t, .25, .75) }), true],
  // It looks where it is going to sit, lowers its hips, settles, and lays the tail round its paws last.
  Sit: [1.4, t => ({ nod: .16*nudge(t, 0, .5), hips: 1 - from(t, .1, .7), chest: 1 - .05*nudge(t, .55, .95), wrap: from(t, .55, 1), earLeft: .2*nudge(t, .3, .8), earRight: .2*nudge(t, .4, .9) })],
  Groom: [1.5, t => ({ hips: 0, groom: 1, lick: wave(t), eyes: .5, jaw: .25*(1 - wave(t)) }), true],
  // The mouth stays at the ground while the head nods over the food.
  Eat: [.8, t => ({ eat: 1 - .1*wave(t), jaw: .5*wave(t), eyes: .6 }), true],
  Swat: [.7, t => ({ hips: 0, swat: Math.sin(Math.PI*t)**2, nod: .2*Math.sin(Math.PI*t)**2, tilt: .3*Math.sin(Math.PI*t)**2 })],
  // It lies low and shifts its hips from side to side, leaps at .4 of the time, and lands on bent legs.
  Pounce: [1.3, t => ({ crouch: from(t, 0, .1)*(1 - from(t, .36, .5)) + .4*nudge(t, .72, 1), wiggle: Math.sin(2*Math.PI*(t - .1)/.17)*nudge(t, .1, .4), pounce: from(t, .38, .54)*(1 - from(t, .6, .8)),
    tail: -.25*from(t, 0, .15)*(1 - from(t, .4, .55)) + .5*nudge(t, .45, .95), wag: .15*Math.sin(2*Math.PI*(t - .15)/.17)*nudge(t, .1, .4), nod: -.15*nudge(t, .1, .5), earLeft: -.1*from(t, 0, .1)*(1 - from(t, .9, 1)), earRight: -.1*from(t, 0, .1)*(1 - from(t, .9, 1)) })],
  // Hips, then chest, and then it rolls from the hips to the head. The eyes close last.
  'Curl up': [3.4, t => ({ nod: .14*nudge(t, 0, .3), hips: 1 - from(t, .03, .36), chest: 1 - from(t, .2, .5), curl: from(t, .42, .9), eyes: 1 - .5*from(t, .5, .7) - .5*from(t, .85, 1) })],
  Sleep: [3.6, t => ({ hips: 0, chest: 0, curl: 1, eyes: 0, breath: .003*wave(t) }), true],
  Carried: [3, t => ({ hips: 0, held: 1, turn: .2*Math.sin(2*Math.PI*t), wag: .15*Math.sin(2*Math.PI*t) }), true]
}
/** How wide the pupils are: thin slits in the sun, almost round in the dark or at play. */
export const pupils = { usual: { slit: .34, tall: 1.35 }, slits: { slit: .13, tall: 1.4 }, round: { slit: 1.4, tall: 1.4 } }
const kind = {
  name: 'Cat', lithe: true, whiskers: true, breeds, partsOf, coats, masks, poses, bodyOf,
  defaults: { breed: 'shorthair', age: 'adult', eyes: 'usual', pupils: 'usual', motions: 'none', meshes: 'merged' }, choices: { age: ages, eyes: eyeColours, pupils, motions: { none: 1, all: 1 } }, motions,
  skinOf: ({ breed, age }) => breed + ' ' + age,
  // The eyes of a kitten are still on their way from blue.
  coloursOf: (coat, { eyes, age }) => ({ ...coat, ...age === 'kitten' && coat.young && { layers: coat.young }, eye: eyes !== 'usual' ? eyeColours[eyes] : age === 'kitten' ? new Color(coat.eye).lerp(new Color(0x3d4f60), .95).getHex() : coat.eye }),
  // A kitten looks at everything with wide pupils.
  eyeOf: o => o.pupils === 'usual' && o.age === 'kitten' ? { slit: 1.35, tall: 1.35 } : pupils[o.pupils],
  eye: { thin: .7, aside: .07, liner: [1, 1, 1, .8, .25, .05, 0] }
}

/** One cat, facing +Z with the paws on Y=0. Returns { root, joints, setPose, withers, nose, box, stride }.
 * joints holds the named bones. setPose moves the whole cat and keeps its feet on the ground.
 * nose() is where the tip of its nose is in the world. stride(run) is how far it comes in one stride, in metres. */
export function cat(options) { return drain(catSteps(options)) }

/** The same cat for a host that spreads the work over several frames. It yields wherever `spent()` is true.
 * `made` is what `catSkinSteps` in cat-skin.js made of the same breed, age and detail, perhaps in a worker. */
export const catSteps = (options, spent, made) => animalSteps(kind, options, spent, made)
