import { Box3, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute,
  Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Shape, ShapeGeometry, Vector3 } from 'three'
import { hideDetail, linenDetail, lacquerDetail } from './finishes.ts'
import { Form } from './patches.js'

// UntappdBolaget patterns cut in mm. Smooth coincident poles within a patch
// without rounding the menu's square edges.
const tau = 2 * Math.PI, WELD = 1e-6
const UMBRELLA = { length: 640, crook: 27, end: 8, furled: 25, shaft: 6, neck: 34 }
class Pattern extends Form {
  grids = []
  get count() { return this.position.length / 3 }
  patch(tint, cols, rows, vertex) {
    this.grids.push([this.count, cols, rows])
    super.patch(tint, cols, rows, vertex)
  }
  tone(from, paint) {
    const colour = new Color()
    const { position: p, colours: c } = this
    for (let k = 3 * from; k < p.length; k += 3) {
      colour.setRGB(c[k], c[k + 1], c[k + 2])
      paint(p[k] * 1000, p[k + 1] * 1000, p[k + 2] * 1000, colour)
      c[k] = colour.r
      c[k + 1] = colour.g
      c[k + 2] = colour.b
    }
  }
  stroke(tint, points, radius, taper = 0, subdivisions = 3, sides = 6) {
    const path = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
    const rows = subdivisions * (points.length - 1)
    const frames = path.computeFrenetFrames(rows, false)
    const centers = path.getSpacedPoints(rows)
    this.patch(tint, sides, rows, (u, v) => {
      const i = Math.round(rows * v)
      const r = radius * (1 - taper + taper * Math.sin(Math.PI * v))
      const p = centers[i]
        .clone()
        .addScaledVector(frames.normals[i], r * Math.cos(tau * u))
        .addScaledVector(frames.binormals[i], r * Math.sin(tau * u))
      return [p.x, p.y, p.z]
    })
  }

  geometry() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colours, 3))
    geometry.setIndex(this.index)
    this.normals(geometry)
    return geometry
  }
  normals(geometry) {
    geometry.computeVertexNormals()
    const { position, normal } = geometry.attributes
    const p = position.array, n = normal.array
    const same = (a, b) =>
      Math.abs(p[3 * a] - p[3 * b]) + Math.abs(p[3 * a + 1] - p[3 * b + 1]) + Math.abs(p[3 * a + 2] - p[3 * b + 2]) < WELD
    const weld = (first, last, step) => {
      let x = 0, y = 0, z = 0
      for (let k = first; k <= last; k += step) { x += n[3 * k]; y += n[3 * k + 1]; z += n[3 * k + 2] }
      const length = Math.hypot(x, y, z)
      if (!length) return
      for (let k = first; k <= last; k += step) { n[3 * k] = x / length; n[3 * k + 1] = y / length; n[3 * k + 2] = z / length }
    }
    for (const [start, cols, rows] of this.grids) {
      for (let j = 0; j <= rows; j++) {
        const first = start + j * (cols + 1), last = first + cols
        let pole = true
        for (let k = first + 1; k <= last && pole; k++) pole = same(first, k)
        if (pole) weld(first, last, 1)
        else if (same(first, last)) weld(first, last, cols)
      }
    }
    normal.needsUpdate = true
  }
}
const THINGS = {
  handbag: { width: 280, height: 196, depth: 100, grip: 244 },
  coat: { length: 460, width: 290, height: 98, grip: 50 },
  scarf: { length: 330, width: 170, height: 50, grip: 51 },
  phone: { length: 150, width: 72, height: 8 },
}
const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }
function lookOf(looks, count, cloth) {
  while (looks.length < count) looks.push(cloth)
}
/** A rounded rectangle's outline at `u` round it (−1…1 each way): `power` 2 is an oval, more is squarer. */
const squared = (u, power) => {
  const c = Math.cos(tau * u), s = Math.sin(tau * u)
  return [Math.sign(c) * Math.abs(c) ** (2 / power), Math.sign(s) * Math.abs(s) ** (2 / power)]
}

/** `colour`, `by` as light (its own hue). */
const shade = (colour, by) => new Color(colour).multiplyScalar(by)

