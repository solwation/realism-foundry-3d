// The wings of each butterfly: outline, veins and the pattern of both sides, drawn by rule.
// Lengths are shares of half the span, x outwards from the hinge and z forwards, read from photographs of animals at rest.
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { noise } from './noise.js'

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (x, a, b) => { const t = clamp((x - a)/(b - a)); return t*t*(3 - 2*t) }
const mod = (v, n) => ((v % n) + n) % n
function grain(x, y) { const v = Math.sin(x*127.1 + y*311.7)*43758.5453; return v - Math.floor(v) }
const mottle = (x, y) => .5 + .5*noise(x, y, 0)

// Outlines from the front of the root round to the back. A third number, 1, makes a corner. `free` are the first and last point of the free edge, where the veins end.
const outlines = {
  peacock: {
    fore: { free: [8, 18], points: [[.022, .064], [.092, .126], [.187, .159], [.331, .191], [.49, .211], [.649, .218], [.785, .213], [.896, .179], [1, .092, 1], [.978, .032], [.96, -.04], [.965, -.11, 1], [.833, -.113], [.813, -.161, 1], [.757, -.187], [.747, -.222, 1], [.712, -.259], [.705, -.309, 1], [.61, -.357], [.538, -.339], [.442, -.292], [.331, -.218], [.219, -.139], [.116, -.062], [.033, -.006]] },
    hind: { free: [4, 13], points: [[.025, .024], [.124, .048], [.251, .024], [.378, -.048], [.49, -.167], [.56, -.327], [.567, -.43], [.55, -.486], [.514, -.563, 1], [.46, -.596], [.445, -.625, 1], [.401, -.665], [.369, -.733, 1], [.267, -.716], [.159, -.759, 1], [.044, -.731], [.018, -.645], [.009, -.518], [.006, -.375], [.005, -.215], [.005, -.104]] },
  },
  tortoiseshell: {
    fore: { free: [6, 13], points: [[.028, .065], [.09, .129], [.154, .154], [.346, .169], [.566, .16], [.772, .141], [.997, .049, 1], [.963, -.022], [.951, -.091, 1], [.846, -.135], [.772, -.218], [.699, -.291], [.662, -.332], [.588, -.359], [.507, -.337], [.346, -.229], [.199, -.124], [.051, -.015]] },
    hind: { free: [4, 12], points: [[.029, 0], [.14, .012], [.272, -.044], [.404, -.162], [.525, -.362], [.518, -.471], [.487, -.554, 1], [.413, -.596], [.346, -.65], [.325, -.732, 1], [.243, -.709], [.14, -.744, 1], [.018, -.703, 1], [.009, -.529], [.003, -.309], [.001, -.132]] },
  },
  brimstone: {
    fore: { free: [8, 16], points: [[.027, .086], [.051, .148], [.103, .203], [.175, .251], [.298, .275], [.441, .312], [.585, .368], [.729, .394], [.852, .353], [1, .248, 1], [.945, .201], [.897, .148], [.869, .07], [.842, .008], [.801, -.084], [.749, -.177], [.678, -.242], [.483, -.218], [.257, -.16], [.092, -.078], [.021, -.023]] },
    hind: { free: [6, 16], points: [[.016, -.029], [.051, .029], [.103, .055], [.216, .064], [.359, .053], [.483, .029], [.606, -.027], [.704, -.105], [.766, -.218], [.762, -.304], [.696, -.423], [.616, -.515], [.577, -.559], [.548, -.649, 1], [.493, -.622], [.38, -.624], [.298, -.618], [.195, -.628], [.092, -.554], [.031, -.485], [.006, -.341], [.002, -.197]] },
  },
  commonBlue: {
    fore: { free: [8, 16], points: [[.019, .062], [.069, .119], [.144, .154], [.269, .185], [.444, .196], [.631, .2], [.769, .19], [.894, .169], [.988, .128], [1.001, .081], [.988, .006], [.95, -.077], [.887, -.163], [.819, -.235], [.756, -.29], [.725, -.323], [.681, -.335], [.569, -.287], [.381, -.194], [.194, -.094], [.029, -.006]] },
    hind: { free: [7, 16], points: [[.011, -.022], [.069, .03], [.169, .043], [.319, .003], [.444, -.05], [.556, -.131], [.656, -.231], [.734, -.319], [.751, -.4], [.731, -.477], [.669, -.544], [.569, -.6], [.456, -.637], [.344, -.655], [.244, -.645], [.194, -.608], [.131, -.512], [.069, -.412], [.013, -.3], [.003, -.188], [.001, -.087]] },
  },
  redAdmiral: {
    fore: { free: [8, 18], points: [[.013, .052], [.045, .088], [.187, .12], [.355, .136], [.536, .137], [.693, .118], [.837, .082], [.934, .043], [.994, -.008, 1], [.992, -.06], [.964, -.105], [.96, -.165, 1], [.855, -.193], [.819, -.235], [.76, -.273], [.751, -.319], [.699, -.358], [.683, -.404], [.614, -.435], [.536, -.449], [.428, -.382], [.295, -.269], [.151, -.139], [.025, -.054]] },
    hind: { free: [5, 12], points: [[.023, .008], [.151, .024], [.295, -.042], [.416, -.163], [.502, -.307], [.534, -.434], [.507, -.527], [.472, -.602], [.386, -.693], [.295, -.751], [.187, -.786], [.066, -.787], [.013, -.765], [.005, -.596], [.002, -.355], [.001, -.163]] },
  },
  smallWhite: {
    fore: { free: [10, 15], points: [[.022, .057], [.063, .12], [.125, .174], [.215, .208], [.358, .222], [.52, .192], [.699, .138], [.824, .09], [.914, .029], [.968, -.05], [1.002, -.145], [.932, -.238], [.833, -.333], [.717, -.427], [.609, -.525], [.502, -.588], [.448, -.6], [.385, -.579], [.314, -.504], [.222, -.351], [.118, -.177], [.025, -.029]] },
    hind: { free: [5, 12], points: [[.025, .022], [.161, .072], [.341, 0], [.502, -.185], [.627, -.364], [.697, -.516], [.69, -.588], [.636, -.659], [.538, -.731], [.394, -.789], [.269, -.817], [.161, -.824], [.086, -.794], [.039, -.722], [.014, -.606], [.004, -.427], [0, -.229]] },
  },
}
/** A place on the hindwing its edge is measured from. */
const roots = [[.01, .02], [.015, -.05]]

