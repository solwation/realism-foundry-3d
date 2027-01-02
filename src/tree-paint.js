// What a tree is painted with: a picture of its twigs with leaves, and its bark, as pixels.
import { noise, random } from './noise.js'
import { clamp, lerp, smooth } from './tree-shape.js'
import { drain } from './steps.js'

const { abs, ceil, cos, floor, hypot, max, min, PI, round, sin, sqrt } = Math

// Half a leaf from its stalk (0, 0) to its tip (1, 0). `teeth` cuts small ones along the edge.
export const halves = {
  maple: { edge: [[.07, .03], [-.03, .1], [0, .24], [-.07, .4], [.08, .36], [.17, .47], [.2, .37], [.3, .62], [.33, .5], [.45, .56], [.43, .36], [.5, .2], [.6, .3], [.66, .22], [.79, .24], [.82, .11], [1, 0]], veins: [[.78, 0], [.3, .56], [-.02, .36]] },
  linden: { round: true, teeth: 15, edge: [[.05, .01], [-.04, .12], [-.01, .3], [.1, .42], [.27, .47], [.46, .41], [.64, .28], [.8, .13], [.9, .05], [1, 0]] },
  oak: { round: true, edge: [[0, .015], [.1, .06], [.17, .15], [.22, .16], [.27, .1], [.34, .22], [.41, .25], [.46, .15], [.53, .3], [.62, .31], [.66, .18], [.74, .29], [.83, .27], [.86, .16], [.94, .15], [1, .05], [1, 0]] },
  birch: { round: true, teeth: 11, edge: [[0, .01], [.02, .15], [.1, .32], [.22, .39], [.38, .34], [.58, .22], [.78, .09], [1, 0]] },
  willow: { round: true, teeth: 20, edge: [[0, .008], [.08, .045], [.25, .085], [.45, .09], [.7, .06], [.88, .025], [1, 0]] },
  cherry: { round: true, teeth: 16, edge: [[0, .01], [.08, .1], [.25, .23], [.5, .29], [.72, .23], [.88, .1], [1, 0]] }
}
// Shrubs
Object.assign(halves, {
  hazel: { round: true, teeth: 14, edge: [[.03, .01], [-.03, .13], [.05, .31], [.2, .42], [.42, .45], [.62, .41], [.78, .27], [.9, .07], [1, 0]] },
  dogwood: { round: true, edge: [[0, .01], [.08, .12], [.25, .25], [.48, .29], [.7, .2], [.88, .07], [1, 0]] },
  spirea: { round: true, teeth: 9, edge: [[0, .01], [.12, .09], [.35, .18], [.6, .18], [.82, .08], [1, 0]] },
  barberry: { round: true, edge: [[0, .01], [.2, .07], [.45, .18], [.7, .25], [.88, .19], [.97, .07], [1, 0]] },
  youngAspen: { round: true, teeth: 9, edge: [[.01, .01], [-.02, .16], [.06, .33], [.24, .45], [.46, .44], [.68, .32], [.86, .14], [1, 0]] },
  sallow: { round: true, edge: [[0, .01], [.08, .14], [.26, .28], [.52, .32], [.76, .22], [.92, .07], [1, 0]] },
  bramble: { round: true, teeth: 17, edge: [[0, .01], [.02, .14], [.18, .3], [.42, .36], [.66, .28], [.86, .11], [1, 0]] },
  raspberry: { round: true, teeth: 16, edge: [[0, .01], [.01, .15], [.16, .3], [.38, .34], [.64, .24], [.86, .09], [1, 0]] },
  rhododendron: { round: true, edge: [[0, .015], [.1, .08], [.3, .17], [.55, .19], [.78, .14], [.92, .06], [1, 0]] }
})
// Climbers. A creeper has five leaflets from one point, and a wisteria pairs of them along a stalk.
// A leaflet is widest beyond its middle and ends in a long point. First comes its edge towards the stalk, then the other one back.
const leaflet = (turn, long, wide) => { const side = [[.09, .07], [.24, .3], [.42, .82], [.57, 1], [.7, .78], [.82, .36], [.91, .12], [1, 0]], on = ([t, w], s) => [cos(turn)*t*long - sin(turn)*w*wide*s, sin(turn)*t*long + cos(turn)*w*wide*s]; return [...side.map(p => on(p, 1)), ...side.slice(0, -1).reverse().map(p => on(p, -1))] }
Object.assign(halves, {
  ivy: { edge: [[.06, .02], [-.05, .12], [-.06, .28], [.06, .34], [.2, .52], [.36, .5], [.4, .32], [.56, .26], [.78, .14], [1, 0]], veins: [[.3, .46], [-.03, .26]] },
  creeper: { edge: [...leaflet(1.54, .7, .125), ...leaflet(.76, .9, .15), ...leaflet(0, 1, .17).slice(0, 8)], veins: [[.58, .55], [.02, .6]] },
  hydrangea: { round: true, teeth: 22, edge: [[.03, .01], [-.03, .12], [.04, .28], [.2, .38], [.42, .38], [.64, .28], [.82, .12], [.92, .04], [1, 0]] },
  wisteria: { edge: [[0, .006], [.16, .006], [.15, .07], [.22, .2], [.3, .25], [.27, .1], [.23, .006], [.34, .006], [.33, .08], [.41, .22], [.49, .26], [.46, .1], [.41, .006], [.52, .006], [.51, .08], [.59, .2], [.67, .23], [.64, .09], [.59, .006], [.69, .006], [.69, .07], [.77, .15], [.84, .17], [.8, .06], [.75, .006], [.8, .03], [.9, .05], [1, 0]] }
})
halves.youngMaple = halves.maple
halves.weepingBirch = halves.youngBirch = halves.birch