/** A leather handbag (mm, its bottom's middle the origin, its front +z): a soft-cornered body, a flap with a brass
 * clasp, and a rolled handle standing up. */
function handbag({ accent, trim }, simple) {
  const { width, height, depth } = THINGS.handbag
  const shape = new Pattern(), looks = []
  const leather = shade(accent, 0.8), dark = shade(accent, 0.45)
  const cols = simple ? 16 : 32
  // Bottom to top: [height, half width, half depth], shares of the bag's.
  const rings = [[0, 0, 0], [0, 0.93, 0.86], [0.03, 0.985, 0.97], [0.12, 1, 1], [0.45, 0.985, 0.94],
    [0.8, 0.94, 0.7], [0.95, 0.9, 0.52], [1, 0.86, 0.42], [1, 0, 0]]
  shape.patch(leather, cols, rings.length - 1, (u, v) => {
    const [y, w, d] = rings[Math.round(v * (rings.length - 1))]
    const [x, z] = squared(u, 5)
    // The sides sag in a little between the corners; darker toward the seat.
    const sag = 1 - 0.05 * Math.sin(Math.PI * y) * (1 - Math.abs(x))
    return [x * w * width / 2, y * height, z * d * depth / 2 * sag, 0.62 + 0.42 * Math.min(1, y * 1.6)]
  })
  // The flap over the top and down the front, rounded below; its edge stitched in a darker line.
  const front = (y) => {
    const t = y / height
    const at = rings.slice(1, -1).findIndex(([h]) => h >= t)
    const [a, b] = [rings[Math.max(1, at)], rings[at + 1]]
    return (a[2] + (b[2] - a[2]) * (b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0)) * depth / 2
  }
  const flap = (inset, off, tint, light) => shape.patch(tint, simple ? 8 : 36, simple ? 5 : 16, (u, v) => {
    const s = 2 * u - 1
    const half = (0.42 - 0.03 * v) * width - inset
    // Its lower edge hangs lowest in the middle.
    const drop = (118 - 34 * Math.abs(s) ** 3 - inset) * Math.max(0, (v - 0.25) / 0.75)
    const y = height - drop
    if (v < 0.25) return [s * half, height + off + 1.5 * Math.sin(Math.PI * v * 4) + 1, -0.4 * front(height) + v * 4 * 1.4 * front(height), light]
    return [s * half, Math.min(height + off, y + off * 0.3), front(y) + off + 0.6, light * (1 - 0.12 * v)]
  })
  flap(0, 2.4, dark, 1)
  flap(5, 3.6, leather, 1.12)
  if (!simple) {
    // Roll the flap edge and follow its curved cut with short saddle stitches.
    const edge = (s, inset) => {
      const y = height - 118 + 34 * Math.abs(s) ** 3 + inset
      return [s * (.39 * width - inset), y + 1, front(y) + 4.8]
    }
    shape.stroke(dark, Array.from({ length: 25 }, (_, i) => edge(i / 12 - 1, 0)), 1.35, 0, 1, 8)
    for (let i = 0; i < 44; i++) shape.patch(0xe4b486, 1, 1, (u, v) => {
      const [x, y, z] = edge((i + .76 * u) / 22 - 1, 8)
      return [x, y + .85 * v, z + .3]
    })
    for (const sign of [-1, 1]) {
      shape.patch(dark, 12, 1, (u, v) => {
        const [x, z] = squared(u, 4)
        return [sign * 64 + 10 * x, height - 9 + 17 * v, 4 + 8 * z]
      })
    }
  }
  lookOf(looks, shape.count, simple ? 'leather' : 'hide')
  // The clasp.
  shape.patch(0xc99a4c, simple ? 10 : 36, 3, (u, v) => {
    const [x, y] = squared(u, 4)
    const r = [1, 1, 0.8, 0][Math.round(3 * v)], z = [0, 5, 7, 7][Math.round(3 * v)]
    return [x * 15 * r, height - 104 + y * 9 * r, front(height - 104) + 3 + z * (simple ? 1 : .68), 0.85 + 0.35 * v]
  })
  if (!simple) {
    // A rotating bar stands proud of the recessed plate within its old depth.
    shape.patch(0xe6b55e, 24, 3, (u, v) => {
      const [x, y] = squared(u, 3)
      const r = [1, 1, .84, 0][Math.round(3 * v)]
      return [x * 8 * r, 92 + y * 2.4 * r, front(92) + 7.5 + 2.5 * Math.min(1, v * 1.5)]
    })
    for (const sign of [-1, 1]) shape.patch(0xd7a352, 24, 8, (u, v) => {
      const r = 9 + 2.2 * Math.cos(tau * v)
      return [sign * 64 + r * Math.cos(tau * u), height + 12 + r * Math.sin(tau * u), 4 + 2.2 * Math.sin(tau * v)]
    })
  }
  lookOf(looks, shape.count, simple ? 'satin' : 'brass')
  // Its handle, from ring to ring over the middle.
  const top = THINGS.handbag.grip + 4
  shape.stroke(trimmed(trim, dark), [[-66, height - 14, 4], [-62, height + 18, 3], [-40, top - 8, 1], [0, top, 0], [40, top - 8, 1], [62, height + 18, 3], [66, height - 14, 4]],
    5.4, 0, simple ? 2 : 3, simple ? 5 : 7)
  lookOf(looks, shape.count, simple ? 'leather' : 'hide')
  if (simple) for (const s of [-1, 1]) shape.patch(0xc99a4c, 6, 1, (u, v) => {
    const [x, z] = squared(u, 2)
    return [s * 64 + 8 * x, height - 4 + 9 * v, 4 + 8 * z]
  })
  lookOf(looks, shape.count, 'satin')
  return { shape, looks }
}
/** A pale trim would make a white handle: only a dark or strong one is the leather's. */
function trimmed(trim, otherwise) {
  const c = new Color(trim)
  return Math.max(c.r, c.g, c.b) < 0.3 ? c : otherwise
}
/**
 * Something of cloth, folded (mm, x along it from its grip, y up from the seat, z across), a rounded slab a fold: laid
 * flat, and hanging from the hand when turned. The near end is gathered, where it is held.
 */
