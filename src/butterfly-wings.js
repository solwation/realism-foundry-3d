// The wings of each butterfly: outline, veins and the pattern of both sides, drawn by rule.
// Lengths are shares of half the span, x outwards from the hinge and z forwards.
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { noise } from './noise.js'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const mod = (v, n) => ((v % n) + n) % n
function grain(x, y) { const v = Math.sin(x*127.1 + y*311.7)*43758.5453; return v - Math.floor(v) }
const mottle = (x, y) => .5 + .5*noise(x, y, 0)

// A third number, 1, makes a corner. `outer` are the first and last point of the free edge, where the veins end.
const fore = {
  angular: { outer: [5, 11], points: [[.02, .1], [.2, .33], [.42, .5], [.65, .6], [.85, .645], [.955, .62], [1, .535, 1], [.965, .43], [.895, .32], [.865, .18], [.86, .04], [.8, -.09], [.6, -.115], [.3, -.085], [.02, -.04]] },
  leaf: { outer: [5, 10], points: [[.02, .1], [.19, .36], [.43, .55], [.68, .635], [.86, .655], [1, .625, 1], [.935, .51], [.875, .37], [.845, .2], [.825, .03], [.755, -.1], [.5, -.115], [.25, -.085], [.02, -.04]] },
  rounded: { outer: [5, 10], points: [[.02, .1], [.21, .34], [.48, .52], [.74, .605], [.91, .605], [.985, .54], [1, .42], [.96, .26], [.9, .09], [.82, -.05], [.7, -.095], [.5, -.105], [.25, -.08], [.02, -.04]] },
}
const hind = {
  angular: { outer: [3, 11], points: [[.02, .05], [.25, .11], [.5, .07], [.7, -.05], [.815, -.2], [.835, -.34], [.8, -.47], [.8, -.585, 1], [.68, -.65], [.52, -.73], [.35, -.785], [.2, -.8], [.12, -.68], [.08, -.45], [.04, -.2]] },
  smooth: { outer: [3, 10], points: [[.02, .05], [.25, .11], [.5, .07], [.7, -.05], [.815, -.2], [.84, -.36], [.79, -.52], [.68, -.645], [.52, -.735], [.35, -.79], [.2, -.8], [.12, -.68], [.08, -.45], [.04, -.2]] },
  leaf: { outer: [3, 10], points: [[.02, .05], [.28, .125], [.54, .09], [.73, -.03], [.83, -.18], [.86, -.33], [.885, -.475, 1], [.77, -.585], [.62, -.685], [.44, -.765], [.26, -.785], [.14, -.68], [.08, -.42], [.04, -.18]] },
  rounded: { outer: [3, 10], points: [[.02, .05], [.28, .12], [.55, .085], [.74, -.045], [.83, -.21], [.825, -.41], [.74, -.59], [.59, -.715], [.41, -.78], [.24, -.775], [.13, -.66], [.08, -.42], [.04, -.18]] },
}

