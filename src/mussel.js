// River and blue mussels, grown ring by ring from the beak. See PROVENANCE.md.
import * as THREE from 'three'

// Shapes are in shell lengths: x runs from the front (-0.5) to the back (0.5), z up towards the hinge, y through both valves.
const C = {
  length: 0.075,
  gape: { ajar: 0.38, open: 0.85 },
  // Rings out from the beak, and points round each ring.
  grid: { full: { around: 28, inside: 7, meat: 8 }, light: { around: 12, inside: 3, meat: 4 } },
  // The painter's mussel: long and oval with almost parallel edges, and its beak on the upper edge near the front.
  river: {
    outline: [[-0.5, 0], [-0.475, 0.1], [-0.39, 0.175], [-0.24, 0.215], [-0.05, 0.222], [0.14, 0.212], [0.3, 0.165], [0.43, 0.075], [0.5, -0.03], [0.465, -0.105], [0.33, -0.165], [0.12, -0.2], [-0.12, -0.205], [-0.32, -0.175], [-0.45, -0.1]],
    beak: [-0.235, 0.188], worn: 0.13, thick: 0.32, crest: 0.36, ridge: 0.6, ends: [0.52, 0.72], hinge: [[-0.2, 0.2], [0.2, 0.2]],
    // A dark line for each winter, closer together as the animal ages, with paler shell after it.
    dark: [0.5, 0.8, 0.6, 0.9, 0.7], rings: [0.16, 0.34, 0.37, 0.51, 0.54, 0.65, 0.68, 0.77, 0.8, 0.87, 0.9, 0.95, 0.985], lines: [2, 4, 6, 8, 10],
    shell: 0x5a5228, band: 0x1d1a10, old: 0x3d331b, beakColor: 0x8f8062, hingeColor: 0x1a140d,
    inside: 0xc9d2da, border: 0x8f8a72, scar: 0xaeb9c4, width: 0.05, meat: 0xd9b88a, mantle: 0xc2ab84, frill: 0x6a5537, foot: 0xc8925a,
  },
  // The blue mussel: a pointed beak at the front end, a flat lower edge and a broad back.
  blue: {
    outline: [[-0.5, -0.06], [-0.47, -0.002], [-0.34, 0.1], [-0.17, 0.215], [0, 0.283], [0.16, 0.285], [0.32, 0.235], [0.44, 0.135], [0.5, 0], [0.465, -0.115], [0.36, -0.18], [0.18, -0.205], [-0.05, -0.195], [-0.28, -0.165], [-0.44, -0.125]],
    beak: [-0.462, -0.062], worn: 0.3, thick: 0.326, crest: 0.38, ridge: 0.42, ends: [0.66, 0.8], hinge: [[-0.4, 0.05], [-0.1, 0.25]],
    dark: [0.3, 0.14, 0.36, 0.18, 0.3], rings: [0.16, 0.28, 0.38, 0.47, 0.55, 0.62, 0.69, 0.75, 0.81, 0.86, 0.905, 0.945, 0.985], lines: [2, 4, 6, 8, 10],
    shell: 0x0f1220, band: 0x29355c, old: 0x1a1f33, beakColor: 0x868ca6, hingeColor: 0x120e0c,
    inside: 0xd9dfe6, border: 0x1f2747, scar: 0xb9c3d6, width: 0.24, meat: 0xf0b878, mantle: 0xf0d3a2, frill: 0x5d4630, foot: 0x7a4a2a,
  },
  light: { river: [0.34, 0.62, 0.88], blue: [0.34, 0.66, 0.9] },
}
const clamp = (t) => Math.max(0, Math.min(1, t))
const smooth = (t) => (t = clamp(t), t * t * (3 - 2 * t))
const color = (hex) => new THREE.Color(hex)