function folded(size, folds, simple, soft) {
  const shape = new Pattern()
  const { length, width } = size
  folds.forEach(({ tint, low, thick, narrower, shorter, aside }, layer) => {
    const top = layer === folds.length - 1
    shape.patch(tint, simple ? 14 : 24, simple ? 9 : 18, (u, v) => {
      const [cz, cy] = squared(u, 2.5)
      const end = v === 0 || v === 1, s = v * v * (3 - 2 * v)
      // Gathered in the first fifth, rounded off at the far end.
      const half = end ? 0 : (width - narrower) / 2 * (0.5 + 0.5 * ease(v / 0.22)) * (1 - 0.1 * ease((v - 0.88) / 0.12))
      // Lengthwise folds, out from where it is gathered, and a sag between them.
      const crease = cy > 0 && !end ? soft * (top ? 1 : 0.4) * (Math.sin(7 * cz + 1.4 * Math.sin(2.6 * v) + 2 * layer) + 0.8 * Math.sin(4.4 * v + 2.4 * cz)) * cy : 0
      // The upper fold hangs a little over the edges of the ones under it.
      const droop = top && low > 0 ? low * 0.55 * Math.abs(cz) ** 6 * (end ? 0 : 1) : 0
      const y = Math.max(0, low + thick / 2 - droop + (end ? 0 : cy * thick / 2 + crease))
      return [4 + (length - 8 - shorter) * s, y, aside * s + cz * half, 0.58 + 0.34 * (cy + 1) / 2 + 0.022 * crease]
    })
  })
  return shape
}

/** A winter coat, folded in with its lining showing under it, its collar at the near end, its buttons down the front
 * edge, and the scarf that goes with it laid across. */