// One twig, in the width of its picture: leaves per twig, their length, how they sit, and the stalk.
const twigs = {
  // `sprigs` of a tree's twig are side twigs of uneven length with air between them, so that the crown frays at its edge.
  maple: { leaves: 40, size: .155, stalk: .045, turn: 1, side: .3, sprigs: 7 },
  youngMaple: { leaves: 36, size: .17, stalk: .045, turn: 1, side: .28, sprigs: 7 },
  linden: { leaves: 62, size: .115, stalk: .03, turn: .95, side: .32, sprigs: 8 },
  oak: { leaves: 60, size: .135, stalk: .008, turn: .9, side: .3, sprigs: 8 },
  birch: { leaves: 21, size: .185, stalk: .055, turn: .85, side: .33, sprigs: 7 },
  cherry: { leaves: 52, size: .14, stalk: .03, turn: .9, side: .3, sprigs: 8 },
  willow: { leaves: 74, size: .2, stalk: .01, turn: .5, side: .16 },
  hazel: { leaves: 34, size: .2, stalk: .03, turn: .95, side: .28, sprigs: 6 },
  // `blooms` are heads of flowers among the leaves: how many, their radius, a flower's, and their colours.
  dogwood: { leaves: 44, size: .165, stalk: .02, turn: .8, side: .28, sprigs: 7, blooms: { many: 5, wide: .07, flower: .017, petal: [.97, .96, .88], heart: [.85, .84, .6] } },
  spirea: { leaves: 105, size: .08, stalk: .008, turn: .8, side: .28, sprigs: 9, blooms: { many: 20, wide: .05, flower: .016, petal: [.98, .98, .97], heart: [.86, .9, .6] } },
  barberry: { leaves: 105, size: .08, stalk: .006, turn: 1, side: .25, sprigs: 9, blooms: { many: 22, wide: .02, flower: .014, petal: [.95, .8, .3], heart: [.85, .5, .2] } },
  // Its twigs are short, and its leaves are as large as an old birch's.
  youngBirch: { leaves: 10, size: .28, stalk: .08, turn: .85, side: .3, sprigs: 4 },
  youngAspen: { leaves: 34, size: .14, stalk: .07, turn: .9, side: .3, sprigs: 7 },
  sallow: { leaves: 44, size: .175, stalk: .02, turn: .8, side: .26, sprigs: 7 },
  // `three`: leaves of three leaflets. `five`: a pair of pairs along a stalk, and one at its end.
  bramble: { leaves: 13, size: .25, stalk: .07, turn: .95, side: .24, three: true, blooms: { many: 7, wide: .035, flower: .03, petal: [.97, .9, .93], heart: [.8, .78, .5] } },
  raspberry: { leaves: 10, size: .17, stalk: .05, turn: .9, side: .24, five: true, blooms: { many: 6, wide: .03, flower: .018, petal: [.95, .96, .9], heart: [.75, .78, .45] } },
  rhododendron: { leaves: 32, size: .27, stalk: .02, turn: .95, side: .24, sprigs: 6, blooms: { many: 4, wide: .1, flower: .05, petal: [.88, .48, .68], heart: [.96, .78, .84] } },
  ivy: { leaves: 30, size: .22, stalk: .07, turn: 1, side: .22, vein: 1.5, blooms: { many: 7, wide: .035, flower: .013, petal: [.72, .78, .42], heart: [.5, .58, .25] } },
  // Its leaves droop towards the end of the hanging twig.
  creeper: { leaves: 20, size: .28, stalk: .1, turn: .75, side: .24, droop: .6, blooms: { many: 5, wide: .03, flower: .012, petal: [.74, .8, .5], heart: [.5, .58, .3] } },
  hydrangea: { leaves: 28, size: .25, stalk: .07, turn: .95, side: .24, blooms: { many: 2, wide: .135, flower: .036, lace: true, petal: [.97, .97, .93], heart: [.84, .87, .62] } },
  // Its flowers hang in long clusters of their own.
  wisteria: { leaves: 15, size: .44, stalk: .02, turn: .95, side: .2, blooms: { many: 0, cluster: true, petal: [.86, .79, .96], heart: [.64, .49, .84] } }
}
twigs.weepingBirch = twigs.birch
// A weeping tree's hanging shoots: the angle and the length of their leaves, and how many lie along one.
const curtains = { weepingBirch: { turn: .8, size: .1, leaves: 26 }, willow: { turn: .42, size: .15, leaves: 30 } }