/** A wing read from its root: where its edge is in every direction, and where the veins end on it. */
function wing({ outer, points }, scallop, veins) {
  const root = [.01, .02], path = [], marks = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]], before = a[2] ? a : points[i - 1] ?? a, after = b[2] ? b : points[i + 2] ?? b
    if (i === outer[0] || i === outer[1]) marks.push(path.length)
    for (let k = 0; k < 24; k++) {
      const t = k/24, u = t*t, v = u*t
      path.push([0, 1].map(c => .5*(2*a[c] + (b[c] - before[c])*t + (2*before[c] - 5*a[c] + 4*b[c] - after[c])*u + (3*a[c] - before[c] - 3*b[c] + after[c])*v)))
    }
  }
  path.push(points.at(-1).slice(0, 2))
  // The edge is cut in a little between the veins.
  const [from, to] = marks, lengths = [0]
  for (let i = from; i < to; i++) lengths.push(lengths.at(-1) + Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]))
  for (let i = from; i <= to; i++) {
    const s = lengths[i - from]/lengths.at(-1)*(veins - 1), dip = scallop*Math.abs(Math.sin(Math.PI*s))
    const dx = path[i][0] - root[0], dz = path[i][1] - root[1], l = Math.hypot(dx, dz)
    path[i] = [path[i][0] - dx/l*dip, path[i][1] - dz/l*dip, s]
  }
  // Angles run from the front edge (0) round to the back.
  const rays = path.map(([x, z, s]) => ({ x, z, s, angle: Math.PI/2 - Math.atan2(z - root[1], x - root[0]), reach: Math.hypot(x - root[0], z - root[1]) }))
  const size = 720, table = new Float32Array(3*size)
  const first = rays[0].angle, last = rays.at(-1).angle
  for (let n = 0, k = 0; n < size; n++) {
    const angle = first + (last - first)*n/(size - 1)
    while (k < rays.length - 2 && rays[k + 1].angle < angle) k++
    const a = rays[k], b = rays[k + 1], t = clamp((angle - a.angle)/((b.angle - a.angle) || 1))
    table[3*n] = a.reach + (b.reach - a.reach)*t
    // Before the first vein and after the last one the count goes on, so that every place lies between two.
    const i = k + t
    table[3*n + 1] = i <= from ? (i - from)/24*.9 : i >= to ? veins - 1 + (i - to)/24*.9 : a.s + ((b.s ?? a.s) - a.s)*t
    table[3*n + 2] = i/(rays.length - 1)
  }
  const xs = path.map(p => p[0]), zs = path.map(p => p[1])
  return {
    path, root, veins, marks,
    box: [0, Math.min(...zs) - .01, Math.max(...xs) + .01, Math.max(...zs) + .01],
    /** rho: 0 at the root and 1 at the edge. edge: how far to it. vein: which veins it lies between. */
    read(x, z) {
      const dx = x - root[0], dz = z - root[1], angle = Math.PI/2 - Math.atan2(dz, dx), far = Math.hypot(dx, dz)
      const n = clamp(Math.round((angle - first)/(last - first)*(size - 1)), 0, size - 1), reach = table[3*n]
      return { x, z, rho: far/reach, edge: reach - far, vein: table[3*n + 1], round: table[3*n + 2] }
    }
  }
}

const shapes = {
  peacock: [fore.angular, hind.angular, .012], tortoiseshell: [fore.angular, hind.angular, .014], redAdmiral: [fore.angular, hind.smooth, .011],
  brimstone: [fore.leaf, hind.leaf, 0], smallWhite: [fore.rounded, hind.rounded, 0], commonBlue: [fore.rounded, hind.rounded, .002],
}
const made = new Map()
export function wings(species) {
  if (!made.has(species)) { const [a, b, scallop] = shapes[species]; made.set(species, [wing(a, scallop, 8), wing(b, scallop, 8)]) }
  return made.get(species)
}

const ink = hex => { const c = new Color(hex); return [c.r, c.g, c.b] }
/** A place being painted. Each call lays a colour on what is there, as much as its mask says. */
class Paint {
  set(p) { Object.assign(this, p); this.c = [0, 0, 0]; this.soft = .008; return this }
  lay(hex, amount = 1) { const to = tints.get(hex) ?? tints.set(hex, ink(hex)).get(hex), k = clamp(amount); for (let i = 0; i < 3; i++) this.c[i] += (to[i] - this.c[i])*k }
  /** How much of an oval covers this place. */
  oval(x, z, a, b = a, turn = 0, soft = this.soft) {
    const c = Math.cos(turn), s = Math.sin(turn), u = ((this.x - x)*c + (this.z - z)*s)/a, v = ((this.z - z)*c - (this.x - x)*s)/b
    return 1 - ease((Math.hypot(u, v) - 1)*Math.min(a, b), -soft, soft)
  }
  /** One spot in each space between two veins, at a depth from the edge. */
  row(depth, long, wide, from = 0, to = 6, soft = .25) {
    const n = Math.floor(this.vein)
    if (n < from || n > to) return 0
    return 1 - ease(Math.hypot((this.edge - depth)/long, (this.vein - n - .5)/wide), 1 - soft, 1 + soft)
  }
  band(a, b, soft = .012) { return ease(this.edge, a - soft, a + soft)*(1 - ease(this.edge, b - soft, b + soft)) }
  ripple(scale, size = 1) { return mottle(this.x*scale + 7, this.z*scale*size + 3) }
}
const tints = new Map()

// The long vein sides of the cell, the vein across its end and the veins from there to the edge.
function veining(p, colour, amount, wide = .0045) {
  const cell = .5 + .05*Math.cos(p.vein*1.7), near = Math.abs(p.vein - Math.round(p.vein)), across = near*p.rho*.16, k = Math.round(p.vein)
  const line = d => 1 - ease(d, wide*.5, wide*1.5)
  const inside = p.rho < cell
  let on = !inside || k <= 1 || k >= 5 ? line(across) : 0
  if (p.vein > 1 && p.vein < 5) on = Math.max(on, .8*line(Math.abs(p.rho - cell)*.6))
  p.lay(colour, amount*on)
}

