import { Cut } from './outerwear.js'

// An adult's tailored jacket laid over the back of a seat, in mm. It is cut flat,
// back panel upwards: X to the viewer's right, Y up from the neck seam and Z off
// the seat. Then all of it is bent over the top of the back.
const tau = 2 * Math.PI, { abs, cos, exp, hypot, max, min, sign, sin, sqrt, PI } = Math
const mix = (a, b, t) => a + (b - a) * t
const ease = (x, from = 0, to = 1) => { const k = min(1, max(0, (x - from) / (to - from))); return k * k * (3 - 2 * k) }
const steps = n => Array.from({ length: n + 1 }, (_, i) => i / n)
function curve(stops, at) {
  let i = 1
  while (i < stops.length - 1 && at > stops[i][0]) i++
  const [a, b] = [stops[i - 1], stops[i]]
  return mix(a[1], b[1], ease(at, a[0], b[0]))
}
function along(points, t) {
  const k = min(points.length - 2, Math.floor(t * (points.length - 1))), f = t * (points.length - 1) - k
  const [a, b, c, d] = [-1, 0, 1, 2].map(i => points[min(points.length - 1, max(0, k + i))])
  return b.map((v, i) => .5 * (2 * v + (c[i] - a[i]) * f + (2 * a[i] - 5 * v + 4 * c[i] - d[i]) * f * f + (3 * v - a[i] - 3 * c[i] + d[i]) * f ** 3))
}
/** Rows 0 to 1, with `more` among them in place of any closer than `near`. */
const among = (rows, more, near) => {
  const extra = more.filter((v, i) => v > near && v < 1 - near && more.indexOf(v) === i).sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > near)
  return [...rows.filter((v, i) => i < 1 || i > rows.length - 2 || !extra.some(w => abs(w - v) < near)), ...extra].sort((a, b) => a - b)
}
/** How long it is from the neck seam to the hem, and how wide the top's rounded edges are at the most. */
const LONG = 715, EDGE = 42

/**
 * Over the top of a back `thick` through, whose front leans back by `lean` degrees: from so far (mm) down the cloth from
 * the middle of the top to [y, z] on the back and the way out of it. The far side is upright.
 */
function overBack(thick, lean) {
  const half = thick / 2, r = min(half, EDGE), flat = half - r, a = lean * PI / 180
  const turn = [PI / 2 - a, PI / 2]
  /** Where it bends, `n` times round each edge, so that no stretch of cloth cuts across it. */
  const bends = n => [-1, 1].flatMap(way => steps(n).map(t => way * (flat + t * r * turn[way > 0 ? 0 : 1])))
  const at = s => {
    const front = s >= 0, way = front ? 1 : -1, l = abs(s) - flat, bend = turn[front ? 0 : 1]
    if (l <= 0) return [0, s, 1, 0]
    const t = min(bend, l / r), rest = max(0, l - r * bend)
    const [n, m] = [cos(t), sin(t)]
    return [r * (n - 1) - m * rest, way * (flat + r * m + n * rest), n, way * m]
  }
  return { at, bends }
}