/** A leaf's whole outline, one half after the other. `toothed` leaves out the small teeth when it is false. */
export function outline(kind, toothed = true) {
  const { edge, round: soft, teeth } = halves[kind]
  let half = edge
  if (soft) {
    half = []
    for (let i = 0; i < edge.length - 1; i++) for (let k = 0; k < 4; k++) {
      const t = k/4, [a, b, c, d] = [edge[max(0, i - 1)], edge[i], edge[i + 1], edge[min(edge.length - 1, i + 2)]]
      half.push([0, 1].map(j => .5*(2*b[j] + (c[j] - a[j])*t + (2*a[j] - 5*b[j] + 4*c[j] - d[j])*t*t + (3*b[j] - a[j] - 3*c[j] + d[j])*t*t*t)))
    }
    half.push([1, 0])
  }
  if (teeth && toothed) {
    let run = 0
    const long = half.reduce((l, p, i) => i ? l + hypot(p[0] - half[i - 1][0], p[1] - half[i - 1][1]) : 0, 0), fine = []
    for (let i = 1; i < half.length; i++) {
      const [a, b] = [half[i - 1], half[i]], l = hypot(b[0] - a[0], b[1] - a[1]) || 1e-9
      for (let k = 0; k < 3; k++) {
        const t = k/3, u = (run + l*t)/long*teeth, tooth = .026*(u - floor(u))*(1 - (run + l*t)/long*.5)
        fine.push([lerp(a[0], b[0], t) - (b[1] - a[1])/l*tooth*-1, max(0, lerp(a[1], b[1], t) + (b[0] - a[0])/l*tooth)])
      }
      run += l
    }
    half = [...fine, [1, 0]]
  }
  return [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [x, -y])]
}

/** A square picture to draw filled shapes on, at twice its size so that edges come out smooth. */
export class Sheet {
  constructor(size) { this.n = size*2; this.size = size; this.rgba = new Float32Array(this.n*this.n*4) }
  /** Fill a polygon in pixels. `paint(x, y)` gives the colour [r, g, b] from 0 to 1. */
  fill(points, clip, paint) {
    const ys = points.map(p => p[1]), low = max(clip[1], floor(min(...ys))), high = min(clip[3] - 1, ceil(max(...ys)))
    for (let y = low; y <= high; y++) {
      const cuts = [], at = y + .5
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const a = points[j], b = points[i]
        if (a[1] > at !== b[1] > at) cuts.push(a[0] + (at - a[1])/(b[1] - a[1])*(b[0] - a[0]))
      }
      cuts.sort((a, b) => a - b)
      for (let k = 0; k + 1 < cuts.length; k += 2) for (let x = max(clip[0], ceil(cuts[k] - .5)); x < min(clip[2], cuts[k + 1] - .5 + 1e-6); x++) {
        const c = paint(x + .5, at), i = 4*(y*this.n + x)
        this.rgba[i] = c[0]; this.rgba[i + 1] = c[1]; this.rgba[i + 2] = c[2]; this.rgba[i + 3] = 1
      }
    }
  }
  line(a, b, from, to, clip, colour) {
    const d = [b[0] - a[0], b[1] - a[1]], l = hypot(...d) || 1, n = [-d[1]/l, d[0]/l]
    this.fill([[a[0] + n[0]*from, a[1] + n[1]*from], [b[0] + n[0]*to, b[1] + n[1]*to], [b[0] - n[0]*to, b[1] - n[1]*to], [a[0] - n[0]*from, a[1] - n[1]*from]], clip, () => colour)
  }
  /** Bytes for a texture, the first row at the bottom. Empty places carry `ground`, so that smaller copies get no dark rim. */
  pixels(ground) { return drain(this.pixelSteps(ground)) }
  *pixelSteps(ground, spent = () => false) {
    const { n, size, rgba } = this, out = new Uint8Array(size*size*4)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (!x && spent()) yield
      let a = 0, c = [0, 0, 0]
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = 4*((2*y + dy)*n + 2*x + dx); if (rgba[i + 3]) { a++; for (let k = 0; k < 3; k++) c[k] += rgba[i + k] } }
      const o = 4*(y*size + x)
      for (let k = 0; k < 3; k++) out[o + k] = round(255*clamp(a ? c[k]/a : ground[k]))
      out[o + 3] = round(255*a/4)
    }
    return out
  }
}

export const cells = 4
/**
 * `fine` below 1 draws more and smaller leaves, for a card that stands for more of the crown.
 * `tones` are colours for single leaves, each [share, its foot, its point], where one colour for all is not enough.
 * Four twigs in a square of two by two. Each starts in the middle of its left edge and points right. The first three
 * carry leaves, or flowers, and the last is bare. Leaves are pale and almost grey: a tree's material gives their colour.
 */