function coat({ accent, trim, shirt, coat: worn }, simple) {
  const { height } = THINGS.coat
  // Darker than the jacket they sit in.
  const cloth = shade(accent, accent === worn ? 0.55 : 0.75), lining = shade(trim, 0.7)
  const shape = folded(THINGS.coat, [
    { tint: cloth, low: 0, thick: 42, narrower: 10, shorter: 0, aside: 0 },
    { tint: lining, low: 34, thick: 20, narrower: 14, shorter: 12, aside: 12 },
    { tint: cloth, low: 44, thick: 56, narrower: 0, shorter: 34, aside: -5 },
  ], simple, 5)
  // The sleeve folded back over it, its cuff toward the far end.
  shape.patch(cloth, simple ? 8 : 14, simple ? 6 : 12, (u, v) => {
    const [z, y] = squared(u, 2.2)
    const end = v === 0 || v === 1, half = end ? 0 : 54 - 12 * v
    return [70 + 330 * v, height - 13 + (end ? 5 : 10 + 14 * y + 3 * Math.sin(12 * v + 2 * z)), -52 + 74 * v + 16 * Math.sin(3 * v) + z * half, 0.7 + 0.32 * (y + 1) / 2]
  })
  // Its collar, turned down round the near end.
  shape.patch(shade(accent, accent === worn ? 0.36 : 0.5), simple ? 8 : 14, 4, (u, v) => {
    const s = 2 * u - 1
    return [20 + 74 * v - 20 * s * s * (1 - v), height - 6 + 17 * Math.sin(Math.PI * (0.12 + 0.76 * v)) - 22 * s ** 4, s * (72 + 40 * v), 0.8 + 0.35 * v]
  })
  // The scarf across it, down both edges.
  const plain = shade(shirt, 0.72)
  const over = [[-138, 14], [-150, 50], [-134, 90], [-70, height + 14], [-30, height + 21], [10, height + 23], [50, height + 22], [80, height + 13], [128, 94], [150, 58], [153, 24], [170, 4]]
  shape.patch(plain, simple ? 6 : 10, over.length - 1, (u, v) => {
    const [z, y] = over[Math.round(v * (over.length - 1))]
    const s = 2 * u - 1, ruck = 3 * Math.sin(5 * s + 9 * v)
    return [292 + 26 * v + s * (50 - 9 * Math.sin(Math.PI * v)), Math.max(2, y + ruck - 5 * s ** 6), z, 0.84 + 0.05 * ruck]
  })
  const band = shape.count
  for (let i = 0; i < (simple ? 6 : 11); i++) {
    const x = 272 + 92 * (i / (simple ? 5 : 10))
    shape.stroke(plain, [[x, 5, 166], [x + 2 * Math.sin(3 * i), 4, 180], [x + 5 * Math.sin(5 * i), 3, 194]], 2.8, 0.2, 1, 4)
  }
  shape.tone(band, (_x, _y, _z, colour) => { colour.multiplyScalar(0.92) })
  const looks = []
  lookOf(looks, shape.count, 'wool')
  for (let i = 0; i < 2; i++) shape.patch(0x1c1613, simple ? 6 : 10, 2, (u, v) => {
    const r = 11 * [1, 0.9, 0][Math.round(2 * v)]
    return [150 + 84 * i + r * Math.cos(tau * u), height - 8 + [0, 5, 5.5][Math.round(2 * v)], 84 + r * Math.sin(tau * u)]
  })
  lookOf(looks, shape.count, 'leather')
  return { shape, looks }
}
function scarf({ accent }, simple) {
  const { length, width, height } = THINGS.scarf
  const cloth = shade(accent, 1.05), stripe = shade(accent, 0.6).lerp(new Color(CREAM), 0.55)
  const shape = folded(THINGS.scarf, [
    { tint: cloth, low: 0, thick: 20, narrower: 0, shorter: 0, aside: 0 },
    { tint: shade(accent, 0.85), low: 15, thick: 18, narrower: 6, shorter: 8, aside: 5 },
    { tint: cloth, low: 28, thick: 20, narrower: 4, shorter: 22, aside: -4 },
  ], simple, 1.7)
  // Too few rows on a phone to draw it sharp.
  if (!simple) shape.tone(0, (x, _y, _z, colour) => {
    const at = x / length
    if (at > 0.86 && at < 0.9 || at > 0.78 && at < 0.82) colour.lerp(stripe, 0.85)
  })
  const tassels = simple ? 7 : 13
  for (let i = 0; i < tassels; i++) {
    const z = (i / (tassels - 1) - 0.5) * (width - 34), lean = 5 * Math.sin(4 * i)
    shape.stroke(shade(accent, 0.95), [[length - 12, height * 0.45, z], [length + 10, height * 0.22, z + lean / 2], [length + 28, 3, z + lean]], 3, 0.2, 1, 4)
  }
  const looks = []
  lookOf(looks, shape.count, 'wool')
  return { shape, looks }
}

