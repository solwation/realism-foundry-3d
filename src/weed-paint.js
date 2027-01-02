// The pictures that weeds are made of: one leaf, sprig or flower in each square, as pixels. A leaf is stretched to fill its
// square, and its card gives it its real width. Leaves are pale, since the plant's own colours dye them.
import { noise, random } from './noise.js'
import { Sheet } from './tree-paint.js'

const { abs, ceil, cos, floor, max, min, PI, round, sin, sqrt } = Math, TAU = 2*PI
const clamp = x => min(1, max(0, x)), lerp = (a, b, t) => a + (b - a)*t, smooth = (a, b, x) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const rgb = hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => v/255), mix = (a, b, t) => a.map((v, k) => lerp(v, b[k], t))

/**
 * Half a leaf from its stalk (0) to its tip (1), its widest place at 1. `teeth` and `deep` cut its edge, `veins` is how many
 * side veins it has, or `along` how many that follow its length. `lobes` are cut almost to the middle, and lean by `back`.
 */
const leaves = {
  nettle: { edge: [[0, .1], [.005, .6], [.08, .93], [.24, 1], [.45, .86], [.68, .55], [.88, .2], [1, 0]], teeth: 13, deep: .17, veins: 7 },
  thistle: { edge: [[0, .25], [.2, .75], [.5, 1], [.8, .7], [1, 0]], lobes: 7, cut: .62, back: -.03, sharp: true, veins: 7 },
  dock: { edge: [[0, .12], [.03, .6], [.1, .84], [.28, 1], [.52, .97], [.74, .78], [.9, .5], [.97, .26], [1, 0]], wavy: .07, veins: 11, rib: 1.9 },
  elder: { edge: [[0, .1], [.05, .55], [.2, .93], [.38, 1], [.6, .78], [.82, .38], [1, 0]], teeth: 15, deep: .1, veins: 6 },
  dandelion: { edge: [[0, .2], [.3, .42], [.6, .72], [.82, 1], [.94, .7], [1, 0]], lobes: 6, cut: .72, back: .09, sharp: true, veins: 6, rib: 2.2 },
  plantain: { edge: [[0, .1], [.15, .09], [.27, .12], [.33, .36], [.44, .82], [.6, 1], [.78, .86], [.92, .5], [1, 0]], along: 2, wavy: .05, rib: 1.2 },
  blade: { edge: [[0, .8], [.3, 1], [.7, .8], [.93, .5], [1, 0]], along: 1 }
}

function half({ edge, teeth, deep, wavy, lobes, cut, back, sharp }) {
  const at = x => { let i = 0; while (i < edge.length - 2 && x > edge[i + 1][0]) i++; const [a, b] = [edge[i], edge[i + 1]], c = edge[max(0, i - 1)][1], d = edge[min(edge.length - 1, i + 2)][1], t = (x - a[0])/(b[0] - a[0]); return max(0, .5*(2*a[1] + (b[1] - c)*t + (2*c - 5*a[1] + 4*b[1] - d)*t*t + (3*a[1] - c - 3*b[1] + d)*t*t*t)) }
  const out = []
  if (lobes) {
    // Each lobe rises to its point and falls back to the rib.
    for (let k = 0; k < lobes; k++) {
      const a = .04 + .96*k/lobes, b = .04 + .96*(k + 1)/lobes, mid = (a + b)/2, inner = x => at(clamp(x))*(1 - cut*(1 - .5*smooth(.75, 1, x))), high = at(mid)
      out.push([a, inner(a)], [lerp(a, mid, .45) - back*.4, lerp(inner(a), high, .5)], [mid - back, high*(sharp ? 1 : .96)], [lerp(mid, b, .3) - back*.55, high*.62], [lerp(mid, b, .62) - back*.15, lerp(inner(b), high, .2)])
    }
    return [[0, edge[0][1]*.6], ...out, [1, 0]]
  }
  const steps = teeth ? teeth*3 : 30
  for (let i = 0; i <= steps; i++) {
    const x = (i/steps)**1.15, y = at(x), t = teeth ? i % 3/3 : 0
    out.push([teeth ? min(1, x + deep*.14*(i % 3 === 2)) : x, max(0, y*(1 + (wavy ?? 0)*sin(x*31)) - (teeth ? deep*t*.5*min(1, y*3) - (i % 3 === 0 ? deep*.35*min(1, y*3) : 0) : 0))])
  }
  return out
}