export function* twigPixels(kind, size, fine, flowers, spent, tones) {
  const blooms = flowers && twigs[kind].blooms, plainDye = blooms ? rgb(flowers) : [1, 1, 1], toned = tones && random(kind.length*389 + 7)
  const pick = () => { let left = toned()*tones.reduce((sum, [share]) => sum + share, 0); return tones.find(([share]) => (left -= share) < 0) ?? tones[0] }
  const sheet = new Sheet(size), next = random(kind.length*977 + 41), plain = twigs[kind], t = { ...plain, leaves: round(plain.leaves/fine**(plain.sprigs ? 1.4 : 1.65)), size: plain.size*fine, stalk: plain.stalk*fine }, shape = outline(kind), veins = halves[kind].veins, half = size
  const wood = blooms ? [.4, .32, .25] : flowers ? [.2, .15, .1] : [.5, .42, .36], stalk = [.72, .66, .5]
  for (let cell = 0; cell < cells; cell++) {
    const ox = (cell & 1)*half, oy = (cell >> 1)*half, m = 4, clip = [ox + m, oy + m, ox + half - m, oy + half - m], at = (x, y) => [ox + x*half, oy + (.5 + y)*half]
    const bend = .12*(next() - .5), stem = x => [x*.84, bend*sin(x*PI)*1.2 + .02*sin(x*9 + cell)], width = half*.0075
    const branch = (from, angle, long, thick) => {
      let p = from, a = angle
      for (let k = 0; k < 4; k++) { const q = [p[0] + cos(a)*long/4, p[1] + sin(a)*long/4]; sheet.line(at(...p), at(...q), thick*(1 - k*.2), thick*(.8 - k*.2), clip, wood); p = q; a += .3*(next() - .5) }
      return p
    }
    const curtain = fine < 1 && curtains[kind]
    if (!curtain) for (let k = 0; k < 12; k++) sheet.line(at(...stem(k/13)), at(...stem((k + 1)/13)), width*(1.3 - .08*k), width*(1.22 - .08*k), clip, wood)
    if (cell === 3 && !curtain && !blooms?.cluster) {
      for (let k = 0; k < 19; k++) {
        if (spent()) yield
        const x = .08 + .9*k/19, side = k % 2 ? 1 : -1, long = (.36 - .24*x)*(.7 + .6*next()), p = branch(stem(x), side*(.55 + .4*next()), long, width*.8)
        for (let j = 0; j < 3; j++) branch([lerp(stem(x)[0], p[0], .35 + .28*j), lerp(stem(x)[1], p[1], .35 + .28*j)], side*(.1 + .9*next())*(j % 2 ? -.6 : 1), .12*(.6 + .7*next()), width*.55)
      }
      continue
    }
    const leaf = (x, y, angle, long, tone, pale) => {
      const own = tones && pick(), dye = own ? rgb(own[1]) : plainDye, point = own && rgb(own[2])
      const c = cos(angle), s = sin(angle), px = half*long, squeeze = .72 + .28*next(), points = shape.map(([u, v]) => { const [X, Y] = at(x, y); return [X + (u*c - v*squeeze*s)*px, Y + (u*s + v*squeeze*c)*px] })
      const [X, Y] = at(x, y), thin = 1.1/px + .006, fold = next() < .5 ? 1 : -1
      // A darker rim under each leaf tells it from the one behind.
      sheet.fill(points.map(([a, b]) => [a + .004*half, b - .006*half]), clip, () => [.42*dye[0], .46*dye[1], .34*dye[2]])
      sheet.fill(points, clip, (a, b) => {
        const dx = (a - X)/px, dy = (b - Y)/px, u = dx*c + dy*s, v = (dy*c - dx*s)/squeeze, w = abs(v)
        let vein = smooth(thin*1.6, thin*.5, w)
        if (veins) for (const [e, f] of veins) { const l = hypot(e, f), k = clamp((u*e + w*f)/l/l), d = hypot(u - e*k, w - f*k); vein = max(vein, smooth(thin*1.3, thin*.3, d)*.8) }
        else { const k = (u - w*.75)*8.5, d = abs(k - round(k))/8.5; vein = max(vein, smooth(thin, thin*.2, d)*.45*smooth(-.02, .04, u - w*.75)) }
        // One half catches more light than the other, and the surface rises between the veins.
        const g = tone*(1 + .09*fold*(v > 0 ? 1 : -1) + .05*noise(a*.09, b*.09, cell))
        vein *= .6*(t.vein ?? 1)
        // A turning leaf changes from its points and edges inwards. Its veins are paler, not greener.
        if (own) { const k = smooth(.15, .7, hypot(u, v) + .25*noise(a*.05, b*.05, cell + 5)); return dye.map((d, j) => clamp(lerp(d, point[j], k)*g*(1 + .12*vein) + .1*vein)) }
        return [dye[0]*lerp(g*.97, g*1.13 + .05, vein), dye[1]*lerp(g, g*1.12 + .05, vein), dye[2]*lerp(g*(pale ? .9 : .78), g*.94, vein)]
      })
    }
    const bloom = (x, y, r, petal, heart, petals = 5) => {
      for (let k = 0; k < petals; k++) { const a = k*2*PI/petals + x*40, [X, Y] = at(x + cos(a)*r*.62, y + sin(a)*r*.62), R = r*half*.52, tone = .86 + .14*next(); sheet.fill(Array.from({ length: 10 }, (_, i) => [X + cos(i*PI/5)*R, Y + sin(i*PI/5)*R]), clip, () => petal.map(v => v*tone)) }
      const [X, Y] = at(x, y), R = r*half*.26
      sheet.fill(Array.from({ length: 8 }, (_, i) => [X + cos(i*PI/4)*R, Y + sin(i*PI/4)*R]), clip, () => heart)
    }
    if (cell === 3 && blooms?.cluster) {
      // From its stalk to its tip, with buds last.
      const egg = (x, y, angle, long, wide, colour) => { const [X, Y] = at(x, y), c = cos(angle), s = sin(angle); sheet.fill(Array.from({ length: 12 }, (_, i) => { const u = cos(i*PI/6)*long*half, v = sin(i*PI/6)*wide*half; return [X + u*c - v*s, Y + u*s + v*c] }), clip, () => colour) }
      const many = 84
      for (let k = 0; k < many; k++) {
        if (spent()) yield
        // Each flower hangs loose on a stalk of its own: a pale petal behind, and violet ones in front that point down.
        const x = .86*(1 - k/many), a = sin(k*2.4 + next()*.5), wide = .155*smooth(-.03, .09, x)*(1 - x)**.75 + .012, r = .03*(1 - .62*smooth(.35, .86, x)), deep = (.72 + .28*next())*(1 - .22*abs(a)), open = smooth(.8, .5, x), [sx, sy] = stem(x/.84), px = sx + .035*abs(a), py = sy + a*wide, lean = a*.5
        sheet.line(at(sx, sy), at(px, py), width*.35, width*.3, clip, [.5, .46, .42])
        egg(px, py, lean, r*.95, r*.98*lerp(.45, 1, open), blooms.petal.map((v, j) => lerp(blooms.heart[j], v, open)*deep))
        egg(px + r*.55, py + r*.1*a, lean*.5, r*.8, r*.6, blooms.heart.map(v => v*deep*lerp(.8, 1.05, next())))
      }
      continue
    }
    if (curtain) {
      // From further away one card stands for several shoots side by side.
      const many = fine > .5 ? 2 : 6, thick = width*(cell === 3 ? 1.9 : 1), list = []
      for (let k = 0; k < many; k++) {
        const y = ((k + .5)/many - .5)*.86 + .05*(next() - .5), from = .16*next(), to = .66 + .3*next(), sway = 7*next(), on = x => [x, y*lerp(.55, 1, smooth(0, .3, x)) + .022*sin(x*6 + sway)]
        for (let j = 0; j < 10; j++) sheet.line(at(...on(lerp(from, to, j/10))), at(...on(lerp(from, to, (j + 1)/10))), thick*(.75 - .04*j), thick*(.71 - .04*j), clip, wood)
        if (cell === 3) continue
        const leaves = round(curtain.leaves*(to - from)*(.45 + .55/fine))
        for (let j = 0; j < leaves; j++) { const x = lerp(from, to, (j + next())/leaves); list.push([...on(x), (j % 2 ? 1 : -1)*curtain.turn*(.6 + .8*next()), curtain.size*(.35 + .65*fine)*(.75 + .5*next())*(1.1 - .4*x), (.7 + .3*next())*(1 - .1*(j % 3 === 0)), next() < .18]) }
      }
      list.sort((a, b) => a[4] - b[4])
      for (const [x, y, angle, long, tone, pale] of list) {
        if (spent()) yield
        if (flowers) { const e = [x + .8*long*cos(angle), y + .8*long*sin(angle)]; sheet.line(at(x, y), at(...e), width*1.1, width*.8, clip, [.74*tone, .8*tone, .3*tone]) } else leaf(x, y, angle, long, tone, pale)
      }
      continue
    }
    // Side twigs with leaves along them, and leaves at the end of the stem.
    const list = [], sides = round(t.sprigs ? t.sprigs/sqrt(fine) : 9/fine), each = t.sprigs && Array.from({ length: sides }, () => ({ long: .55 + .75*next(), turn: .7 + .6*next(), tone: .55 + .5*next(), bend: .9*(next() - .5), at: .6*(next() - .5) }))
    // From further away a side twig is a bough: its leaves spread out from its line.
    const loose = t.sprigs ? .55*(1 - fine)**2 : 0
    for (let k = 0; k < t.leaves; k++) {
      const twig = k % sides, last = twig === sides - 1, part = (floor(k/sides) + .5 + .4*(next() - .5))/ceil(t.leaves/sides), side = twig % 2 ? 1 : -1
      const own = each?.[twig], x = last ? .8 + .2*part : .12 + .86*(twig + (own?.at ?? 0)*(twig > 0))/sides, open = side*(t.turn*(1 - .35*x))*(own?.turn ?? 1), [sx, sy] = stem(x), out = last ? 0 : (t.side + .1)*(1.15 - .6*x)*(own ? own.long*lerp(.3, 1, part) : part)
      const reach = out/lerp(.3, 1, part), along = u => { const way = open + (own ? own.bend*u : 0), d = own ? reach*lerp(.3, 1, u) : out; return [sx + cos(way)*d, sy + sin(way)*d] }
      // Leaves sit on either side of a twig by turns.
      const foot = along(part), p = foot.map(v => v + loose*part*(next() - .5)), on = (twig + floor(k/sides)) % 2 ? 1 : -1
      // A side twig is one line to its last leaf. Its leaves sit along it.
      if (own && !last && k < sides) for (let j = 0, from = [sx, sy]; j < 5; j++) { const to = along(j ? j/4*.96 : -.1); sheet.line(at(...from), at(...to), width*(.62 - .07*j), width*(.55 - .07*j), clip, wood); from = to }
      if (!last && (!own || loose)) sheet.line(at(...own ? foot : [sx, sy]), at(...p), width*(own ? .35 : .6), width*.35, clip, wood)
      list.push([...p, (last ? 0 : open) + on*(.75 - .4*part)*(t.droop ?? 1) + (.5 + 4*loose)*(next() - .5), t.size*(.78 + .4*next()), (.7 + .3*next())*(1 - .1*(k % 3 === 0))*(last ? 1 : own?.tone ?? 1), next() < .18])
    }
    // The leaves beneath are laid first, and are darker.
    list.sort((a, b) => a[4] - b[4])
    for (const [x, y, angle, long, tone, pale] of list) {
      if (spent()) yield
      const small = flowers && !blooms ? .42 : 1, p = [x + cos(angle)*t.stalk*small, y + sin(angle)*t.stalk*small]
      sheet.line(at(x, y), at(...p), width*.42, width*.34, clip, flowers ? [.45, .5, .2] : stalk)
      if (!flowers || blooms) { if (t.three) for (const s of [-1, 1]) leaf(p[0] - cos(angle)*long*.06, p[1] - sin(angle)*long*.06, angle + s*1.15, long*.8, tone*.94, pale); 
        if (t.five) {
          const on = d => [p[0] + cos(angle)*d*long, p[1] + sin(angle)*d*long]
          sheet.line(at(...p), at(...on(.95)), width*.4, width*.3, clip, stalk)
          for (const [d, big] of [[.2, .78], [.72, .92]]) for (const s of [-1, 1]) leaf(...on(d), angle + s*(1.05 + .2*next()), long*big, tone*(.9 + .1*next()), pale)
          leaf(...on(.92), angle, long*1.1, tone, pale)
        } else leaf(...p, angle, long, tone, pale)
        continue
      }
      if (kind === 'cherry') { for (let k = 0; k < 3; k++) bloom(p[0] + .08*(next() - .5), p[1] + .08*(next() - .5), .026 + .008*next(), [.98, .88 + .06*next(), .91], [.66, .36, .3]) }
      else if (['oak', 'birch', 'weepingBirch', 'youngBirch', 'youngAspen', 'sallow', 'willow', 'hazel'].includes(kind)) { const egg = kind === 'sallow', wide = width*fine**.65*(egg ? 2.6 : 1), step = .013*fine; let q = p; for (let k = 0; k < (egg ? 4 : 9); k++) { const e = [q[0] + step*cos(angle), q[1] + step*sin(angle) + .003*(next() - .5)]; sheet.line(at(...q), at(...e), wide*(1 + next()), wide*(1 + next()), clip, [.62 + .2*next(), .6 + .12*next(), .22]); q = e } }
      else for (let k = 0; k < 6; k++) bloom(p[0] + .1*(next() - .5), p[1] + .1*(next() - .5), .019, [.74, .8, .25 + .1*next()], [.5, .55, .12])
    }
    // Heads of flowers at the ends of the side twigs and of the stem.
    if (blooms) for (let k = 0; k < round(blooms.many/fine); k++) {
      if (spent()) yield
      const x = k ? .25 + .7*next() : .84, [sx, sy] = stem(x), side = k % 2 ? 1 : -1, out = k ? (t.side + .06)*next() : 0, c = [sx + .6*out, sy + side*out], wide = blooms.wide*fine, r = blooms.flower*sqrt(fine), n = max(3, round((wide/r)**2*1.7))
      // A flat head: many small flowers in the middle, and a few large ones in a loose ring.
      if (blooms.lace) {
        const q = [min(c[0], .8), max(-.3, min(.3, c[1]))], small = 70, ring = 9
        for (let j = 0; j < small; j++) { const a = 2.4*j + k, d = wide*.66*sqrt((small - j)/small), tone = .8 + .2*next(); bloom(q[0] + cos(a)*d, q[1] + sin(a)*d*.85, .013*sqrt(fine), blooms.heart.map(v => v*tone), blooms.petal) }
        for (let j = 0; j < ring; j++) { const a = (j + .5*next())*2*PI/ring + k, d = wide*(.86 + .22*next()); bloom(q[0] + cos(a)*d, q[1] + sin(a)*d*.85, r, blooms.petal, blooms.heart, 4) }
        continue
      }
      for (let j = 0; j < n; j++) { const a = 2.4*j + k, d = wide*sqrt((n - j)/n); bloom(c[0] + cos(a)*d, c[1] + sin(a)*d*.85, r, blooms.petal.map(v => v*(.86 + .14*(j/n))), blooms.heart) }
    }
  }
  return sheet.pixels(flowers ? [.7, .68, .45] : tones ? rgb(tones[0][1]) : [.72, .76, .6])
}