/** What both detail levels share for one species: its edge as a fine curve, how high each place is, and the line it opens about. */
function formOf(species) {
  const S = C[species]
  const curve = new THREE.CatmullRomCurve3(S.outline.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal')
  const fine = curve.getSpacedPoints(480).slice(0, -1)
  const min = Math.min(...fine.map((p) => p.x)), max = Math.max(...fine.map((p) => p.x))
  const fit = (x) => (x - min) / (max - min) - 0.5
  for (const p of fine) p.x = fit(p.x)
  // The lower and the upper edge for every x.
  const steps = 200, low = new Float64Array(steps + 1).fill(Infinity), high = new Float64Array(steps + 1).fill(-Infinity)
  for (let i = 0; i < fine.length; i++) {
    const a = fine[i], b = fine[(i + 1) % fine.length]
    for (let k = Math.ceil((Math.min(a.x, b.x) + 0.5) * steps - 1e-9); k <= (Math.max(a.x, b.x) + 0.5) * steps + 1e-9; k++) {
      if (k < 0 || k > steps) continue
      const t = b.x === a.x ? 0 : clamp((k / steps - 0.5 - a.x) / (b.x - a.x)), z = a.z + (b.z - a.z) * t
      low[k] = Math.min(low[k], z); high[k] = Math.max(high[k], z)
    }
  }
  const at = (list, x) => { const k = clamp(x + 0.5) * steps, i = Math.min(steps - 1, Math.floor(k)); return list[i] + (list[i + 1] - list[i]) * (k - i) }
  const swell = (x) => {
    const u = clamp(x + 0.5), [a, b] = S.ends
    return u < S.crest ? (1 - (1 - u / S.crest) ** 2) ** a : (1 - ((u - S.crest) / (1 - S.crest)) ** 2) ** b
  }
  /** Half the thickness of the shut shell at a place, highest along a ridge nearer one edge. */
  const height = (x, z) => {
    const a = at(low, x), b = at(high, x), mid = a + (b - a) * S.ridge
    const v = z < mid ? (mid - z) / (mid - a || 1) : (z - mid) / (b - mid || 1)
    return (S.thick / 2) * swell(x) * (1 - clamp(v) ** 2.1) ** 0.62
  }
  // The valves turn about the ligament: a line along the upper edge that touches the shell from outside.
  const [a, b] = S.hinge, along = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]).normalize(), out = new THREE.Vector3(-along.z, 0, along.x)
  const reach = Math.max(...fine.map((p) => p.dot(out)))
  // Points round the edge stand closer where it bends.
  const sums = [0]
  for (let i = 0; i < fine.length; i++) {
    const p = fine.at(i - 3), q = fine[i], n = fine[(i + 3) % fine.length]
    sums.push(sums[i] + 0.006 + 0.25 * Math.abs(Math.atan2((q.x - p.x) * (n.z - q.z) - (q.z - p.z) * (n.x - q.x), (q.x - p.x) * (n.x - q.x) + (q.z - p.z) * (n.z - q.z))) / 6)
  }
  const edge = (around) => Array.from({ length: around }, (_, i) => fine[sums.findIndex((v) => v > ((i + 0.5) / around) * sums.at(-1)) - 1].clone())
  const ends = (points) => { // the corners of a coarse edge still reach the full length
    const x = points.map((p) => p.x), front = points[x.indexOf(Math.min(...x))], back = points[x.indexOf(Math.max(...x))]
    front.x = -0.5; back.x = 0.5
    return points
  }
  return { S, height, along, out, reach, edge: (around) => ends(edge(around)) }
}
const forms = {}

/** A part under construction: points with colours, and triangles between them. */
const part = () => ({ position: [], color: [], index: [] })
function add(to, x, y, z, c) {
  to.position.push(x, y, z)
  to.color.push(c.r, c.g, c.b)
  return to.position.length / 3 - 1
}
/** Triangles for rings of `around` points that start at one centre point. `flip` turns the surface over. */
function weave(to, centre, first, rings, around, flip) {
  const face = (a, b, c) => to.index.push(a, flip ? b : c, flip ? c : b)
  for (let i = 0; i < around; i++) {
    const j = (i + 1) % around
    face(centre, first + j, first + i)
    for (let r = 1; r < rings; r++) {
      const a = first + (r - 1) * around, b = first + r * around
      face(a + i, a + j, b + i)
      face(a + j, b + j, b + i)
    }
  }
}
/** Smooth normals within the part, so that valves and meat keep their own edges. */
function finish(to) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(to.position, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(to.color, 3))
  g.setIndex(to.index)
  g.computeVertexNormals()
  return g
}