/** What fills a square. Each gets `put(x, y)` for a place in its square, from (0, −.5) to (1, .5), and draws there. */
function leafIn(name) {
  const kind = leaves[name], edge = half(kind), points = [...edge, ...edge.slice().reverse().map(([x, y]) => [x, -y])]
  return ({ sheet, put, clip, size }) => {
    sheet.fill(points.map(([x, y]) => put(x*.97 + .01, y*.48)), clip, (X, Y) => {
      const [x, y] = put.back(X, Y), u = (x - .01)/.97, v = y/.48, w = abs(v), thin = 1.4/size
      const rib = smooth((.022 + thin)*(kind.rib ?? 1), .006*(kind.rib ?? 1), abs(y)*(1 + u))
      let vein = 0, puff = 0
      if (kind.along) for (let k = 1; k <= kind.along; k++) { const at = k/(kind.along + .7)*sin(PI*clamp(u*.96 + .02))**.6; vein = max(vein, smooth(.05 + thin*2, .01, abs(w - at))) } else { const k = (u - w*.24)*kind.veins*1.06, d = abs(k - round(k))/kind.veins; vein = smooth(.011 + thin, .002, d)*smooth(-.02, .03, u); puff = .5 - .5*cos(k*TAU) }
      const tone = .8 + .07*(v > 0 ? 1 : -1) + .09*puff + .07*noise(x*9, y*9, name.length) + .03*noise(x*40, y*30, 3), pale = max(rib, .55*vein)
      return [lerp(tone*.95, 1, pale), lerp(tone, 1, pale*.9), lerp(tone*.84, .9, pale)]
    })
  }
}
const dot = (sheet, [x, y], r, clip, paint, n = 8, flat = 1) => sheet.fill(Array.from({ length: n }, (_, i) => [x + cos(TAU*i/n)*r, y + sin(TAU*i/n)*r*flat]), clip, typeof paint === 'function' ? paint : () => paint)
const line = ({ sheet, put, clip, size }, a, b, wide, colour) => sheet.line(put(...a), put(...b), wide*size, wide*size, clip, colour)

/** Mugwort's lobes: where each leaves the rib, how it leans, its length and half its width. The last one is the leaf's end. */
const lobes = [[.13, .8, .27, .04], [.27, .74, .47, .062], [.47, .62, .42, .056], [.68, .5, .22, .034], [.45, 0, .55, .058]]
/** Half the width along a lobe, with two sharp teeth on each side. */
const lance = [[0, .5], [.3, .95], [.5, 1.3], [.53, .8], [.72, .95], [.75, .5], [1, 0]]
const wort = ({ sheet, put, clip }) => {
  // Across a leaf, .4 of its length fills half the square.
  const at = ([x, lean, long, wide], side, s, w) => put(.01 + .97*(x + long*s*cos(lean) - w*wide*sin(lean)), side*.48/.4*(long*s*sin(lean) + w*wide*cos(lean)))
  const paint = lobe => (X, Y) => {
    const [x, y] = put.back(X, Y), [u, v] = [(x - .01)/.97 - lobe[0], abs(y)*.4/.48], along = u*cos(lobe[1]) + v*sin(lobe[1]), off = abs(v*cos(lobe[1]) - u*sin(lobe[1]))
    const pale = max(smooth(.011, .003, off), .5*smooth(.007, .002, abs(along*9 - off*26 - round(along*9 - off*26))/9)), tone = .8 + .05*(y > 0 ? 1 : -1) + .9*off + .08*noise(x*9, y*9, 7) + .03*noise(x*40, y*30, 3)
    return [lerp(tone*.95, 1, pale), lerp(tone, 1, pale*.9), lerp(tone*.84, .92, pale)]
  }
  sheet.fill([[0, .018], [.3, .03], [.7, .03], [.7, -.03], [.3, -.03], [0, -.018]].map(([x, y]) => put(.01 + .97*x, y)), clip, () => [.95, .96, .84])
  for (const lobe of lobes) for (const side of lobe[1] ? [1, -1] : [1]) sheet.fill([...lance.map(([s, w]) => at(lobe, side, s, w)), ...lance.slice().reverse().map(([s, w]) => at(lobe, side, s, -w))], clip, paint(lobe))
}

