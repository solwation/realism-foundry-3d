import { breeds, partsOf } from './dog-body.js'
import { hideSteps } from './four-legs-skin.js'
import { never } from './steps.js'

export { details, jointNames } from './four-legs-skin.js'

/** The skin of a breed of dog in plain numbers, as `hideSteps` describes. Nothing here needs Three.js, so a worker can do it. */
export function* dogSkinSteps({ breed, detail = 'full' }, spent = never) {
  if (!Object.hasOwn(breeds, breed)) throw RangeError('Unknown breed: ' + breed)
  return { breed, ...yield* hideSteps({ partsOf }, breeds[breed], detail, spent) }
}