/** The outside of one valve. `side` is 1 for the upper valve and -1 for the lower one. */
function outside(form, detail, side) {
  const { S, height, out, reach } = form, light = detail === 'light', { around } = C.grid[detail], to = part(), edge = form.edge(around)
  const rings = light ? C.light[S === C.river ? 'river' : 'blue'] : S.rings, [bx, bz] = S.beak
  const shell = color(S.shell), band = color(S.band), old = color(S.old), beak = color(S.beakColor), hinge = color(S.hingeColor), c = new THREE.Color()
  const paint = (r, i, line) => {
    const ray = Math.sin(i * 2.4) * Math.sin(i * 5.1 + 1) // broad rays from the beak, a little uneven
    c.copy(shell).lerp(old, 0.55 * smooth(1 - r * 1.5)).lerp(band, line)
    c.multiplyScalar(1 + 0.14 * ray * smooth(r * 2))
    c.lerp(beak, 0.75 * smooth(1 - Math.hypot((edge[i].x - bx) * r, (edge[i].z - bz) * r) / S.worn))
    const p = edge[i], rise = reach - ((bx + (p.x - bx) * r) * out.x + (bz + (p.z - bz) * r) * out.z)
    return c.lerp(hinge, 0.8 * smooth(1 - rise / 0.03) * smooth(r * 4))
  }
  const top = add(to, bx, side * height(bx, bz), bz, beak)
  ;[...rings, 1].forEach((r, k, all) => {
    for (let i = 0; i < around; i++) {
      const p = edge[i], x = bx + (p.x - bx) * r, z = bz + (p.z - bz) * r, line = !light && S.lines.includes(k)
      // Each line is a small step in the shell, darkest at the step.
      const step = light || r === 1 ? 0 : line ? -0.012 : 0.006
      const dark = r === 1 ? 0.55 : light ? 0.25 : line ? S.dark[S.lines.indexOf(k)] : 0.05
      add(to, x, r === 1 ? 0 : side * height(x, z) * (1 + step), z, paint(r, i, dark))
    }
  })
  weave(to, top, top + 1, rings.length + 1, around, side < 0)
  return finish(to)
}

/** The inside of one valve: pearl, a border along the edge that is widest at the back, and the mark of the closing muscle. */
function inside(form, detail, side) {
  const { S, height } = form, { around, inside: rings } = C.grid[detail], to = part(), edge = form.edge(around), [bx, bz] = S.beak
  const pearl = color(S.inside), border = color(S.border), scar = color(S.scar), c = new THREE.Color()
  const depth = (x, z) => side * height(x, z) * 0.9
  const cx = bx * 0.5, cz = bz * 0.5
  const centre = add(to, cx, depth(cx, cz), cz, pearl)
  for (let k = 1; k <= rings; k++) {
    const r = k === rings ? 1 : 1 - (1 - k / rings) ** 1.5
    for (let i = 0; i < around; i++) {
      const p = edge[i], x = cx + (p.x - cx) * r, z = cz + (p.z - cz) * r, wide = S.width * (0.35 + 0.65 * smooth(p.x + 0.5))
      c.copy(pearl).lerp(scar, smooth(1 - Math.hypot(x - 0.25, (z - 0.06) * 1.3) / 0.13))
      c.lerp(border, smooth((r - 1 + wide) / (wide * 0.7)))
      add(to, x, r === 1 ? 0 : depth(x, z), z, c)
    }
  }
  weave(to, centre, centre + 1, rings, around, side > 0)
  return finish(to)
}