/** Seeds along a stalk that branches a little, as on a dock, a nettle or mugwort. */
const cluster = ({ many, from = .04, spread, size: r, colours, stalk, flat = 1, thin = 1 }) => it => {
  const { sheet, put, clip, size, next } = it
  line(it, [0, 0], [.97, 0], .008, stalk)
  for (let k = 0; k < many; k++) {
    const x = from + (.97 - from)*((k + next())/many), side = k % 2 ? 1 : -1, room = spread*(1 - thin*x*.8)*(.45 + .55*next()), y = side*room*next()**.7
    if (k % 3 === 0) line(it, [x - .03, 0], [x, y], .005, stalk)
    const c = colours[floor(next()*colours.length)], tone = .75 + .4*next()
    dot(sheet, put(x, y), r*size*(.7 + .6*next()), clip, c.map(v => clamp(v*tone)), 7, flat)
  }
}
/** A dock's branch: fruit in whorls that leave its stem bare between them, closer towards the tip. */
const whorls = colours => it => {
  const { sheet, put, clip, size, next } = it
  line(it, [0, 0], [.96, 0], .03, [.5, .31, .2])
  for (let k = 0; k < 15; k++) {
    const x = .06 + .9*(k/14)**.84 + .012*next(), wide = .46*(1 - .5*x)*(.72 + .36*next()), many = 30 - k
    for (let j = 0; j < many; j++) {
      const y = wide*(2*(j + next())/many - 1), c = colours[floor(next()*colours.length)], tone = .74 + .42*next()
      // They hang a little, each on a short stalk.
      dot(sheet, put(x - .012*(abs(y)/wide) + .034*(next() - .5), y), .0095*size*(.8 + .6*next()), clip, c.map(v => clamp(v*tone)), 7, 7)
    }
  }
}
/** A plantain's ear on its stalk. */
const ear = (light, dark) => it => {
  const { sheet, put, clip, size, next } = it
  line(it, [0, 0], [.5, 0], .2, light.map(v => v*.95))
  sheet.fill([[.43, -.2], [.9, -.2], [.97, 0], [.9, .2], [.43, .2]].map(([x, y]) => put(x, y)), clip, () => dark)
  for (let k = 0; k < 460; k++) { const x = .42 + .55*next(), y = (next() - .5)*.74*(1 - smooth(.85, 1, x)*.7)*(.7 + .3*smooth(.42, .5, x)), t = (.7 + .45*next())*(1 - .8*abs(y)), c = next() < .3 ? dark : light; dot(sheet, put(x, y), .0052*size, clip, c.map(v => clamp(v*t)), 6, 9) }
}
const things = {
  ...Object.fromEntries(Object.keys(leaves).map(name => [name, leafIn(name)])),
  mugwort: wort,
  /** Nothing but a stalk's skin. */
  stalk: ({ sheet, put, clip }) => sheet.fill([put(0, -.5), put(1, -.5), put(1, .5), put(0, .5)], clip, (X, Y) => { const [x, y] = put.back(X, Y), t = .88 + .1*sin(y*60) + .06*noise(x*12, y*30, 1); return [t, t, t*.94] }),
  // Knotgrass: a thin stalk with a small leaf on either side of each joint.
  knot: it => {
    const { sheet, put, clip, next } = it
    for (let k = 0; k < 20; k++) line(it, [k/20, .03*sin(k*.7)], [(k + 1)/20, .03*sin((k + 1)*.7)], .012, [.72, .58, .48])
    for (let k = 0; k < 30; k++) { const x = .03 + .9*k/30, y = .03*sin(x*14), a = (k % 2 ? 1 : -1)*(.5 + .4*next()), l = (.2 - .09*x)*(.8 + .4*next()), c = cos(a), s = sin(a)*2.2, tone = .74 + .26*next(); sheet.fill([[0, 0], [.3, .17], [.65, .18], [1, 0], [.65, -.18], [.3, -.17]].map(([u, v]) => put(x + l*(u*c - v*s*.4), y + l*(u*s + v*c*2))), clip, () => [tone*.96, tone, tone*.86]) }
  },
  tassel: cluster({ many: 110, spread: .36, size: .028, colours: [[.66, .7, .46], [.74, .75, .55], [.56, .62, .4]], stalk: [.6, .64, .42], thin: .5 }),
  panicle: cluster({ many: 130, from: .1, spread: .42, size: .024, colours: [[.6, .56, .4], [.52, .44, .34], [.62, .64, .46]], stalk: [.5, .5, .33], flat: 1.5 }),
  // A mugwort's branch in flower: narrow leaves near its foot, and small buds in groups further out.
  buds: it => {
    const { sheet, put, clip, size, next } = it, stem = [.5, .33, .26]
    line(it, [0, 0], [.5, 0], .013, stem); line(it, [.5, 0], [.95, 0], .009, [.56, .48, .3])
    for (let k = 0; k < 15; k++) {
      const x = .05 + .8*k/15, side = k % 2 ? 1 : -1, a = .35 + .25*next(), l = (.27 - .2*x)*(.8 + .4*next()), c = cos(a), q = side*sin(a)*2, t = .8 + .25*next()
      sheet.fill([[0, 0], [.35, .05], [1, 0], [.35, -.05]].map(([u, v]) => put(x + l*(u*c - v*q*.5), l*(u*q + v*2))), clip, () => [.5*t, .64*t, .36*t])
    }
    for (let k = 0; k < 21; k++) {
      const x = .22 + .72*((k + .6*next())/21)**.8, side = k % 2 ? 1 : -1, l = .2*(1.12 - x)*(.7 + .6*next()), tip = [x + l*.6, side*l*.95]
      line(it, [x, 0], tip, .005, stem)
      for (let j = 0; j < 11; j++) { const e = (j + 1)/11, t = .78 + .4*next(); dot(sheet, put(lerp(x, tip[0], e) + .02*(next() - .5), tip[1]*e + .05*(next() - .5)), .0105*size*(.8 + .5*next()), clip, [.64*t, .71*t, .36*t].map(clamp), 7, 1.6) }
    }
    for (let k = 0; k < 26; k++) { const t = .8 + .4*next(); dot(sheet, put(.82 + .16*k/26, .06*(next() - .5)), .0115*size, clip, [.66*t, .73*t, .38*t].map(clamp), 7, 1.6) }
  },
  rust: whorls([[.64, .34, .2], [.54, .26, .16], [.72, .44, .26]]),
  docken: whorls([[.6, .62, .33], [.66, .48, .28], [.62, .38, .23]]),
  plume: cluster({ many: 80, from: .2, spread: .46, size: .026, colours: [[.66, .74, .48], [.74, .76, .56]], stalk: [.68, .74, .46], flat: 1.7, thin: .9 }),
  // A plantain's ear in flower, and the same when it has dried.
  ear: ear([.61, .71, .42], [.49, .54, .28]),
  tail: ear([.6, .52, .36], [.44, .35, .24]),
  // A thistle from the side, and one that has gone to seed.
  thistle_head: it => {
    const { sheet, put, clip, size, next } = it
    // A brush of fine florets that bulges over its cup, darker where they leave it.
    for (let k = 0; k < 190; k++) { const a = (next() - .5)*2.3, l = .36 + .15*next(), t = .7 + .4*next(), from = put(.4, .15*(a/1.15)), to = put(.42 + l*cos(a*.8), clamp(.5 + l*sin(a)*.98) - .5), mid = from.map((v, j) => (v + to[j])/2); sheet.line(from, mid, .01*size, .009*size, clip, [.56*t, .24*t, .52*t]); sheet.line(mid, to, .009*size, .005*size, clip, [.8*t, .42*t, .74*t]) }
    sheet.fill(Array.from({ length: 20 }, (_, i) => { const a = TAU*i/20; return put(.27 + .23*cos(a), .215*sin(a)*(1 + .12*cos(a))) }), clip, (X, Y) => { const [x, y] = put.back(X, Y), scale = .5 + .5*sin(x*70 + 8*cos(y*40)), t = .62 + .3*scale - .8*abs(y); return [.5*t + .1, .6*t + .06, .36*t + .06] })
    line(it, [0, 0], [.08, 0], .03, [.6, .66, .46])
  },
  fluff: it => {
    const { sheet, put, clip, size, next } = it
    for (let k = 0; k < 230; k++) { const a = (next() - .5)*3.4, l = .3 + .22*next(), t = .84 + .16*next(); sheet.line(put(.44, 0), put(.44 + l*cos(a), l*sin(a)), .006*size, .004*size, clip, [.93*t, .9*t, .84*t]) }
    sheet.fill(Array.from({ length: 14 }, (_, i) => put(.24 + .2*cos(TAU*i/14), .17*sin(TAU*i/14))), clip, (X, Y) => { const t = .7 + .25*noise(X*.3, Y*.3, 2); return [.55*t, .46*t, .32*t] })
    line(it, [0, 0], [.08, 0], .03, [.6, .55, .4])
  },
  // From above: white umbels, a yellow dandelion and its clock.
  umbel: it => {
    const { sheet, put, clip, size, next } = it
    for (let k = 0; k < 15; k++) {
      const a = k*2.4, d = k ? .4*sqrt(k/14) : 0, c = [.5 + d*cos(a), d*sin(a)]
      line(it, [.5, 0], c, .008, [.55, .64, .4])
      for (let j = 0; j < 26; j++) { const b = j*2.4, e = .093*sqrt(j/25), t = .84 + .16*next(); dot(sheet, put(c[0] + e*cos(b), c[1] + e*sin(b)), .0165*size, clip, [.97*t, .97*t, .92*t], 6) }
    }
  },
  gold: it => {
    const { sheet, put, clip, size, next } = it
    for (const [n, r, t0] of [[34, .48, .88], [28, .38, .96], [22, .27, 1], [14, .16, .9]]) for (let k = 0; k < n; k++) { const a = TAU*(k + .4*next())/n, t = t0*(.88 + .14*next()); sheet.line(put(.5, 0), put(.5 + r*cos(a), r*sin(a)), .012*size, .026*size, clip, [.97*t, .78*t, .09*t]) }
  },
  clock: it => {
    const { sheet, put, clip, size, next } = it
    for (let k = 0; k < 150; k++) {
      const a = k*2.4, d = .43*sqrt((k + 1)/150), c = [.5 + d*cos(a), d*sin(a)], t = .86 + .14*next()
      for (let j = 0; j < 7; j++) { const b = TAU*(j + next())/7; sheet.line(put(...c), put(c[0] + .05*cos(b), c[1] + .05*sin(b)), .0035*size, .003*size, clip, [.9*t, .9*t, .88*t]) }
    }
    dot(sheet, put(.5, 0), .07*size, clip, [.55, .45, .32])
  }
}
export const pictures = Object.keys(things)

