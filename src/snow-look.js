import { Color } from 'three'
import { random } from './noise.js'

// How snow looks, the same in a saved piece and in the shader of a running app. Metres.

const { PI, abs, max, min, sin } = Math
const linear = hex => new Color(hex).toArray()
/** Light leaves a hollow in snow bluer and darker, and what is trodden is a little greyer and shinier than what has just fallen. */
export const look = { fresh: linear(0xf3f6fb), packed: linear(0xe0e8f2), hollow: [.5, .64, .86], rough: .93, shiny: .46 }
/** Where less than this is left, the ground shows. */
export const thin = [.0008, .0035]

/** How the wind has left the snow: −1 to 1. */
export const drift = (x, z) => .5*sin(x*3.1 + 1.7*sin(z*2.3)) + .3*sin(z*7.7 + 1.3*sin(x*5.9) + 1) + .2*sin(x*19 + z*13 + 2*sin(z*11))
export const driftGLSL = 'float snowDrift(vec2 p) { return .5*sin(p.x*3.1 + 1.7*sin(p.y*2.3)) + .3*sin(p.y*7.7 + 1.3*sin(p.x*5.9) + 1.) + .2*sin(p.x*19. + p.y*13. + 2.*sin(p.y*11.)); }'
/** How high the wind's waves are in snow of this depth. */
export const driftOf = deep => .05*min(deep, .12)

let grained
/** Grains of snow as a small picture that repeats: heights from −1 to 1, `grainCells` squared over `grainSize` metres. */
export function grain() {
  if (grained) return grained
  const n = grainCells, rnd = random(97), white = () => Float32Array.from({ length: n*n }, () => rnd()*2 - 1)
  const soft = (a, r) => {
    for (let q = 0; q < 2; q++) { const b = new Float32Array(n*n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let k = -r; k <= r; k++) b[j*n + i] += q ? a[((j + k + n) % n)*n + i] : a[j*n + (i + k + n) % n]; a = b }
    const top = a.reduce((m, v) => max(m, abs(v)), 0)
    return a.map(v => v/top)
  }
  const [a, b, c] = [1, 3, 7].map(r => soft(white(), r))
  return grained = a.map((v, i) => .3*v + .35*b[i] + .35*c[i])
}
export const grainSize = .32, grainCells = 128
/** Where the light is asked about round a point, to tell how hollow it lies: [how far, how much it counts]. */
export const rings = [[.02, .55], [.055, .45]], around = Array.from({ length: 8 }, (_, i) => [Math.cos(i*PI/4), Math.sin(i*PI/4)])