/** The animal in the lower valve: a mantle against the shell with a dark frill, a plump body, a foot and the closing muscle. */
function animal(form, detail) {
  const { S, height } = form, light = detail === 'light', { around, meat: rings } = C.grid[detail], to = part(), edge = form.edge(around)
  const body = color(S.meat), mantle = color(S.mantle), frill = color(S.frill), foot = color(S.foot), scar = color(S.inside).lerp(mantle, 0.5), c = new THREE.Color()
  const cx = 0.06, cz = 0.02
  /** Height over the seam: a low mantle that swells into two lobes with a fold between them. */
  const surface = (x, z, r, i) => {
    const floor = -height(x, z) * 0.9, lobes = smooth((0.78 - r) / 0.5), fold = Math.exp(-(((z - cz - 0.03 * Math.sin(x * 9)) / 0.03) ** 2)) * smooth((0.34 - Math.abs(x - 0.02)) / 0.2)
    const ruffle = light ? 0 : (i % 2 ? 0.008 : -0.004) * smooth((r - 0.7) / 0.3)
    return floor + 0.016 + (0.03 - floor) * (0.16 + 0.84 * lobes) * (1 - 0.3 * fold) + ruffle
  }
  const centre = add(to, cx, surface(cx, cz, 0, 0), cz, body)
  for (let k = 1; k <= rings; k++) {
    const r = k / rings
    for (let i = 0; i < around; i++) {
      const p = edge[i], s = r * (0.9 - 0.06 * smooth(p.x + 0.3)), x = cx + (p.x - cx) * s, z = cz + (p.z - cz) * s
      c.copy(body).lerp(mantle, smooth((r - 0.45) / 0.25)).lerp(frill, 0.95 * smooth((r - 0.74) / 0.2))
      c.multiplyScalar(1 - 0.16 * Math.exp(-(((z - cz - 0.03 * Math.sin(x * 9)) / 0.03) ** 2)) * smooth((0.6 - r) / 0.3))
      add(to, x, surface(x, z, r, i), z, c)
    }
  }
  weave(to, centre, centre + 1, rings, around, false)
  const parts = [finish(to)]
  if (light) return parts
  const lump = (x, y, z, size, turn, tint, tip) => {
    const g = new THREE.SphereGeometry(1, 10, 6), p = g.attributes.position, col = []
    const one = color(tint), two = color(tip)
    for (let i = 0; i < p.count; i++) { c.copy(one).lerp(two, smooth(p.getX(i) * 0.9)); col.push(c.r, c.g, c.b) }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)).deleteAttribute('uv')
    g.scale(...size).rotateY(turn).translate(x, y, z)
    return g
  }
  // The foot lies forward from the middle of the body, and the muscle stands cut off where it held the shell.
  parts.push(lump(-0.16, 0.018, -0.015, [0.1, 0.022, 0.03], 2.9, body, foot), lump(0.27, -0.045, 0.07, [0.055, 0.035, 0.045], 0, scar, mantle))
  return parts
}

function join(parts) {
  const total = (name) => parts.reduce((n, g) => n + g.attributes[name].array.length, 0), out = new THREE.BufferGeometry()
  for (const name of ['position', 'normal', 'color']) {
    const all = new Float32Array(total(name))
    let at = 0
    for (const g of parts) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length }
    out.setAttribute(name, new THREE.BufferAttribute(all, 3))
  }
  const index = []
  let base = 0
  for (const g of parts) { for (const i of g.index.array) index.push(i + base); base += g.attributes.position.count; g.dispose() }
  return out.setIndex(index)
}

// Both valves and the animal share one draw, including in an instanced bed.
export function mussel({ species = 'river', pose = 'shut', detail = 'full' } = {}) {
  if (!['river', 'blue'].includes(species) || !['shut', 'ajar', 'open'].includes(pose) || !['full', 'light'].includes(detail))
    throw RangeError('Unknown mussel option')
  const form = forms[species] ??= formOf(species)
  const upper = [outside(form, detail, 1)], lower = [outside(form, detail, -1)]
  if (pose !== 'shut') {
    upper.push(inside(form, detail, 1))
    lower.push(inside(form, detail, -1), ...animal(form, detail))
    const { out, reach, along } = form, turn = new THREE.Matrix4().makeRotationAxis(along, C.gape[pose])
    for (const g of upper) g.translate(-out.x * reach, 0, -out.z * reach).applyMatrix4(turn).translate(out.x * reach, 0, out.z * reach)
  }
  const g = join([...upper, ...lower])
  // It lies with the hinge towards -z.
  g.scale(C.length, C.length, -C.length)
  g.index.array.reverse()
  g.computeBoundingBox()
  g.translate(0, -g.boundingBox.min.y, 0)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: 0.32, vertexColors: true }))
  mesh.name = 'Valves'
  const root = new THREE.Group()
  root.add(mesh)
  return { root, mesh }
}
