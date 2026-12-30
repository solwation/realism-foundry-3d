import { Matrix4, Quaternion, Vector2, Vector3 } from 'three'

// How a drink moves with its glass and ages as it stands. No model here: only numbers from
// the glass's matrix and a clock, so a still clock leaves a level, fresh drink.

/** The surface's own wobble in Hz, its damping ratio, the steepest slope, the hardest push (m/s²) and the longest step (s). */
export const SLOSH = { hz: 2.2, damping: .2, max: .5, push: 25, step: .1 }
/** The ring on the surface when a glass is set down: Hz, damping ratio, metres per m/s², the highest it gets and the longest step (s). */
export const RIPPLE = { hz: 5.5, damping: .5, gain: .0006, max: .0012, step: 1 / 120 }
const GRAVITY = 9.81

/** Follows one glass. `step(matrixWorld, seconds, most)` once a frame gives the slope of the surface toward
 *  the glass's own x and z (`tilt`) and the height of the ring in its middle (`ripple`, metres). */
export function sloshing() {
  const tilt = new Vector2(), speed = new Vector2(), goal = new Vector2(), position = new Vector3(), last = new Vector3()
  const velocity = new Vector3(), before = new Vector3(), push = new Vector3(), up = new Vector3(), scale = new Vector3(), turn = new Quaternion()
  const omega = 2 * Math.PI * SLOSH.hz, quick = 2 * Math.PI * RIPPLE.hz
  let clock = NaN, seen = 0, ring = 0, rise = 0
  const within = (v, most) => v.length() > most ? v.setLength(most) : v
  // The slope of a surface square to the world direction `up`, in the glass's own frame.
  function slope(into, most) {
    up.applyQuaternion(turn.invert())
    const y = Math.max(.05, up.y)
    into.set(-up.x / y * Math.sign(scale.x), -up.z / y * Math.sign(scale.z))
    return within(into, most)
  }
  return {
    tilt,
    get ripple() { return RIPPLE.max * Math.tanh(ring / RIPPLE.max) },
    step(world, seconds, most = SLOSH.max) {
      if (!(world instanceof Matrix4)) throw TypeError('Expected the matrix of the glass')
      world.decompose(position, turn, scale)
      const dt = seconds - clock
      clock = seconds
      if (!Number.isFinite(seconds) || !(dt > 0) || dt > SLOSH.step) {
        seen = ring = rise = 0
        speed.set(0, 0)
        up.set(0, 1, 0)
        slope(tilt, most)
        last.copy(position)
        return this
      }
      velocity.subVectors(position, last).divideScalar(dt)
      last.copy(position)
      push.set(0, 0, 0)
      if (seen++) push.subVectors(velocity, before).divideScalar(dt)
      if (push.length() > SLOSH.push) push.setLength(SLOSH.push)
      before.copy(velocity)
      up.set(push.x, GRAVITY + push.y, push.z).normalize()
      slope(goal, most)
      speed.x += (omega * omega * (goal.x - tilt.x) - 2 * SLOSH.damping * omega * speed.x) * dt
      speed.y += (omega * omega * (goal.y - tilt.y) - 2 * SLOSH.damping * omega * speed.y) * dt
      within(tilt.addScaledVector(speed, dt), most)
      const parts = Math.ceil(dt / RIPPLE.step), h = dt / parts, drive = -RIPPLE.gain * push.y
      for (let i = 0; i < parts; i++) {
        rise += (quick * quick * (drive - ring) - 2 * RIPPLE.damping * quick * rise) * h
        ring += rise * h
      }
      return this
    }
  }
}

/** The part of a head that is left after `seconds`, from 1 down to .4. A coarse head stands longer than a fine one. */
export const headLeft = (seconds, coarse = .4) => seconds > 0 && seconds < Infinity ? .4 + .6 * Math.exp(-seconds / (40 * (1 + coarse))) : 1
/** How much dew a cold glass has taken from the air after `seconds`, 0 to 1. */
export const dewed = seconds => seconds > 0 && seconds < Infinity ? 1 - Math.exp(-seconds / 60) : 0