/** The squares asked for side by side: { pixels, size, place(name, u, v) }. u is along a leaf and v across it, 0 to 1. */
export function* weedPicture(names, cell, spent) {
  const across = ceil(sqrt(names.length)), size = across*cell, sheet = new Sheet(size), edge = 3
  for (const [k, name] of names.entries()) {
    if (spent()) yield
    const ox = 2*cell*(k % across), oy = 2*cell*floor(k/across), full = 2*cell - 2*edge, put = (x, y) => [ox + edge + x*full, oy + edge + (y + .5)*full]
    put.back = (X, Y) => [(X - ox - edge)/full, (Y - oy - edge)/full - .5]
    things[name]({ sheet, put, size: full, clip: [ox + edge, oy + edge, ox + 2*cell - edge, oy + 2*cell - edge], next: random(name.length*613 + 29) })
  }
  const pixels = sheet.pixels([.75, .78, .62]), pad = edge/(2*cell), at = new Map(names.map((name, k) => [name, [k % across, floor(k/across)]]))
  return { pixels, size, place: (name, u, v) => { const [i, j] = at.get(name); return [(i + pad + clamp(u)*(1 - 2*pad))/across, (j + pad + clamp(v)*(1 - 2*pad))/across] } }
}
export { clamp, lerp, mix, rgb, smooth }