/** Short broken lines across the veins, as on old bark. */
const bark = (p, dark, pale, size = 1) => {
  const n = Math.floor(p.vein), cross = p.rho*58*size + 1.6*p.ripple(8) + grain(n, 5)*3, along = p.vein*2.6 + 17*grain(Math.floor(cross), 3)
  const line = mottle(along, cross), fine = mottle(p.x*95, p.z*95), v = .68*line + .32*fine
  p.lay(pale, .5*ease(v, .52, .78)); p.lay(dark, .55*ease(v, .46, .22))
}

const patterns = {
  peacock: {
    fore(p) {
      p.lay(0x94260f); p.lay(0x6b2214, .6*ease(p.rho, .3, 0)); p.lay(0xa6341a, .4*p.ripple(16))
      veining(p, 0x5c1d14, .45)
      // The front edge: dark, finely barred, with two black marks and pale between them.
      const front = 1 - ease(p.round, .1, .19)
      p.lay(0x3b2a20, .85*(1 - ease(p.round, .06, .13))*ease(p.x, .66, .5)); p.lay(0xc9a568, .6*front*ease(Math.sin(p.x*190), .2, .8)*ease(p.x, .46, .3))
      p.lay(0x120d0c, p.oval(.36, .395, .07, .085, .5)); p.lay(0xe2b650, p.oval(.475, .46, .052, .075, .3)); p.lay(0x120d0c, p.oval(.59, .475, .078, .115, .35))
      p.lay(0x5d4a40, p.band(-1, .062, .014)); p.lay(0x2b201c, .7*p.band(-1, .014, .005))
      // The eye fills the tip: pale yellow in front, blue and violet within, red again at its heart.
      p.lay(0xeac25e, p.oval(.79, .47, .145, .12, .25)); p.lay(0x16101a, p.oval(.775, .445, .118, .1, .2))
      p.lay(0x8b2a1c, p.oval(.765, .43, .066, .075, .2, .02)); p.lay(0x3c4fa6, .95*p.oval(.845, .435, .052, .085, .25, .016)*(.55 + .6*p.ripple(60)))
      p.lay(0xd9dff2, p.oval(.85, .515, .02, .016)); p.lay(0xd8def4, p.oval(.845, .3, .017)); p.lay(0xcfd6ef, p.oval(.812, .205, .015)); p.lay(0xcfd6ef, .8*p.oval(.8, .115, .012))
    },
    hind(p) {
      p.lay(0x8d2610); p.lay(0x45302a, ease(p.rho, .62, .1)); p.lay(0x4a342b, .85*ease(p.round, .72, .86))
      veining(p, 0x4a1d15, .5)
      p.lay(0x5b4a41, p.band(-1, .1, .02)); p.lay(0x2a1f1b, .7*p.band(-1, .013, .005))
      const [x, z] = [.585, -.205]
      p.lay(0xb8a287, p.oval(x, z, .165, .15, -.5, .012)); p.lay(0x120e14, p.oval(x + .004, z, .135, .122, -.5, .01))
      for (const [dx, dz, r] of [[.035, .035, .062], [.045, -.045, .052], [-.045, -.035, .05], [-.035, .05, .03]]) p.lay(0x3f56b4, .95*p.oval(x + dx, z + dz, r, r*.8, .6, .018)*(.5 + .7*p.ripple(64)))
    },
    under(p, front) {
      p.lay(0x1f1a18); p.lay(0x35291f, .5*ease(p.rho, .5, .72)); bark(p, 0x0c0a0a, 0x54443a)
      p.lay(0x0b0909, .7*(1 - ease(Math.abs(p.rho - .52 - .05*Math.sin(p.vein*2)), .012, .03))); p.lay(0x6b5a4d, .35*p.band(.05, .075, .01))
      if (front) p.lay(0x6e5a48, .5*p.oval(.82, .46, .07, .05, .3, .03)); else p.lay(0xb9ab95, .8*p.oval(.42, -.2, .012))
    },
  },
  tortoiseshell: {
    fore(p) {
      p.lay(0xc9470e); p.lay(0xd6601a, .5*p.ripple(12)); p.lay(0x5a3a22, .8*ease(p.rho, .22, .04))
      veining(p, 0x8f3312, .4)
      const in_ = (x, z, a, b, t, c) => p.lay(c, p.oval(x, z, a, b, t, .012))
      in_(.25, .3, .062, .075, .6, 0x1a1312); in_(.35, .365, .055, .08, .5, 0xf0c04e); in_(.465, .42, .062, .098, .4, 0x1a1312); in_(.575, .475, .05, .085, .3, 0xf3c85a); in_(.69, .505, .068, .1, .25, 0x1a1312); in_(.795, .555, .045, .05, .2, 0xf4efe2)
      in_(.42, .03, .088, .062, .1, 0x1a1312); in_(.53, .02, .045, .06, .1, 0xf0bd52); in_(.59, .2, .034, .036, 0, 0x1a1312); in_(.57, .09, .036, .034, 0, 0x1a1312)
      border(p)
    },
    hind(p) {
      p.lay(0xc9470e); p.lay(0x231812, ease(p.rho, .62, .5)); p.lay(0x6b4527, .6*ease(p.rho, .32, .05)); p.lay(0x6b4f38, .8*ease(p.round, .74, .88))
      veining(p, 0x7c2e12, .35); border(p)
    },
    under(p, front) {
      if (front) {
        p.lay(0xb59258); p.lay(0x2a201a, .9*ease(p.rho, .2, .05))
        for (const [x, z, a, b] of [[.25, .3, .06, .07], [.465, .42, .06, .1], [.69, .505, .07, .1], [.42, .03, .08, .055]]) p.lay(0x2b211b, .85*p.oval(x, z, a, b, .4, .02))
      } else { p.lay(0x5d4a37); p.lay(0x1d1613, .95*ease(p.rho, .64 + .05*Math.sin(p.vein*2.4), .55)) }
      bark(p, 0x1a1411, front ? 0xd2b57c : 0x8d7358, .9)
      p.lay(0x2b231f, .85*p.band(.028, .085)); p.lay(0x40586f, .8*p.row(.057, .018, .36)); p.lay(0x6f5a43, .8*p.band(-1, .02, .006))
    },
  },
  redAdmiral: {
    fore(p) {
      p.lay(0x17110f); p.lay(0x4a3222, .75*ease(p.rho, .5, .1)); veining(p, 0x0b0807, .5)
      sash(p, 0xc42d0c)
      admiral(p); p.lay(0x3a2c26, .8*p.band(-1, .012, .005)); p.lay(0xdfe2ea, .7*p.band(-1, .009, .004)*ease(Math.abs(p.vein % 1 - .5), .3, .1)); p.lay(0x4c6ca6, .6*p.row(.045, .01, .3, 0, 2))
    },
    hind(p) {
      p.lay(0x17110f); p.lay(0x4a3424, .8*ease(p.rho, .62, .15)); p.lay(0x5a4534, .7*ease(p.round, .76, .9)); veining(p, 0x0b0807, .4)
      p.lay(0xc63610, p.band(.014, .135, .01)*ease(p.vein, .7, 1.1)*ease(p.vein, 6.9, 6.3)); p.lay(0x120d0c, p.row(.082, .021, .2, 1, 5)); p.lay(0x4266b8, .95*p.row(.07, .03, .4, 6, 6)); p.lay(0x120d0c, .8*p.band(-1, .013, .004))
    },
    under(p, front) {
      if (front) { p.lay(0x2a201b); sash(p, 0xcf5440); admiral(p); p.lay(0x5876b4, .8*p.oval(.44, .4, .03, .05, .4)); p.lay(0x8a7358, .7*p.oval(.88, .5, .1, .08, .2, .05)) }
      else { p.lay(0x3a2c22); p.lay(0x6d5540, .7*ease(p.ripple(8), .45, .7)); p.lay(0x17120f, .7*ease(p.ripple(11, 1.3), .55, .75)); p.lay(0xa8906c, .8*p.oval(.5, -.0, .06, .045)); p.lay(0x1c2b33, .6*p.row(.14, .03, .32, 1, 5)) }
      bark(p, 0x15100e, 0x8a7459, 1.1); if (!front) p.lay(0x8b7357, .5*p.band(.02, .05))
    },
  },
  brimstone: {
    both(p, front, under, female) {
      const ground = female ? (under ? 0xc9d8a0 : 0xdfe8bf) : under ? 0xccd45c : front ? 0xeed512 : 0xe8d423
      p.lay(ground); p.lay(female ? 0xf2f4df : under ? 0xd9de7c : 0xf3e033, .5*p.ripple(7)); p.lay(female ? 0xc4d29a : 0xd2cd42, (under ? .5 : .28)*ease(p.rho, .35, .05))
      // The veins stand out on the reverse, so that the folded wings pass for a leaf.
      veining(p, under ? (female ? 0xa9bd80 : 0xaebb52) : female ? 0xcbd8a6 : 0xd6c528, under ? .85 : .5, under ? .0065 : .004)
      const spot = front ? [.49, .3] : [.43, -.235]
      p.lay(under ? 0x9a5a34 : 0xe98a1c, p.oval(...spot, front ? .019 : .026, front ? .019 : .026, 0, .01)); if (under) p.lay(0xe3c79b, p.oval(...spot, .008))
      const tip = Math.abs(p.vein - Math.round(p.vein)); p.lay(0x8d5a3a, .85*(1 - ease(Math.hypot(tip*.1, p.edge), .004, .011))*ease(p.vein, -.6, -.2))
      if (front) p.lay(0xb57f4a, .55*(1 - ease(p.round, .345, .365))*(1 - ease(p.edge, .004, .012)))
    },
  },
  smallWhite: {
    both(p, front, under, female) {
      const tip = front ? ease(p.x + .55*p.z, 1.075, 1.16) : 0, dust = ease(p.rho, .42, .05)
      p.lay(under && !front ? 0xeee0a0 : female ? 0xf5eed6 : 0xf7f5ea); veining(p, 0xd8d2bd, .5)
      if (under && !front) { p.lay(0x8f8d70, .5*ease(grain(Math.round(p.x*210), Math.round(p.z*210)), .74, .8)); p.lay(0xf3c545, .8*(1 - ease(p.round, .06, .1))*ease(p.x, .35, .1)) }
      else p.lay(0x7f8288, (female ? .7 : .5)*dust*(.5 + .7*p.ripple(40)))
      p.lay(under ? 0xefdf9a : female ? 0x55504c : 0x6a6765, tip*(under ? .9 : .92))
      const black = under ? 0x3e3b3a : female ? 0x35312f : 0x55504e
      if (front) { p.lay(black, p.oval(.62, .245, .052, .055, 0, .014)); if (female || under) p.lay(black, p.oval(.58, .055, .05, .046, 0, .014)); if (female && !under) p.lay(black, .8*p.oval(.4, -.055, .15, .018, .05, .014)) }
      else if (!under) p.lay(black, .9*p.oval(.56, .035, .045, .04, 0, .014))
    },
  },
  commonBlue: {
    both(p, front, under, female) {
      const lunules = (amount) => { p.lay(0x1d1715, amount*p.row(.108, .024, .4, 0, 6)); p.lay(0xe67a14, amount*p.row(.084, .027, .36, 0, 6)); p.lay(0x1d1715, amount*p.row(.05, .016, .2, 0, 6)) }, free = ease(p.vein, -.5, .1)*(1 - ease(p.vein, 7, 7.6))
      if (!under) {
        if (female) { p.lay(0x553e2f); p.lay(0x5d74c4, .75*ease(p.rho, .75, .1)*(.4 + .9*p.ripple(50))); veining(p, 0x35251c, .5); lunules(front ? .75 : 1); if (front) p.lay(0x1d1512, p.oval(.48, .27, .016, .04, .3)) }
        else { p.lay(0x3b50c6); p.lay(0x5b72de, .45*p.ripple(9)); p.lay(0x6b8ade, .5*ease(p.rho, .4, .05)); veining(p, 0x4052ac, .55, .0035) }
        p.lay(0x17131b, ease(p.edge, female ? .05 : .04, .03)*free)
      } else {
        p.lay(female ? 0xb09274 : 0xc5b9a6); p.lay(0x7fa5b4, .6*ease(p.rho, .32, .05)); veining(p, female ? 0x917658 : 0xa79a86, .4, .0035)
        const spot = (x, z, r = .021) => { p.lay(0xf6f2ea, p.oval(x, z, r*1.75, r*1.75, 0, .007)); p.lay(0x1a1514, p.oval(x, z, r, r, 0, .007)) }
        const round = p.row(.225, .05, .44, 0, 6), pupil = p.row(.225, .029, .24, 0, 6)
        p.lay(0xf6f2ea, round); p.lay(0x1a1514, pupil)
        if (front) { spot(.3, .17); spot(.34, .03); p.lay(0xf6f2ea, p.oval(.5, .28, .028, .046, .3)); p.lay(0x1a1514, p.oval(.5, .28, .012, .032, .3)) }
        else { spot(.2, -.02); spot(.24, -.16); spot(.2, -.33); p.lay(0xf4efe6, p.oval(.42, -.235, .026, .04, .8)); p.lay(0xf7f3ea, .8*p.row(.15, .035, .4, 2, 4)) }
        lunules(front ? .7 : 1)
      }
      // A white fringe along the free edge.
      p.lay(0xf4f1ea, ease(p.edge, .03, .018)*free)
    },
  },
}
function border(p) {
  p.lay(0x17110f, p.band(.022, .12)); p.lay(0x6aa0dc, .97*p.row(.07, .024, .34)); p.lay(0x7a5b41, .9*p.band(-1, .03, .006)); p.lay(0x1f1613, .8*p.band(.009, .016, .003))
}
function sash(p, colour) {
  // From the middle of the front edge down to the hind corner.
  const t = clamp((.5 - p.z)/.52), middle = .47 + .24*t + .05*Math.sin(Math.PI*t)
  p.lay(colour, (1 - ease(Math.abs(p.x - middle - .02*(p.ripple(18) - .5)), .05, .066))*ease(p.z, -.06, 0)*ease(p.round, .11, .135))
}
function admiral(p) {
  p.lay(0xf3f1ea, p.oval(.66, .515, .03, .072, .25)); for (const [x, z, r] of [[.775, .53, .024], [.83, .475, .017], [.845, .415, .015], [.805, .36, .022]]) p.lay(0xf3f1ea, p.oval(x, z, r))
}