/** A wing read from its root: where its edge is in every direction, and where the veins end on it. */
function wing({ free, points }, root, scallop, veins) {
  const path = [], marks = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]], before = a[2] ? a : points[i - 1] ?? a, after = b[2] ? b : points[i + 2] ?? b
    if (i === free[0] || i === free[1]) marks.push(path.length)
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
  // Angles run from the front edge (0) round to the back, a little past straight back.
  const turn = (x, z) => mod(Math.PI/2 - Math.atan2(z - root[1], x - root[0]) + .6, 2*Math.PI) - .6
  const rays = path.map(([x, z, s]) => ({ s, angle: turn(x, z), reach: Math.hypot(x - root[0], z - root[1]) }))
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
  const rim = path.slice(from, to + 1).filter((_, i) => i % 6 === 0 || i === to - from)
  /** How far it is to the free edge. Straight to it, as an edge is often met aslant from the root. */
  const near = (x, z, step = 4, begin = 0, end = rim.length - 1) => {
    let best = 9, along = 0
    for (let i = begin; i < end; i += step) {
      const to = Math.min(i + step, end), ax = rim[i][0], az = rim[i][1], bx = rim[to][0] - ax, bz = rim[to][1] - az, t = clamp(((x - ax)*bx + (z - az)*bz)/(bx*bx + bz*bz))
      const dx = x - ax - bx*t, dz = z - az - bz*t, d = dx*dx + dz*dz
      if (d < best) { best = d; along = i + (to - i)*t }
    }
    // Far inside a rough distance will do.
    if (step > 1 && best < .03) { const at = Math.floor(along); return near(x, z, 1, Math.max(0, at - 5), Math.min(rim.length - 1, at + 6)) }
    return [Math.sqrt(best), along/(rim.length - 1)]
  }
  const xs = path.map(p => p[0]), zs = path.map(p => p[1])
  return {
    path, root, veins, marks,
    box: [Math.min(0, ...xs) - .005, Math.min(...zs) - .01, Math.max(...xs) + .01, Math.max(...zs) + .01],
    /** rho: 0 at the root and 1 at the edge. edge: how far to the free edge, and along: where on it, 0 to 1. vein: which veins it lies between. round: 0 at the front of the root, 1 at the back. */
    read(x, z) {
      const far = Math.hypot(x - root[0], z - root[1])
      const n = clamp(Math.round((turn(x, z) - first)/(last - first)*(size - 1)), 0, size - 1), reach = table[3*n], vein = table[3*n + 1], out = far - reach
      // Nothing is painted far outside.
      if (out > .03) return null
      const [edge, along] = near(x, z)
      return { x, z, rho: far/reach, edge: out > 0 && vein > 0 && vein < veins - 1 ? 0 : edge, along, vein, round: table[3*n + 2] }
    }
  }
}

const scallops = { peacock: .004, tortoiseshell: .012, redAdmiral: .008, brimstone: 0, smallWhite: 0, commonBlue: .002 }
const made = new Map()
export function wings(species) {
  if (!made.has(species)) { const { fore, hind } = outlines[species]; made.set(species, [fore, hind].map((w, i) => wing(w, roots[i], scallops[species], 8))) }
  return made.get(species)
}

