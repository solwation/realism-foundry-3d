import { breeds, partsOf } from './dog-body.js'
import { coats, masks } from './dog-coat.js'
import { animalSteps } from './four-legs.js'
import { drain } from './steps.js'

export { collarColours } from './four-legs.js'

export const poses = {
  standing: {}, sitting: { hips: 0 }, lying: { hips: 0, chest: 0 }, sleeping: { hips: 0, chest: 0, look: 0, eyes: 0 }
}
const kind = {
  name: 'Dog', sleek: true, breeds, partsOf, coats, masks, poses,
  defaults: { breed: 'beagle', collar: 'leather' },
  bodyOf: ({ breed }) => breeds[breed], skinOf: ({ breed }) => breed
}

/** One dog, facing +Z with the paws on Y=0. Returns { root, joints, setPose, withers, box }.
 * joints holds the named bones. setPose moves the whole dog and keeps its feet on the ground. */
export function dog(options) { return drain(dogSteps(options)) }

/** The same dog for a host that spreads the work over several frames. It yields wherever `spent()` is true.
 * `made` is what `dogSkinSteps` in dog-skin.js made of the same breed and detail, a good half of the work, perhaps in a worker. */
export const dogSteps = (options, spent, made) => animalSteps(kind, options, spent, made)