/** Each part's geometry by finish. `behind`: how far beyond the middle of the top its neck seam lies. */
export function laidJacketCut({ cloth, lining, under, button }, { simple, thick, lean, behind }) {
  const wool = new Cut(), n = (high, low) => simple ? low : high, path = overBack(thick, lean)
  const bends = path.bends(n(6, 3)).map(s => -s - behind)
  // Free of the back below its top edge, where it hangs in folds.
  const free = y => ease(-y - behind - thick / 2, 20, 260)
  const NECK = 70, TIP = 214, HEM = -LONG
  const top = ax => -56 * max(0, (ax - NECK) / (TIP - NECK)) ** 1.12
  const side = y => curve([[HEM, 250], [-590, 243], [-430, 229], [-250, 238], [-150, 226], [-96, 205], [-56, TIP]], y)
  const fold = (x, y) => {
    const s = x / side(y)
    return free(y) * (8.5 * ease(-y, 230, 640) * cos(9.5 * s + 1.1 * sin(y / 150)) * (1 - .5 * s * s) + 3.6 * ease(-y, 120, 300) * sin(x / 24 + y / 70) * (1 - s * s))
  }
  // The back's two halves meet in a seam, and lie over one another in the vent below it.
  const vent = y => ease(-y, 505, 520)
  const seam = (x, y) => -1.7 * exp(-((x / 2.4) ** 2)) * (1 - vent(y)) + vent(y) * (x > .3 ? 3.4 : -.6) * (1 - ease(abs(x), 30, 90))
  const face = (x, y) => {
    const s = min(1, abs(x) / side(y)), edge = (1 - s ** 5) ** .5, end = sqrt(1 - (1 - min(1, max(0, top(abs(x)) - y) / 16)) ** 2)
    // Padded shoulders and the blades below them stand up. It lies flat under the sleeves.
    const full = 9 + 6 * exp(-(((y + 120) / 95) ** 2)) * ease(abs(x), 20, 100) + 2.5 * free(y)
    return 1.4 + end * edge * mix(full, 5.5, ease(abs(x), 118, 196)) + edge * fold(x, y) * (1 - .6 * ease(abs(x), 130, 200)) + 3 * free(y) + seam(x, y) * end
  }
  const tuck = y => .6 + 2.2 * free(y)

  // The body, one closed skin: over the back panel and round under both sides.
  const near = simple ? [.006, .3, .62, .9] : [.0028, .013, .06, .15, .26, .38, .5, .62, .74, .85, .93, .98]
  const across = [1, ...[...near].reverse(), ...near.map(v => -v), -1]
  const even = simple ? [0, .012, .05, .11, .18, .27, .38, .5, .6, .7, .71, .8, .9, 1]
    : [0, .003, .01, .022, .045, ...steps(30).slice(2).map(t => mix(.0, .695, t)), .705, .715, .73, ...steps(12).slice(1).map(t => mix(.73, 1, t))]
  const down = among(even, bends.map(y => y / HEM), .004)
  const place = (u, v) => {
    const w = side(mix(-56, HEM, v)), ax = abs(u) * mix(TIP, w, ease(v, 0, .08)), x = sign(u) * ax
    return [x, mix(top(ax), HEM - 2.5 * sin(x / 37), v)]
  }
  const shade = (x, y) => .93 + .017 * fold(x, y) - .2 * exp(-((x / 2.2) ** 2)) * (1 - vent(y)) - .3 * vent(y) * exp(-(((x + 1) / 2) ** 2)) - .1 * ease(abs(x), 150, 200) * ease(-y, 90, 200)
  const rows = down.map(v => across.map(u => place(u, v)))
  const skin = rows.map(row => row.map(([x, y]) => [x, y, face(x, y), shade(x, y)]))
  // The hem turned in, and dark inside.
  const hem = skin.at(-1)
  skin.push(hem.map(([x, y, z]) => [x * .998, y - .6, mix(z, tuck(y), .55), .72]), hem.map(([x, y]) => [x * .994, y, tuck(y), .5]))
  wool.patch(cloth, across.length - 1, skin.length - 1, (u, v) => skin[Math.round(v * (skin.length - 1))][Math.round(u * (across.length - 1))])
  // Its front panels below, as they lie on the seat's back.
  const flat = n(8, 2)
  wool.patch(cloth, flat, down.length - 1, (u, v) => {
    const [x, y] = place(mix(-1, 1, u) * .994, down[Math.round(v * (down.length - 1))])
    return [x, y, tuck(y), .5]
  })

  // Empty sleeves, pressed flat, from the padded shoulder down over the sides.
  const SLEEVE = [[196, -50, 11, 12, 5], [207, -62, 15, 30, 9], [214, -96, 20, 50, 12], [219, -150, 23, 64, 13.5], [221, -250, 24, 68, 14], [218, -360, 24, 63, 13.5], [209, -470, 23, 57, 12.5], [199, -575, 22, 52, 11.5], [193, -640, 21.5, 50, 11]]
  const sleeveAt = y => {
    let [a, b] = [0, 1]
    for (let i = 0; i < 12; i++) { const t = (a + b) / 2; if (along(SLEEVE, t)[1] > y) a = t; else b = t }
    return a
  }
  for (const s of [-1, 1]) {
    const sides = n(22, 10), at = among(steps(n(40, 12)), bends.map(sleeveAt), .006), count = at.length - 1
    const crease = t => exp(-(((t - .5) / .13) ** 2)), wave = (t, c) => sin(38 * t + s + 2.4 * c)
    // A little askew, no two sleeves alike.
    const aside = t => (s > 0 ? 7 : -5) * ease(t, .25, 1)
    const point = (t, q, k = 1) => {
      const [x, y, z, a, b] = along(SLEEVE, t), c = cos(tau * q), d = sin(tau * q), lift = max(0, d)
      const bump = lift * (4.6 * crease(t) * wave(t, c) + 1.8 * sin(21 * t + 3 * c + s) * ease(t, .15, .4))
      return [s * (x - aside(t) + k * a * sign(c) * abs(c) ** .9), y - 3 * s * c, z + k * b * sign(d) * abs(d) ** .75 + bump + 5 * free(y),
        .93 + .026 * bump - .2 * (1 - lift) * ease(t, .05, .2) - .12 * ease(t, .16, 0)]
    }
    wool.patch(cloth, sides, count, (u, v) => point(at[Math.round(v * count)], s * u))
    // Turned in at the cuff, the lining dark inside.
    const inward = (from, to) => (u, v) => {
      const k = Math.round(mix(from, to, v)), [x, y, z] = point(1, s * u, [1, .975, .92, .8][k])
      return [x, y + [0, -1.6, 0, 30][k], k < 3 ? z : mix(SLEEVE.at(-1)[2] + 5 * free(y), z, .3), [.93, .86, .5, .45][k]]
    }
    wool.patch(cloth, sides, 2, inward(0, 2))
    wool.patch(lining, sides, 1, inward(2, 3))
    if (!simple) for (let i = 0; i < 4; i++) {
      // Sewn on by the back seam, each a little over the cloth.
      const y = -624 + 15.5 * i, [x, , z] = point(.975 - .03 * i, .155)
      wool.patch(button, 12, 4, (u, v) => {
        const k = Math.round(v * 4), [q, up] = [[1, -2], [1, 2.6], [.84, 3.6], [.66, 2.7], [0, 2.6]][k]
        return [x + s * 6.5 * q * cos(s * tau * u), y + 6.5 * q * sin(s * tau * u), z + up, [.7, 1, 1.5, .8, .9][k]]
      })
    }
  }

  // The collar, turned down over the back of the neck. Its stand is inside, and its ends go round to the lapels below.
  const mirror = list => [...list.slice(1).reverse().map(([x, ...p]) => [-x, ...p]), ...list]
  const [foot, roll, fall] = [
    [[0, 3, 2], [38, 2, 2], [66, -4, 2], [82, -14, 2], [95, -25, 1.5]],
    [[0, 9, 25], [40, 8, 25], [71, 1, 22], [89, -11, 15], [101, -24, 7]],
    [[0, -41, 17.5], [45, -40, 18], [84, -41, 18.5], [107, -45, 17], [119, -47, 8]],
  ].map(mirror)
  wool.sheet(under, steps(n(28, 12)).map(u => 1 - u), steps(n(10, 4)), (u, v) => {
    const B = along(foot, u), R = along(roll, u), F = along(fall, u), l = hypot(F[0] - R[0], F[1] - R[1]) || 1
    const o = [(R[0] - F[0]) / l, (R[1] - F[1]) / l]
    return along([B, [R[0] + 1.5 * o[0], R[1] + 1.5 * o[1], R[2] * .62], R, [mix(R[0], F[0], .35), mix(R[1], F[1], .35), mix(R[2], F[2], .35) + 3.5], F], v)
  }, 2.6, (u, v) => mix(.62, 1.02, ease(v, .1, .5)))

  // Bent over the back.
  const p = wool.position
  for (let i = 0; i < p.length; i += 3) {
    const h = p[i + 2] * 1000, [y, z, ny, nz] = path.at(-p[i + 1] * 1000 - behind)
    p[i + 1] = (y + ny * h) / 1000
    p[i + 2] = (z + nz * h) / 1000
  }
  return { parts: { wool }, ends: [] }
}