const ink = hex => { const c = new Color(hex); return [c.r, c.g, c.b] }
/** A place being painted. Each call lays a colour on what is there, as much as its mask says. */
class Paint {
  set(p) { Object.assign(this, p); this.c = [0, 0, 0]; this.soft = .008; this.frayed = null; return this }
  /** How far scales stand out over an edge here, about -1 to 1. */
  get rag() { return this.frayed ??= 2*mottle(this.x*70 + 3, this.z*70) + mottle(this.x*170, this.z*170 + 9) - 1.5 }
  lay(hex, amount = 1) { const k = clamp(amount); if (!k) return; const to = tints.get(hex) ?? tints.set(hex, ink(hex)).get(hex); for (let i = 0; i < 3; i++) this.c[i] += (to[i] - this.c[i])*k }
  /** How much of an oval covers this place. */
  oval(x, z, a, b = a, turn = 0, soft = this.soft) {
    const far = Math.max(a, b) + soft
    if (Math.abs(this.x - x) > far || Math.abs(this.z - z) > far) return 0
    const c = Math.cos(turn), s = Math.sin(turn), u = ((this.x - x)*c + (this.z - z)*s)/a, v = ((this.z - z)*c - (this.x - x)*s)/b
    return 1 - ease((Math.hypot(u, v) - 1)*Math.min(a, b), -soft, soft)
  }
  /** How much of a patch with these corners covers this place. Scales fray its edge. */
  patch(points, soft = .008, fray = .006) {
    const { x, z } = this, far = soft + 1.6*fray
    let box = boxes.get(points)
    if (!box) { const xs = points.map(p => p[0]), zs = points.map(p => p[1]); boxes.set(points, box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]) }
    if (x < box[0] - far || z < box[1] - far || x > box[2] + far || z > box[3] + far) return 0
    let best = 9, inside = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [ax, az] = points[j], [cx, cz] = points[i], bx = cx - ax, bz = cz - az, t = clamp(((x - ax)*bx + (z - az)*bz)/(bx*bx + bz*bz))
      best = Math.min(best, Math.hypot(x - ax - bx*t, z - az - bz*t))
      if (az > z !== cz > z && x < ax + bx*(z - az)/bz) inside = !inside
    }
    return 1 - ease((inside ? -best : best) + fray*this.rag, -soft, soft)
  }
  /** One spot in each space between two veins, at a depth from the edge. */
  row(depth, long, wide, from = 0, to = 6, soft = .25) {
    const n = Math.floor(this.vein)
    if (n < from || n > to) return 0
    return 1 - ease(Math.hypot((this.edge - depth)/long, (this.vein - n - .5)/wide), 1 - soft, 1 + soft)
  }
  band(a, b, soft = .012, fray = 0) { const d = this.edge + fray*this.rag; return ease(d, a - soft, a + soft)*(1 - ease(d, b - soft, b + soft)) }
  ripple(scale, size = 1) { return mottle(this.x*scale + 7, this.z*scale*size + 3) }
  /** Single pale scales on a dark ground, or the other way round, as much as amount says. */
  dust(hex, amount, size = 1) { this.lay(hex, clamp(amount)*(.35 + .65*ease(.6*mottle(this.x*75*size + 31, this.z*75*size) + .4*grain(Math.round(this.x*260), Math.round(this.z*260)), .3, .75))) }
}
const tints = new Map(), boxes = new Map()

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