/** A phone lying on its face (mm, its bottom's middle the origin, x along it): its case's back and the camera's bump. */
function phone({ accent }, lenses, simple) {
  const { length, width, height } = THINGS.phone
  const cover = shade(accent, 0.85)
  const shape = new Pattern(), looks = []
  const slab = (tint, at, half, tall, cols, power) => {
    const rings = [[0, 0], [0, 0.97], [0.3, 1], [0.75, 1], [1, 0.965], [1, 0]]
    shape.patch(tint, cols, rings.length - 1, (u, v) => {
      const [y, r] = rings[Math.round(v * (rings.length - 1))]
      const [x, z] = squared(u, power)
      const inset = (1 - r) * Math.min(...half)
      return [at[0] + (r ? x * (half[0] - inset) : 0), at[1] + y * tall, at[2] + (r ? z * (half[1] - inset) : 0), y < 0.5 ? 0.6 : 1]
    })
  }
  const bevel = simple ? 0 : .35
  slab(cover, [0, 0, 0], [length / 2 - bevel, width / 2 - bevel], height, simple ? 16 : 64, 9)
  slab(shade(0x2a2c33, 1), [length / 2 - 22, height, -width / 2 + 21], [15, 14], 1.6, simple ? 8 : 16, 5)
  const centres = lenses === 3 ? [[-6,-6], [6,0], [-6,6]] : [[-6,-5], [6,5]]
  if (!simple) {
    lookOf(looks, shape.count, 'satin')
    slab(0x838991, [0, .6, 0], [75, 35.8], 6.7, 64, 9)
    for (const [x, z] of centres) slab(0x959699, [53 + x, 9.6, -15 + z], [4.6, 4.6], .65, 32, 2)
    for (const x of [12, 31]) slab(0x999ca4, [x, 3, 35.5], [7, .5], 2, 20, 4)
    slab(0x999ca4, [23, 3, -35.5], [9, .5], 2, 20, 4)
    lookOf(looks, shape.count, 'alloy')
  }
  for (const [x, z] of centres) {
    const radius = simple ? 4.6 : 3.95
    slab(0x070b14, [53 + x, 9.6, -15 + z], [radius, radius], simple ? .8 : .74, simple ? 6 : 32, 2)
    if (!simple) slab(0x243b51, [53 + x, 10.32, -15 + z], [2.4, 2.4], .08, 24, 2)
  }
  lookOf(looks, shape.count, simple ? 'leather' : 'lens')
  return { shape, looks }
}
const CREAM = 0xf0e6d0, WINE = 0x7a1d22, INK = 0x4a3a30, GOLD = 0xb98a3e

