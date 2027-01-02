import { insideOutline } from './grass-length.js'
import { noise, random } from './noise.js'

// Where things that grow wild stand: weeds, thickets, whatever comes up by itself. Metres.
const { exp, hypot, max, min } = Math, TAU = 2*Math.PI
const clamp = x => min(1, max(0, x)), lerp = (a, b, t) => a + (b - a)*t

/**
 * Places along lines or inside an outline, the same every time: { x, z, turn, size, rank } with `name` from `mixture`, which is { name: share }.
 * `lines` is a list of lines, each a list of [x, z]. They are `width` across, to one side of the line where `side` is 1
 * or −1. Each kind stands in patches about `patch` across. `per` is how many stand on a square
 * metre, or a function of the name, and `where(x, z)` says how much of that, 0–1.
 */
export function scatter({ outline, lines, width = .4, side = 0, per, mixture, where, patch = 1.8, seed = 1 }) {
  if (!outline === !lines) throw RangeError('Give either an outline or lines')
  const good = list => Array.isArray(list) && list.every(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  if (outline ? !good(outline) || outline.length < 3 : !Array.isArray(lines) || !lines.every(l => good(l) && l.length > 1)) throw RangeError('An outline needs three corners [x, z] and a line two')
  const r = random(seed*7919 + 77), out = [], many = typeof per === 'function' ? per : () => per, names = Object.keys(mixture), strip = max(width, .1)
  /** Kinds stand in patches of their own: which one has this place. */
  const own = (x, z, pick) => { const g = names.map((name, k) => mixture[name]*exp(2.6*noise(x/patch + 17*k, z/patch - 9*k, seed*1.7))), sum = g.reduce((a, b) => a + b, 0); let t = pick*sum; for (let k = 0; k < names.length; k++) if ((t -= g[k]) <= 0) return names[k]; return names.at(-1) }
  if (!names.length || !names.every(n => many(n) > 0 && many(n) < 1e4 && mixture[n] > 0)) throw RangeError('Each kind needs a share and how many stand on a square metre')
  const most = max(...names.map(many)), take = (x, z) => {
    const a = r(), b = r(), c = r(), d = r(), e = r(), name = own(x, z, a)
    // Denser here, thinner there.
    const thick = clamp(.8 + .75*noise(x*1.3, z*1.3, seed + 40))*(where ? clamp(where(x, z)) : 1)
    if (b < thick*many(name)/most) out.push({ name, x, z, turn: TAU*c, size: .72 + .42*d + .14*noise(x*.8, z*.8, seed + 9), rank: e })
  }
  if (outline) {
    const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]), x0 = min(...xs), x1 = max(...xs), z0 = min(...zs), z1 = max(...zs), step = 1/Math.sqrt(most*1.25)
    for (let z = z0; z < z1; z += step) for (let x = x0; x < x1; x += step) { const X = x + step*r(), Z = z + step*r(); if (insideOutline(outline, X, Z) > 0) take(X, Z) }
  } else for (const line of lines) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], long = hypot(b[0] - a[0], b[1] - a[1]), count = long*strip*most*1.25, n = [-(b[1] - a[1])/long, (b[0] - a[0])/long]
    for (let k = 0; k < count; k++) { const t = (k + r())/count, d = side ? side*width*r()**1.8 : width*(r() - .5); take(lerp(a[0], b[0], t) + n[0]*d, lerp(a[1], b[1], t) + n[1]*d) }
  }
  return out
}