const marks = {
  rapae: { tip: [[.789, .111], [.914, .048], [.978, -.05], [1.009, -.145], [.941, -.238], [.853, -.312], [.817, -.283], [.857, -.226], [.824, -.14], [.832, -.072], [.778, -.018]] },
  atalanta: {
    sash: [[.31, .117], [.382, .119], [.447, .006], [.466, -.033], [.512, -.047], [.531, -.11], [.575, -.158], [.616, -.213], [.604, -.295], [.572, -.361], [.53, -.375], [.493, -.334], [.512, -.273], [.476, -.189], [.481, -.122], [.428, -.11], [.396, -.054], [.36, -.025], [.343, .018], [.317, .035]],
    bar: [[.606, .11], [.688, .105], [.719, .018], [.712, -.037], [.657, -.033], [.625, .018]], brown: [[.729, .09], [.861, .072], [.958, .03], [.976, -.066], [.946, -.151], [.837, -.163], [.789, -.054], [.741, .006]], cream: [[.187, -.001], [.283, -.042], [.37, -.122], [.343, -.155], [.259, -.114], [.182, -.042]],
  },
  rhamni: { edge: [[.441, .324], [.585, .38], [.729, .409], [.862, .368], [1.006, .263], [1, .242], [.852, .341], [.729, .38], [.585, .355], [.441, .3]] },
  io: {
    costa: [[.004, .056], [.084, .135], [.187, .167], [.331, .199], [.458, .215], [.442, .174], [.331, .155], [.203, .12], [.092, .056]], bars: [[.044, .088], [.187, .167], [.331, .199], [.442, .215], [.434, .183], [.331, .169], [.195, .142], [.068, .076]], tip: [[.633, .231], [.785, .227], [.904, .191], [1.016, .104], [.992, .072], [.92, .088], [.865, .127], [.761, .167], [.633, .186]],
    bar: [[.332, .143], [.401, .155], [.382, .092], [.359, .019], [.345, .068]], wedge: [[.394, .151], [.434, .195], [.478, .076], [.434, .032], [.38, .084]], glow: [[.406, .183], [.436, .193], [.46, .126], [.434, .112], [.402, .143]],
    front: [[.441, .193], [.538, .209], [.637, .21], [.606, .139], [.602, .07], [.632, -.01], [.562, .004], [.512, .04], [.48, .099]], ring: [[.625, .19], [.697, .207], [.681, .151], [.681, .096], [.661, .044], [.619, .027], [.6, .086], [.606, .143]],
    pupil: [[.681, .183], [.757, .191], [.813, .112], [.777, .076], [.681, .086]], heart: [[.68, .112], [.777, .112], [.757, .052], [.705, .024], [.645, .041]], comma: [[.749, .19], [.793, .183], [.818, .158], [.818, .123], [.789, .139]],
    black: [[.685, .195], [.825, .185], [.895, .151], [.924, .088], [.924, .016], [.898, -.041], [.825, -.065], [.745, -.072], [.689, -.032], [.649, .032]], blue: [[.809, .126], [.845, .129], [.89, .094], [.911, .044], [.901, -.012], [.845, -.045], [.749, -.057], [.681, -.03], [.633, .014], [.637, .044], [.713, .028], [.769, .068]],
    lash: [[.259, -.191], [.319, -.203], [.331, -.227], [.287, -.287], [.259, -.344], [.235, -.319], [.239, -.247]], iris: [[.319, -.229], [.402, -.263], [.546, -.319], [.562, -.375], [.538, -.454], [.474, -.51], [.394, -.526], [.331, -.47], [.283, -.39], [.267, -.327], [.287, -.279]],
    eye: [[.394, -.287], [.452, -.287], [.484, -.335], [.49, -.398], [.476, -.454], [.434, -.49], [.38, -.496], [.335, -.462], [.316, -.41], [.327, -.359], [.355, -.319]],
  },
  icarus: { flash: [[.369, -.15], [.444, -.188], [.569, -.319], [.656, -.388], [.606, -.419], [.469, -.312], [.369, -.25]] },
  // The black dots along the edge of the common blue.
  moons: [[[.912, .106], [.906, .015], [.869, -.072], [.804, -.152], [.734, -.23]], [[.654, -.333], [.644, -.425], [.591, -.49], [.504, -.545], [.401, -.578], [.309, -.583], [.244, -.573]]],
  urticae: {
    costa: [[.004, .05], [.09, .138], [.346, .179], [.654, .162], [.654, .144], [.346, .144], [.169, .118], [.037, .035]], bars: [[.051, .088], [.096, .135], [.346, .176], [.493, .174], [.493, .156], [.346, .153], [.169, .129]],
    one: [[.301, .132], [.378, .135], [.39, .006], [.324, -.003], [.304, .051]], two: [[.449, .147], [.569, .153], [.596, 0], [.54, 0], [.487, .059]], three: [[.657, .147], [.787, .132], [.825, .035], [.743, .006], [.693, .041]],
    gold: [[.376, .135], [.45, .144], [.496, 0], [.407, -.009], [.388, .051]], gold2: [[.569, .15], [.657, .141], [.696, .012], [.604, -.009], [.593, .044]], gold3: [[.413, -.188], [.51, -.156], [.546, -.206], [.457, -.247]], white: [[.775, .132], [.825, .118], [.851, .047], [.822, .035]],
    tip: [[.819, .138], [.919, .118], [1, .059], [.951, -.088], [.897, -.074], [.846, .029]], dusk: [[.007, -.015], [.199, -.088], [.368, -.232], [.375, -.306], [.313, -.341], [.228, -.338], [.169, -.382], [.107, -.471], [.051, -.544], [-.001, -.559]], pale: [[.31, -.359], [.404, -.253], [.493, -.332], [.428, -.379], [.346, -.388]],
  },
}
const patterns = {
  peacock: {
    fore(p) {
      const m = marks.io
      p.lay(0x982d08); p.lay(0xa43a10, .5*p.ripple(16)); p.lay(0x7c220a, .5*ease(p.rho, .5, .95))
      veining(p, 0x4f170f, .55)
      // The root and the front edge are dusted with brass, and the edge is finely barred.
      const root = ease(p.x - .25*p.z, .3, .07); p.lay(0x4a3420, .85*root); p.dust(0x8f6f3c, .6*root)
      const costa = 1 - ease(p.round, .235, .29)
      p.lay(0x2a1f18, p.patch(m.costa, .01)*ease(p.x, .5, .44)); p.lay(0xcdb27a, .75*ease(Math.sin(p.x*215 + 30*p.z), .1, .7)*p.patch(m.bars, .006)*ease(p.x, .46, .4))
      p.lay(0x110c0b, p.patch(m.bar)); p.lay(0xd9781f, .9*p.patch(m.wedge, .03)); p.lay(0xe9c466, p.patch(m.glow, .022)); p.lay(0x110c0b, p.patch(m.front))
      p.lay(0x17100e, p.patch(m.tip, .01));
      // The eye fills the tip: pale yellow towards the root, a dark heart, and blue to violet scales outside it.
      p.lay(0x5a4a3c, p.band(-1, .085, .016, .01)); p.lay(0x7d6a58, .5*p.band(.03, .07, .012)); p.lay(0x2b201a, .75*p.band(-1, .016, .008))
      p.lay(0x110d12, p.patch(m.black, .012)); p.lay(0xeccb70, p.patch(m.ring)); p.lay(0x7a2415, p.patch(m.heart, .014)); p.lay(0x14090a, p.patch(m.pupil, .02)); p.lay(0xe6c566, p.patch(m.comma))
      const blue = p.patch(m.blue, .014, .012); p.lay(0x4f74c0, blue*(.45 + .75*p.ripple(75))); p.lay(0x7d68b4, .7*blue*ease(p.x + .6*p.z, .86, .72)); p.lay(0xdbe2f6, .9*blue*Math.max(p.oval(.818, .076, .026, .02, 0, .018), p.oval(.765, .02, .024, .018, 0, .018), .7*p.oval(.701, -.012, .03, .014, -.5, .018)))
      p.lay(0xb7b3dc, p.oval(.656, -.069, .037, .02, -.5, .01)); p.lay(0xc7c6e4, p.oval(.594, -.139, .017, .014, -.4))
    },
    hind(p) {
      const m = marks.io
      p.lay(0x883814); p.lay(0x783012, .6*p.ripple(12)); veining(p, 0x4a1d15, .4)
      const root = ease(Math.hypot(p.x, .8*(p.z + .05)), .42, .12); p.lay(0x4b3a24, .9*root); p.dust(0x8a6f42, .55*root)
      // Long hair along the body.
      const inner = ease(p.x, .17, .04); p.lay(0x5b4630, .9*inner); p.lay(0x8a7350, .5*inner*ease(Math.sin(p.x*330 + 5*p.ripple(9)), .2, .9))
      p.lay(0x54453a, p.band(-1, .13, .05, .012)); p.lay(0x7b6a5a, .5*p.band(.03, .1, .02)*p.ripple(40)); p.lay(0x2a1f1a, .7*p.band(-1, .014, .006))
      p.lay(0x16100f, p.patch(m.lash, .012)); p.lay(0xcfb891, p.patch(m.iris, .014)); p.lay(0x8f7c66, .8*p.patch(m.iris, .014)*ease(p.x, .5, .6)); p.lay(0x0f0c14, p.patch(m.eye, .01))
      for (const [x, z, a, b, t] of [[.434, -.347, .046, .056, -.5], [.404, -.402, .036, .034, 0], [.434, -.448, .03, .017, .2], [.353, -.448, .016, .03, .6]]) p.lay(0x5b83d8, p.oval(x, z, a, b, t, .014)*(.55 + .7*p.ripple(70)))
    },
    under(p, front) {
      p.lay(0x1b1614); p.lay(0x3a2c22, .55*ease(p.rho, .5, .72)); bark(p, 0x0b0909, 0x54443a)
      p.lay(0x080606, .8*(1 - ease(Math.abs(p.rho - .54 - .05*Math.sin(p.vein*2)), .012, .03))); p.lay(0x6b5a4d, .35*p.band(.05, .075, .01)); p.lay(0x0c0a0a, .6*p.band(-1, .012, .005))
      if (front) p.lay(0x6e5a48, .5*p.oval(.825, .104, .09, .05, -.5, .03)); else p.lay(0xb9ab95, .8*p.oval(.299, -.398, .012))
    },
  },
  tortoiseshell: {
    fore(p) {
      const m = marks.urticae
      p.lay(0xc24e12); p.lay(0xcb6218, .5*p.ripple(12)); p.lay(0xb0380c, .5*ease(p.rho, .55, .25)); veining(p, 0x7c2c10, .45)
      const root = ease(p.x - .2*p.z, .26, .1); p.lay(0x4a3a20, .9*root); p.dust(0x8d7540, .6*root)
      p.lay(0x17110f, p.patch(m.costa, .006)); p.lay(0xd9c48c, .85*ease(Math.sin(p.x*190), .1, .7)*p.patch(m.bars, .005))
      p.lay(0xf3c95c, p.patch(m.gold)); p.lay(0xf3c95c, p.patch(m.gold2)); p.lay(0xeebb52, p.patch(m.gold3, .02))
      for (const k of ['one', 'two', 'three', 'tip']) p.lay(0x17110f, p.patch(m[k]))
      p.lay(0xf2efe6, p.patch(m.white)); p.lay(0x17110f, p.oval(.399, -.121, .045, .064, .15, .01)); p.lay(0x17110f, p.oval(.534, -.121, .027, .031)); p.lay(0x17110f, p.oval(.607, -.056, .017, .021))
      border(p)
    },
    hind(p) {
      const m = marks.urticae
      p.lay(0xb84812); p.lay(0xc55c18, .5*p.ripple(12)); veining(p, 0x7c2c10, .4)
      p.lay(0xeec05a, p.patch(m.pale, .03)); p.lay(0x1e1510, p.patch(m.dusk, .03, .014))
      const root = ease(Math.hypot(p.x, .55*p.z), .4, .15); p.lay(0x4d3f26, .75*root); p.dust(0x86703f, .6*root)
      border(p)
    },
    under(p, front) {
      const m = marks.urticae
      if (front) { p.lay(0xb8915a); p.lay(0x2a201a, .9*ease(p.x, .26, .1)); for (const k of ['one', 'two', 'three']) p.lay(0x2b211b, .9*p.patch(m[k], .014, .01)); p.lay(0x5d4936, .8*p.patch(m.tip, .03)) }
      else { p.lay(0x57452f); p.lay(0x17120f, ease(p.rho + .05*Math.sin(p.vein*3.4) + .03*p.rag, .7, .64)) }
      bark(p, 0x1a1411, front ? 0xcdaa70 : 0x8d7358, .9); if (!front) veining(p, 0x6b5a44, .35*ease(p.rho, .7, .5), .003)
      p.lay(0x241d1a, .85*p.band(.03, .085, .01, .012)); p.lay(0x40586f, .5*p.row(.057, .018, .36)); p.lay(0x6f5a43, .7*p.band(-1, .02, .006))
    },
  },
  brimstone: {
    both(p, front, under, female) {
      const ground = female ? (under ? 0xc9d8a0 : 0xdfe8bf) : under ? 0xc9cf58 : front ? 0xeed512 : 0xe8d423
      p.lay(ground); p.lay(female ? 0xf2f4df : under ? 0xd9dc78 : 0xf3e033, .5*p.ripple(7)); p.lay(female ? 0xc4d29a : 0xd2cd42, (under ? .5 : .28)*ease(p.rho, .35, .05))
      // The veins stand out pale on the reverse, so that the folded wings pass for a leaf.
      veining(p, under ? (female ? 0xe6edca : 0xe6e9a4) : female ? 0xcbd8a6 : 0xd6c528, under ? .8 : .5, under ? .006 : .004)
      if (under) veining(p, female ? 0x9fb276 : 0x9fa845, .35, .0025)
      const spot = front ? [.476, .179] : [.427, -.234], r = front ? .019 : .028
      p.lay(under ? 0x8d5a2c : 0xe98a1c, p.oval(...spot, r, r, 0, .009)); if (under) p.lay(0xcdb06c, .8*p.oval(...spot, r*.5, r*.5, 0, .009))
      const tip = Math.abs(p.vein - Math.round(p.vein)); p.lay(0x8d5a3a, .9*(1 - ease(Math.hypot(tip*.1, p.edge), .004, .011))*ease(p.vein, -.6, -.2))
      if (front) p.lay(0xa5683a, .6*ease(p.x, .55, .7)*p.patch(marks.rhamni.edge, .006, .002))
    },
  },
  commonBlue: {
    both(p, front, under, female) {
      const free = ease(p.along, 0, .05)*ease(1 - p.along, 0, front ? .05 : .12)
      // Along the edge every space between two veins has a black arc, an orange moon and a black dot on white.
      const moons = (orange, k) => {
        if (p.edge > .2) return
        for (const [x, z] of marks.moons[front ? 0 : 1]) {
          const [a, b] = roots[front ? 0 : 1], l = Math.hypot(x - a, z - b), c = (x - a)/l, s = (z - b)/l, t = Math.atan2(s, c), at = (d, long, wide) => p.oval(x - c*d, z - s*d, long, wide, t, .008)
          p.lay(0x2a201b, .85*k*(under ? at(.07, .034, .038) : at(.034, .03, .036))); p.lay(orange, k*(under ? at(.054, .036, .034) : at(.022, .028, .031))); if (under) p.lay(0xf1ece2, .9*k*at(-.002, .04, .034)); p.lay(0x2a201b, k*(under ? at(0, .014, .017) : at(-.01, .02, .021)))
        }
      }
      if (!under) {
        if (female) { p.lay(0x5b4030); p.lay(0x6d5038, .5*p.ripple(14)); p.lay(0x5d74c4, .4*ease(p.rho, .5, .05)*(.3 + .9*p.ripple(50))); veining(p, 0x33241b, .5); moons(0xd9761e, front ? .7 : 1); if (front) p.lay(0x1d1512, p.oval(.521, .048, .016, .04)) }
        else { p.lay(0x4457b8); p.lay(0x5a6fce, .5*p.ripple(9)); p.lay(0x6f8fd8, .5*ease(p.rho, .4, .05)); veining(p, 0x8296dc, .5, .0035) }
        p.lay(0x1c1720, .9*ease(p.edge, .004 + (female ? .046 : .05)*free, .036*free)*ease(free, 0, .3))
      } else {
        p.lay(female ? 0xa98b6e : 0xb5a898); p.lay(female ? 0xb99c7c : 0xc4b9a8, .5*p.ripple(12)); p.dust(female ? 0x8c6f55 : 0x94897c, .5)
        const root = ease(p.x + (front ? .2 : .1)*p.z, female ? .16 : .24, .05); p.lay(0x7fa3b2, .65*root); p.dust(0x3c5661, .5*root); veining(p, female ? 0x8a6d52 : 0x94887a, .4, .003)
        const spot = (x, z, a = .019, b = a, t = 0) => { p.lay(0xf3eee5, p.oval(x, z, a + .016, b + .016, t, .007)); p.lay(0x1e1816, p.oval(x, z, a, b, t, .007)) }
        if (front) { spot(.365, .033); spot(.521, .048, .012, .036); spot(.685, .113); spot(.725, .043, .02); spot(.719, -.021, .018, .021); spot(.669, -.085, .018, .028); spot(.584, -.119, .02) }
        else {
          p.lay(0xf3eee5, .8*p.patch(marks.icarus.flash, .02, .01)*(female ? 1 : .5))
          spot(.231, -.046, .023); spot(.206, -.175, .015); spot(.16, -.259, .014); spot(.113, -.394, .015); p.lay(0xf3eee5, .9*p.oval(.334, -.206, .02, .034, .3)); spot(.416, -.1, .023); spot(.477, -.216, .018); spot(.512, -.328, .019, .016); spot(.477, -.375, .017); spot(.409, -.415, .018); spot(.316, -.419, .017); spot(.225, -.441, .024, .013, .3)
        }
        moons(female ? 0xe07f22 : 0xd99a4a, front ? .65 : 1); p.lay(0x4a3a30, .85*p.band(.042, .05, .004)*free)
      }
      // A white fringe along the free edge.
      const fringe = ease(p.edge, .002 + .042*free, .034*free); p.lay(0xf4f1ea, fringe); p.lay(0xb9b2a8, .35*fringe*ease(Math.sin(p.vein*75), .2, .9))
    },
  },
  redAdmiral: {
    fore(p) {
      p.lay(0x15100f); p.lay(0x46311f, .6*ease(p.rho, .55, .1)); p.dust(0x5a4430, .5*ease(p.rho, .4, .1)); veining(p, 0x070505, .5)
      p.lay(0xbb4419, p.patch(marks.atalanta.sash, .008, .008)); veining(p, 0x3a1008, .5*ease(p.x, .3, .36), .003); admiral(p)
      p.lay(0x40302a, .8*p.band(-1, .014, .005)); p.lay(0xe9e7e2, .9*p.band(-1, .012, .004)*ease(Math.abs(p.vein % 1 - .5), .3, .14))
    },
    hind(p) {
      p.lay(0x15100f); p.lay(0x4a3322, .6*ease(p.rho, .7, .15)); p.dust(0x5f4833, .5*ease(p.rho, .6, .2)); veining(p, 0x0b0807, .4)
      const inner = ease(p.x, .1, .03); p.lay(0x5a4636, .8*inner)
      p.lay(0xb64d1b, p.band(.02, .145, .009, .008)*ease(p.vein, .2, .6)*ease(p.vein, 6.7, 6.2)); p.lay(0x120d0c, p.row(.082, .017, .14, 1, 5)); p.lay(0x4a6cae, .9*p.oval(.054, -.735, .035, .018, .1, .012))
      p.lay(0x120d0c, .9*p.band(-1, .016, .004)); p.lay(0xe9e7e2, .8*p.band(-1, .01, .003)*ease(Math.abs(p.vein % 1 - .5), .3, .14))
    },
    under(p, front) {
      if (front) {
        p.lay(0x1b1513); p.lay(0x6b523a, .9*p.patch(marks.atalanta.brown, .03, .014)); p.lay(0xb8484a, p.patch(marks.atalanta.sash, .01, .008)); p.lay(0x4f70b0, .85*p.oval(.283, .054, .03, .045, .4, .014)); p.lay(0xb9a98c, .5*p.band(-1, .03, .012))
        bark(p, 0x15100e, 0x6b5743, 1); admiral(p)
      } else {
        p.lay(0x2c2119); p.lay(0x5d4835, .7*ease(p.ripple(9), .5, .7)); p.lay(0x120d0b, .8*ease(p.ripple(13, 1.3), .52, .7)); p.lay(0x8a6a44, .75*p.band(.03, .2, .06, .03)*ease(p.ripple(7), .25, .55))
        p.lay(0xb7a685, .9*p.patch(marks.atalanta.cream, .012, .01)); p.lay(0x22313a, .6*p.row(.14, .028, .3, 1, 5)); bark(p, 0x15100e, 0x7d6850, 1.1)
      }
      p.lay(0xd8d2c6, .7*p.band(-1, .009, .003)*ease(Math.abs(p.vein % 1 - .5), .3, .14))
    },
  },
  smallWhite: {
    both(p, front, under, female) {
      p.lay(under && !front ? 0xe6dfa4 : female ? 0xf2edd8 : 0xf5f4ec); p.lay(0xffffff, .3*p.ripple(8)); veining(p, under ? 0xc9c49c : 0xd5d2c0, .55)
      if (under && !front) { p.dust(0x8f9072, .55); p.lay(0x8b8e74, .35*(1 - ease(Math.abs(p.round - .5), .03, .1))*ease(p.rho, .95, .3)); p.lay(0xefc250, .8*(1 - ease(p.round, .1, .2))*ease(p.x, .3, .1)) }
      else { const root = ease(p.rho, female ? .6 : .42, .04); p.lay(0x6f7378, (female ? .55 : .5)*root); p.dust(0x54575c, (female ? .55 : .45)*root); if (female) p.dust(0xa9a498, .3) }
      if (!front) { if (!under) p.lay(0x4c4643, .9*p.oval(.484, -.251, .04, .034, 0, .014)); return }
      const tip = p.patch(marks.rapae.tip, .03, .014)
      if (under) p.lay(0xe9dc98, .8*tip); else { p.lay(female ? 0x5f5856 : 0x6a6462, .85*tip); p.dust(0x2b2726, .8*tip) }
      const black = under ? 0x3b3634 : female ? 0x2f2a29 : 0x3f3a39
      p.lay(black, p.oval(.565, -.217, .036, .038, 0, .005 + .01*p.ripple(60)))
      if (female || under) p.lay(black, p.oval(.38, -.337, .036, .034, .5, .005 + .01*p.ripple(60)))
      if (female && !under) p.lay(black, .6*p.oval(.269, -.358, .07, .016, -1, .014))
    },
  },
}
function admiral(p) {
  p.lay(0xf1eee6, p.patch(marks.atalanta.bar, .007, .006)); for (const [x, z, a, b, t] of [[.748, -.114, .035, .039, 0], [.657, -.148, .018, .016, 0], [.825, -.076, .016, .014, 0], [.857, -.028, .01, .011, 0], [.849, .045, .013, .032, .5]]) p.lay(0xf1eee6, p.oval(x, z, a, b, t))
}
function border(p) {
  p.lay(0x17110f, p.band(.02, .1, .01, .008)); p.lay(0x17110f, p.row(.1, .03, .46)); p.lay(0x7f9fd6, p.row(.073, .022, .3, 0, 6, .35)*(.7 + .5*p.ripple(60)))
  p.lay(0x7a6047, .9*p.band(-1, .03, .006)); p.lay(0x1f1613, .8*p.band(.01, .017, .003)); p.lay(0xb79f80, .6*p.band(-1, .007, .003))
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
    for (let j = 0; j < half; j++) for (let i = 0, last = -1; i < half; i++) {
      const sum = [0, 0, 0], row = (j + under*half)*size + back*half, to = 4*(row + i)
      let count = 0
      for (let n = 0; n < samples*samples; n++) {
        const u = (i + (n % samples + .5)/samples)/half, v = (j + (Math.floor(n/samples) + .5)/samples)/half
        const here = w.read(x0 + (x1 - x0)*u, z0 + (z1 - z0)*v)
        if (!here) continue
        p.set(here); count++
        if (draw.both) draw.both(p, !back, !!under, female); else if (under) draw.under(p, !back); else draw[back ? 'hind' : 'fore'](p)
        // The membrane is drawn up between the veins.
        const fold = 1 + .07*Math.cos(2*Math.PI*mod(p.vein, 1))*ease(p.rho, .3, .6)*-1
        for (let c = 0; c < 3; c++) sum[c] += p.c[c]*fold
      }
      // Outside the wing the colour of its edge goes on, so that none else bleeds in from a distance.
      if (!count) { if (last >= 0) data.copyWithin(to, to - 4, to); continue }
      out.setRGB(...sum.map(v => v/count)).convertLinearToSRGB()
      data[to] = Math.round(255*clamp(out.r)); data[to + 1] = Math.round(255*clamp(out.g)); data[to + 2] = Math.round(255*clamp(out.b)); data[to + 3] = 255
      if (last < 0) for (let k = 4*row; k < to; k += 4) data.copyWithin(k, to, to + 4)
      last = i
    }
  }
  // A white corner for the body, which has colours of its own, with the rings of the feelers along one side. No wing reaches it.
  for (let j = 0; j < size/16; j++) for (let i = 0; i < size/16; i++) data.fill(i < size/22 || size < 200 ? 255 : j % 3 ? 42 : 205, 4*((j + half)*size + size - size/16 + i), 4*((j + half)*size + size - size/16 + i) + 3)
  const map = Object.assign(new DataTexture(data, size, size), { name: 'Wings', colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true })
  maps.set(key, map)
  return map
}
/** Where a place on a wing lies on the map. */
export function place(w, x, z, back, under) {
  const [x0, z0, x1, z1] = w.box
  return [((x - x0)/(x1 - x0) + back)/2, ((z - z0)/(z1 - z0) + under)/2]
}
export const plain = [1 - 1/22, .5 + 1/32]
/** Where a place along a feeler lies on the map, 0 at the head and 1 at the club. */
export const rings = t => [1 - 1/128, .5 + (.5 + 31*Math.min(1, t))/512]