// Bark: how many plates lie round one picture and above each other, how deep its furrows are, and its colours.
const barks = {
  maple: { round: 11, tall: 5, deep: .55, wide: .3, low: 0x4a433b, high: 0x8b8378, moss: .25 },
  youngMaple: { round: 16, tall: 4, deep: .16, wide: .18, low: 0x6a6258, high: 0x8d867a, moss: .12, dots: 40 },
  linden: { round: 12, tall: 4, deep: .6, wide: .26, low: 0x47423b, high: 0x8c877c, moss: .2 },
  oak: { round: 7, tall: 4, deep: 1, wide: .36, low: 0x322c26, high: 0x81796c, moss: .35 },
  willow: { round: 8, tall: 3, deep: .9, wide: .32, low: 0x3d362d, high: 0x8a8070, moss: .3 },
  hazel: { round: 9, tall: 5, deep: .18, wide: .2, low: 0x5c4f42, high: 0x8c7c69, moss: .12, dots: 30 },
  dogwood: { round: 9, tall: 3, deep: .12, wide: .2, low: 0x5e211d, high: 0x94382f, moss: 0 },
  spirea: { round: 7, tall: 3, deep: .3, wide: .24, low: 0x4e3a2c, high: 0x7c6049, moss: 0 },
  barberry: { round: 7, tall: 3, deep: .4, wide: .24, low: 0x483428, high: 0x7d6045, moss: .05 },
  rhododendron: { round: 8, tall: 3, deep: .35, wide: .26, low: 0x53463a, high: 0x857564, moss: .2 },
  youngBirch: { round: 9, tall: 4, deep: .14, wide: .2, low: 0x4c352c, high: 0x7d5d4e, moss: 0, dots: 30 },
  youngAspen: { round: 8, tall: 3, deep: .1, wide: .2, low: 0x6b6b56, high: 0x98987c, moss: .08 },
  sallow: { round: 9, tall: 3, deep: .16, wide: .2, low: 0x55503f, high: 0x86806a, moss: .15 },
  bramble: { round: 6, tall: 3, deep: .2, wide: .2, low: 0x5a2f33, high: 0x8c5a52, moss: .1 },
  raspberry: { round: 6, tall: 3, deep: .2, wide: .2, low: 0x7a5636, high: 0xa98058, moss: 0 },
  ivy: { round: 6, tall: 4, deep: .4, wide: .26, low: 0x4c4034, high: 0x857462, moss: .2 },
  creeper: { round: 6, tall: 3, deep: .45, wide: .26, low: 0x46372b, high: 0x806a55, moss: .05 },
  hydrangea: { round: 5, tall: 3, deep: .7, wide: .32, low: 0x583e2c, high: 0x9c7a5b, moss: .05 },
  wisteria: { round: 5, tall: 2, deep: .35, wide: .24, low: 0x595248, high: 0x918776, moss: .12 },
  cherry: { round: 5, tall: 22, deep: .2, wide: .16, low: 0x3a2e29, high: 0x6f5e55, moss: .05, bands: 34, flat: true },
  birch: { deep: .25, low: 0x1f1c19, high: 0xe4e0d6, white: true, moss: 0 }
}
barks.weepingBirch = barks.birch
const rgb = hex => [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => v/255)