const maps = new Map()
/** Both sides of both wings, a quarter each: fore and hind above, the same below underneath. Animals of one kind share it. */
export function wingMap(species, female, size) {
  const key = [species, female, size].join()
  if (maps.has(key)) return maps.get(key)
  const data = new Uint8Array(4*size*size), half = size/2, both = wings(species), p = new Paint(), draw = patterns[species], out = new Color()
  const samples = size < 200 ? 2 : 1
  for (const under of [0, 1]) for (const back of [0, 1]) {
    const w = both[back], [x0, z0, x1, z1] = w.box
    for (let j = 0; j < half; j++) for (let i = 0; i < half; i++) {
      const sum = [0, 0, 0]
      for (let n = 0; n < samples*samples; n++) {
        const u = (i + (n % samples + .5)/samples)/half, v = (j + (Math.floor(n/samples) + .5)/samples)/half
        p.set(w.read(x0 + (x1 - x0)*u, z0 + (z1 - z0)*v))
        if (draw.both) draw.both(p, !back, !!under, female); else if (under) draw.under(p, !back); else draw[back ? 'hind' : 'fore'](p)
        // The membrane is drawn up between the veins.
        const fold = 1 + .07*Math.cos(2*Math.PI*mod(p.vein, 1))*ease(p.rho, .3, .6)*-1
        for (let c = 0; c < 3; c++) sum[c] += p.c[c]*fold/samples/samples
      }
      const to = 4*((j + under*half)*size + i + back*half)
      out.setRGB(...sum).convertLinearToSRGB()
      data[to] = Math.round(255*clamp(out.r)); data[to + 1] = Math.round(255*clamp(out.g)); data[to + 2] = Math.round(255*clamp(out.b)); data[to + 3] = 255
    }
  }
  // A white corner for the body, which has colours of its own. No wing reaches it.
  for (let j = half; j < half + size/16; j++) for (let i = size - size/16; i < size; i++) data.fill(255, 4*(j*size + i), 4*(j*size + i) + 4)
  const map = Object.assign(new DataTexture(data, size, size), { name: 'Wings', colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true })
  maps.set(key, map)
  return map
}
/** Where a place on a wing lies on the map. */
export function place(w, x, z, back, under) {
  const [x0, z0, x1, z1] = w.box
  return [((x - x0)/(x1 - x0) + back)/2, ((z - z0)/(z1 - z0) + under)/2]
}
export const plain = [1 - 1/32, .5 + 1/32]