/** A table menu in its stand (mm): a card held upright in a walnut block, printed alike on both faces. */
function menu(shape, accent, simple, looks) {
  const box = (tint, w, h, d, x, y, z, lean = 0) => {
    // Six faces, each its own patch, so its edges stay sharp.
    const faces = [
      (a, b) => [a, b, 1], (a, b) => [-a, b, -1], (a, b) => [1, b, -a], (a, b) => [-1, b, a], (a, b) => [a, 1, -b], (a, b) => [a, -1, b],
    ]
    faces.forEach((face, i) => shape.patch(tint, 1, 1, (u, v) => {
      const [fx, fy, fz] = face(2 * u - 1, 2 * v - 1)
      const up = y + h / 2 + fy * h / 2
      return [x + fx * w / 2, up, z + fz * d / 2 - lean * up, [1, 1, 0.85, 0.85, 1.1, 0.5][i]]
    }))
  }
  box(accent, 112, 18, 34, 0, 0, 0)
  if (!simple) lookOf(looks, shape.count, 'grain')
  box(CREAM, 98, 138, 2, 0, 14, 0)
  for (const s of [-1, 1]) {
    const line = (tint, w, h, x, y) => shape.patch(tint, 1, 1, (u, v) =>
      [s * (x + (u - 0.5) * w), y + (v - 0.5) * h, s * 1.5])
    // The house's frame and bow tie, a heading and lines of small print.
    for (const y of [24, 146]) line(GOLD, 84, 1.6, 0, y)
    for (const x of [-42, 42]) line(GOLD, 1.6, 122, x, 85)
    for (const t of [-1, 1]) shape.patch(WINE, 1, 1, (u, v) => [s * (t * 13 * u), 131 + (2 * v - 1) * (1.6 + 5.4 * u), s * 1.6])
    line(INK, 44, 4, 0, 114)
    for (let i = 0; i < 7; i += simple ? 2 : 1) {
      const w = [34, 41, 28, 38, 45, 31, 36][i], y = 102 - 10.5 * i
      line(INK, w, 2.2, -33 + w / 2, y)
      line(WINE, 9, 2.2, 30, y)
    }
  }
}