/** Bark that repeats every way, half as wide as tall: { colour, normal } bytes and { width, height }. */
export function* barkPixels(kind, width, spent) {
  const b = barks[kind], height = 2*width, relief = new Float32Array(width*height), tone = new Float32Array(width*height), mark = new Float32Array(width*height), next = random(kind.length*131 + 3)
  // Noise on a ring in both directions has no seam.
  const wave = (u, v, fu, fv, salt) => { const a = 2*PI*u, c = 2*PI*v, p = fu/(2*PI), q = fv/(2*PI); return noise(cos(a)*p + salt, sin(a)*p + cos(c)*q, sin(c)*q + salt*1.7) }
  if (b.white) {
    const spots = (n, make) => { for (let i = 0; i < n; i++) make(next()*width, next()*height) }
    const dash = (cx, cy, long, tall, dark, ragged) => {
      for (let y = floor(-tall*1.5); y <= tall*1.5; y++) for (let x = floor(-long*1.2); x <= long*1.2; x++) {
        const w = 1 + ragged*noise(x/long*3 + cx, y/max(1, tall)*2.4 + cy, 2), d = hypot(x/long, y/tall)/max(.2, w), i = ((round(cy + y) % height + height) % height)*width + (round(cx + x) % width + width) % width
        if (d < 1) { const k = smooth(1, .55, d)*dark; if (k > mark[i]) mark[i] = k }
      }
    }
    spots(70, (x, y) => dash(x, y, width*(.02 + .09*next()**2), width*.0045*(1 + next()), .5 + .3*next(), .3))
    spots(5, (x, y) => dash(x, y, width*(.06 + .1*next()), width*(.04 + .07*next()), 1, .9))
    for (let y = 0; y < height; y++) { if (spent()) yield; for (let x = 0; x < width; x++) { const i = y*width + x, u = x/width, v = y/height; relief[i] = .5 - .8*mark[i] + .08*wave(u, v, 3, 50, 4); tone[i] = clamp(.94 + .07*wave(u, v, 4, 26, 1) + .05*wave(u, v, 9, 5, 6) - .95*mark[i]) } }
  } else {
    // Plates between furrows: the two nearest of a grid of shifted points, stretched along the trunk.
    const points = Array.from({ length: b.round*b.tall }, () => [.15 + .7*next(), next(), next()])
    for (let y = 0; y < height; y++) {
      if (spent()) yield
      for (let x = 0; x < width; x++) {
        const u = x/width, v = y/height, warp = wave(u, v, 5, 9, 3), U = (u + .05*warp + .018*wave(u, v, 16, 30, 8))*b.round, V = (v + .02*wave(u, v, 8, 6, 5))*b.tall
        let d1 = 9, d2 = 9, id = 0
        for (let j = floor(V) - 1; j <= floor(V) + 1; j++) for (let i = floor(U) - 1; i <= floor(U) + 1; i++) {
          const k = ((j % b.tall + b.tall) % b.tall)*b.round + (i % b.round + b.round) % b.round, p = points[k], e = i + p[0] - U, f = j + p[1] - V, d = b.flat ? sqrt(e*e*.35 + f*f) : sqrt(e*e + f*f*.5)
          if (d < d1) { d2 = d1; d1 = d; id = k } else if (d < d2) d2 = d
        }
        const plate = smooth(0, b.wide, d2 - d1), i = y*width + x, fine = wave(u, v, 30, 12, 7), grain = wave(u, v, 52, 40, 9)
        relief[i] = plate*(.75 + .25*points[id][2]) + .1*fine + .05*grain
        tone[i] = clamp(lerp(.5 - .5*b.deep, 1, plate)*(.86 + .2*points[id][2]) + .13*fine + .07*grain)
      }
    }
    if (b.bands) for (let i = 0; i < b.bands; i++) {
      const cx = next()*width, cy = round(next()*height), long = width*(.05 + .16*next())
      for (let y = -2; y <= 2; y++) for (let x = floor(-long); x <= long; x++) { const k = ((cy + y + height) % height)*width + (round(cx + x) % width + width) % width, d = hypot(x/long, y/2.5); if (d < 1) { relief[k] += .5*(1 - d); tone[k] = clamp(tone[k] + .35*(1 - d)) } }
    }
  }
  const colour = new Uint8Array(width*height*4), normal = new Uint8Array(width*height*4), low = rgb(b.low), high = rgb(b.high), green = [.36, .39, .22], steep = b.deep*width/42
  for (let y = 0; y < height; y++) {
    if (spent()) yield
    for (let x = 0; x < width; x++) {
      const i = y*width + x, o = 4*i, at = (dx, dy) => relief[((y + dy + height) % height)*width + (x + dx + width) % width]
      const moss = b.moss*smooth(.1, .6, wave(x/width, y/height, 4, 6, 11))*tone[i]
      for (let k = 0; k < 3; k++) colour[o + k] = round(255*clamp(lerp(lerp(low[k], high[k], tone[i]), green[k]*(.5 + .8*tone[i]), moss)))
      const nx = (at(-1, 0) - at(1, 0))*steep, ny = (at(0, -1) - at(0, 1))*steep, l = hypot(nx, ny, 1)
      normal.set([round(127.5 + 127.5*nx/l), round(127.5 + 127.5*ny/l), round(127.5 + 127.5/l), 255], o)
      colour[o + 3] = 255
    }
  }
  return { colour, normal, width, height }
}