/** A stoneware bowl (mm), 120 across. */
function bowl(shape, tint, compact) {
  const profile = [[0, 0], [31, 0], [33, 3], [45, 11], [56, 27], [60, 40], [59, 42.5], [56.5, 42], [52, 28], [40, 14], [0, 11]]
  shape.patch(tint, compact ? 16 : 96, profile.length - 1, (u, v) => {
    const i = Math.round(v * (profile.length - 1)), [r, y] = profile[i]
    return [r * Math.cos(tau * u), y, -r * Math.sin(tau * u), i > 7 ? 0.7 : 0.75 + 0.25 * y / 42]
  })
}
/** A linen napkin folded in four, a wine stripe along its edge: the leaves lie a little open. */
function napkin(shape, accent, simple) {
  for (let leaf = 0; leaf < 3; leaf++) {
    const from = shape.count, skew = 0.03 * (leaf - 1)
    const sheet = (u, v) => {
      const s = 2 * u - 1, t = 2 * v - 1
      const x = 61 * s, z = 61 * t
      // Loose at the open corner, pressed along the folds, its rim down on the leaf under it.
      const loose = Math.max(0, s + t) ** 2 * (0.6 + 0.9 * leaf), rim = Math.max(Math.abs(s), Math.abs(t)) === 1
      return [x * Math.cos(skew) - z * Math.sin(skew), rim ? 2.1 * leaf + loose * 0.6 : 2.1 * leaf + 2.2 + loose, x * Math.sin(skew) + z * Math.cos(skew), 0.84 + 0.06 * leaf]
    }
    shape.patch(accent, simple ? 8 : 14, simple ? 4 : 8, sheet)
    if (!simple) for (let side = 0; side < 4; side++) {
      shape.patch(accent, 36, 4, (u, v) => {
        const [x, y, z] = side < 2 ? sheet(u, side) : sheet(side - 2, u)
        const roll = 1 - .006 * Math.sin(Math.PI * v)
        return [x * roll, y + v * 1.25, z * roll, .54 + .23 * v]
      })
    }
    const stripe = new Color(WINE)
    shape.tone(from, (x, _y, _z, colour) => { if (x > 38 && x < 49) colour.lerp(stripe, 0.8) })
  }
}
function umbrellaShape(outfit, simple) {
  const { length, crook, end, furled, shaft, neck } = UMBRELLA
  const shape = new Pattern(), looks = []
  const cloth = new Color(outfit.accent)
  const folds = 6, rows = simple ? 7 : 12, top = -88, low = 46 - length
  shape.patch(cloth, simple ? 18 : 36, rows, (u, v) => {
    // Rolled round the shaft: widest near the ribs' tips, its folds wound a little round, a strap drawn in.
    const swell = Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * v) ** 0.62) ** 0.7
    const strap = 1 - 0.2 * Math.exp(-(((v - 0.3) / 0.05) ** 2))
    const r = (shaft + 1 + (furled - shaft - 1) * swell) * strap * (1 + 0.13 * Math.cos(tau * (folds * u) + 2.2 * v))
    const a = tau * u + 1.1 * v
    return [r * Math.cos(a), top + (low - top) * v, r * Math.sin(a), 0.72 + 0.28 * Math.cos(tau * folds * u + 2.2 * v)]
  })
  lookOf(looks, shape.count, 'satin')
  shape.stroke(0x8f9298, [[0, top + 4, 0], [0, (top + low) / 2, 0], [0, low, 0]], shaft * 0.7, 0, 1, 6)
  shape.stroke(0x9a9da3, [[0, low + 4, 0], [0, 8 - length, 0], [0, -length, 0]], 4, 0, 2, 6)
  if (!simple) {
    shape.patch(shade(outfit.accent, 1.9), 40, 4, (u, v) => {
      const r = 24.7 + .7 * Math.sin(Math.PI * v)
      return [r * Math.cos(tau * u), top + .3 * (low - top) + 18 * (v - .5), r * Math.sin(tau * u)]
    })
    lookOf(looks, shape.count, 'satin')
    shape.patch(0x82858a, 20, 3, (u, v) => {
      const r = [4, 6, 6, 4][Math.round(3 * v)]
      return [r * Math.cos(tau * u), -length + v * 15, r * Math.sin(tau * u)]
    })
    lookOf(looks, shape.count, 'alloy')
  }
  const wood = 0x5a3218
  const bow = Array.from({ length: 7 }, (_, i) => {
    const a = Math.PI * (1 - i / 6)
    return [crook * (1 + Math.cos(a)), neck + crook * Math.sin(a), 0]
  })
  shape.stroke(wood, [[0, top - 4, 0], [0, -20, 0], [0, 10, 0], ...bow, [2 * crook, neck - end, 0]], 8.5, 0, simple ? 2 : 3, simple ? 6 : 10)
  lookOf(looks, shape.count, 'leather')
  return { shape, looks }
}
function roundRect(w, h, r) {
  const s = new Shape(), x = w / 2 - r, y = h / 2 - r;
  s.moveTo(-x, -h / 2); s.lineTo(x, -h / 2); s.absarc(x, -y, r, -Math.PI / 2, 0, false);
  s.lineTo(w / 2, y); s.absarc(x, y, r, 0, Math.PI / 2, false);
  s.lineTo(-x, h / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w / 2, -y); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// Lunden's bezel and rounded screen in the bar's face-down phone frame.
// Portrait up is +X towards the camera island.
function display(simple, screen) {
  const w = .067, h = .145
  const g = new ShapeGeometry(roundRect(w, h, .009), simple ? 2 : 4)
  const { position, uv } = g.attributes
  for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 + position.getX(i) / w, .5 + position.getY(i) / h)
  g.rotateZ(-Math.PI / 2).rotateX(Math.PI / 2).translate(0, -.0002, 0)
  const Panel = simple ? MeshStandardMaterial : MeshPhysicalMaterial
  const face = new Mesh(g, new Panel({
    ...!simple && { clearcoat: 1, clearcoatRoughness: .035 },
    color: 0x040507, roughness: .12, emissive: screen ? 0xffffff : 0, emissiveMap: screen
  }))
  face.name = 'Screen'
  return face
}

const palette = { wine: WINE, navy: 0x1e2c44, linen: 0xf4f1e8, sky: 0x7fb3d5, ochre: 0xf7dc6f }
const original = { umbrella: 0x15171c, handbag: 0x783c28, scarf: WINE, coat: 0x2c3e50,
  phone: 0x2b2e33, menu: 0x5a3520, bowl: 0x2f4a4c, napkin: CREAM }

function pattern(item, accent, simple, lenses) {
  const outfit = { accent, shirt: CREAM, trim: 0x281e19 }
  if (item === 'umbrella') return umbrellaShape(outfit, simple)
  if (item === 'handbag') return handbag(outfit, simple)
  if (item === 'scarf') return scarf(outfit, simple)
  if (item === 'coat') return coat(outfit, simple)
  if (item === 'phone') return phone(outfit, lenses, simple)
  const shape = new Pattern(), looks = []
  if (item === 'bowl') bowl(shape, accent, simple)
  if (item === 'menu') menu(shape, accent, simple, looks)
  if (item === 'napkin') napkin(shape, accent, simple)
  lookOf(looks, shape.count, { bowl: 'stoneware', napkin: simple ? 'linen' : 'weave', menu: 'walnut' }[item])
  return { shape, looks }
}

function finish({ shape, looks }, material) {
  const geometry = shape.geometry()
  const names = [...new Set(looks)]
  const detail = { hide: hideDetail, grain: lacquerDetail, weave: linenDetail }
  if (names.some(name => detail[name])) {
    const uv = []
    for (let i = 0; i < shape.count; i++) {
      const [x, y, z] = shape.position.slice(i * 3, i * 3 + 3)
      if (looks[i] === 'grain') uv.push((x + z) / .12, (y + z) / .04)
      else uv.push((x + z * .4) / .032, (y + z) / .032)
    }
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  }
  const materials = names.map(name => {
    const roughness = { hide: .46, weave: .84, grain: .4, brass: .23, lens: .06, alloy: .24, leather: .46, wool: .91, satin: .31, stoneware: .25, linen: .84, walnut: .6 }[name]
    const maps = detail[name]?.(128)
    const relief = material === 'natural' ? maps?.roughnessMap : null
    return new MeshStandardMaterial({ name, vertexColors: true, side: DoubleSide,
      metalness: name === 'brass' || name === 'alloy' ? .9 : 0,
      roughness: material === 'matte' ? .95 : material === 'polished' ? .18 : detail[name] ? 1 : roughness,
      map: maps?.map ?? null, roughnessMap: relief ?? null, metalnessMap: relief ?? null })
  })
  // Each patch has a single finish. Split at the original cloth changes.
  for (let start = 0, end; start < shape.index.length; start = end) {
    const name = looks[shape.index[start]]
    end = start + 3
    while (end < shape.index.length && looks[shape.index[end]] === name) end += 3
    geometry.addGroup(start, end - start, names.indexOf(name))
  }
  return new Mesh(geometry, materials.length === 1 ? materials[0] : materials)
}

export function belongings({
  item = 'handbag', colour = 'original', material = 'natural', size = 1, detail = 'high',
  hanging = 'yes', face = 'down', lenses = 2
} = {}, { screen = null } = {}) {
  if (!Object.hasOwn(original, item) || !(colour === 'original' || Object.hasOwn(palette, colour)) ||
      !['natural','matte','polished'].includes(material) || !['high','low'].includes(detail) ||
      !['yes','no'].includes(hanging) || !['up','down'].includes(face) || ![2,3].includes(lenses) ||
      !Number.isFinite(size) || size < .65 || size > 1.35 || screen && !screen.isTexture) throw RangeError('Check belongings options')
  const simple = detail === 'low'
  const mesh = finish(pattern(item, palette[colour] ?? original[item], simple, lenses), material)
  mesh.name = item
  const root = new Group(), pivot = new Group()
  root.name = 'Belongings'
  pivot.name = 'Grip'
  root.add(pivot)
  pivot.add(mesh)
  pivot.scale.setScalar(size)
  if (item === 'phone') {
    mesh.add(display(simple, screen))
    if (face === 'up') {
      pivot.rotation.x = Math.PI
      pivot.rotation.z = -Math.atan2(.0024, .137)
    }
  }
  if (item === 'umbrella') {
    mesh.position.set(-.027, -.0525, 0)
    if (hanging === 'no') pivot.rotation.x = Math.PI / 2
  }
  if (item === 'handbag') mesh.position.y = -.244
  if (item === 'coat' || item === 'scarf') {
    mesh.position.y = -THINGS[item].grip / 1000
    if (hanging === 'yes') pivot.rotation.z = -Math.PI / 2
  }
  const box = new Box3().setFromObject(root, true)
  box.getCenter(pivot.position).negate()
  pivot.position.y = -box.min.y
  root.updateMatrixWorld(true)
  return { root, pivot }
}
