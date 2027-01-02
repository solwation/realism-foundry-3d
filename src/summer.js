import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { dillCrown as crown } from './dill.js'
import { DecorBatch, leafMaterial, leafSkin, surface, supportsFor } from './decor.js'
import { lattice, noise } from './finishes.ts'

// The bar's spring and summer ornaments, batched by finish within each pivot.
class SummerDecor extends DecorBatch {
  foliage = surface('Leaves and paper', .78, 0, { side: THREE.DoubleSide })
  brass = surface('Brass', .28, .93)
  ceramic = surface('Porcelain', .35)
  satin = surface('Satin', .42, .35)
  glow = surface('Lit paper', .85, 0, { side: THREE.DoubleSide })
  ink = surface('Printed face', .86, 0, { side: THREE.DoubleSide })
  flags = 0

  constructor(seed, compact, kind, texture) {
    super(seed, compact)
    this.kind = kind
    this.colours = kind ? [EGGS[kind], BANDS[kind]] : null
    this.flag = surface('Flag cloth', .78, 0, { map: texture, vertexColors: !texture, side: THREE.DoubleSide })
    const cloth = (name, roughness, sheenColor, sheen, sheenRoughness) => {
      const options = { name, roughness, vertexColors: true, side: THREE.DoubleSide }
      return compact ? new THREE.MeshStandardMaterial(options) : new THREE.MeshPhysicalMaterial({
        ...options, sheen, sheenColor, sheenRoughness,
      })
    }
    this.cloth = cloth('Petals and fabric', .78, 0xe9e4da, .8, .6)
    this.velvet = cloth('Trumpets', .62, 0xff7a86, 1, .45)
    this.grain = lattice(16, noise(seed))
  }

  // Subtle 50 mm patches on the painted surfaces, continuous over shared edges.
  batch(g, mat) {
    const { position: p, color } = g.attributes
    if (mat !== this.glow) {
      const amount = mat === this.ceramic ? .05 : .08
      for (let i = 0; i < p.count; i++) {
        const sample = this.grain((p.getX(i) + .4 * p.getZ(i)) / .8, (p.getY(i) - .8 * p.getZ(i)) / .8)
        // Preserve hue where a highlight would exceed glTF's unit colour range.
        const k = Math.min(1 + amount * (2 * sample - 1), 1 / Math.max(color.getX(i), color.getY(i), color.getZ(i)))
        color.setXYZ(i, k * color.getX(i), k * color.getY(i), k * color.getZ(i))
      }
    }
    super.batch(g, mat)
    if (mat.map && g.userData.blade) g.setAttribute(mat.map.channel === 1 ? 'uv1' : 'uv', g.userData.blade)
    else if (mat.map?.channel === 1) g.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2))
  }

  lightPaper(skin, light) {
    this.glow.emissive.set(skin).lerp(new THREE.Color(light), .28).multiplyScalar(1.05)
  }

  flush(parent, at) {
    for (const [material, parts] of this.parts) {
      const geometry = mergeGeometries(parts).translate(-at.x, -at.y, -at.z)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = material.name
      parent.add(mesh)
    }
    this.parts.clear()
  }

  suspend(name, at, build) {
    const rest = this.parts
    this.parts = new Map()
    const joint = new THREE.Group()
    joint.name = name
    joint.position.copy(at)
    build()
    this.flush(joint, at)
    this.parts = rest
    this.root.add(joint)
  }

  stem(points, radius, color) {
    const curve = new THREE.CatmullRomCurve3(points)
    this.place(new THREE.TubeGeometry(curve, (this.compact ? 4 : 6) * (points.length - 1), radius, 4), this.foliage, color)
  }
}

// The same blade coordinates run across the ribs and from stem to tip.
// Leave a white margin for the opaque surfaces sharing the leaf batch.
function bladeMap(kind) {
  const feather = kind === 'feather', size = 128, height = feather ? 256 : size
  const pixels = new Uint8Array(size * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) {
    const s = 2 * (x + .5) / size - 1, r = Math.abs(s), t = (y + .5) / height
    const spine = Math.exp(-1800 * r * r)
    let value = 1, alpha = 1
    if (feather) {
      // Fine barbs sweep up from the quill. The vane splits here and there from its edge, and the foot is loose down.
      const barb = t - .2 * r - .05 * r * r, side = s < 0 ? 5 : 0
      const split = Math.sin(barb * 31 + side) + .8 * Math.sin(barb * 53 + 2.6 * side)
      const cleft = Math.max(0, split - .75) * Math.max(0, r - .2) * 2
      const down = 1 - THREE.MathUtils.smoothstep(t, .08, .34), wisp = Math.sin(t * 190 - 46 * r + side) * Math.sin(t * 61 - 9 * r)
      const end = .93 - .05 * Math.sin(9 * s + 1) - .05 * Math.abs(Math.sin(23 * s)) - .16 * r ** 3
      const line = Math.sin(barb * 165 + 1.5 * Math.sin(barb * 19 + side)), fringe = Math.max(0, r - .42 - .1 * Math.sin(barb * 23 + side)) * (1.1 - 1.3 * line)
      value = .955 + .045 * line * (1 - down) + .05 * wisp * down + .07 * spine
      alpha = 1 - cleft - fringe * (1 - down) - down * r * (1.15 - .9 * wisp) - 14 * Math.max(0, t - end) + spine
    } else if (t > .04) {
      const phase = kind === 'strap' ? 3 * s : 6 * t - r * (1.05 - .45 * t) + .09 * s
      const vein = Math.exp(-65 * (phase - Math.round(phase)) ** 2)
      value = .78 + .09 * t + .18 * spine + (.18 * vein - .045 * Math.cos(18 * phase)) * (1 - .45 * r)
    }
    const tone = Math.min(255, Math.round(255 * value))
    pixels.set([tone, tone, tone, Math.round(255 * THREE.MathUtils.clamp(alpha, 0, 1))], 4 * (y * size + x))
  }
  const texture = new THREE.DataTexture(pixels, size, height)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.channel = feather ? 0 : 1
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

// Sweep a pointed blade around an arched, slightly twisted centre line.
// Shared vertices give the two halves a continuous normal at the midrib.
function blade(compact, kind, length, width, cup, along, phase = 0) {
  const strap = kind === 'strap', leaf = kind === 'leaf' || strap
  const columns = compact ? [-1, 0, 1] : [-1, -.42, 0, .42, 1]
  const rows = compact ? along : along === 3 ? 4 : along + 2
  const positions = [], tones = [], index = [], uv = []
  let previous
  for (let i = 0; i <= rows; i++) {
    const t = !compact && kind === 'petal' && i === rows - 1 ? .96 : i / rows
    const arch = Math.sin(Math.PI * t), pole = !i || i === rows
    const radius = width * .5 * Math.sin(Math.PI * t ** (leaf ? .78 : 1.15)) ** (compact || leaf ? .86 : .48)
    const row = []
    for (const s of pole ? [0] : columns) {
      const tooth = leaf && !strap && Math.abs(s) === 1 && i % 2 ? .11 : 0
      const x = s * radius * (compact ? 1 : 1 - tooth)
      const y = length * t
      const z = width * (cup * .46 * s * s * arch + .09 * s * arch * (2 * t - 1) + .17 * arch - .13 * t * t)
      row.push(tones.length)
      const wave = compact ? 0 : width * (.09 * s * arch * Math.sin(phase + 4 * t) +
        .055 * s * s * Math.sin(phase + 9 * t) * arch + .13 * t * t * Math.sin(phase))
      positions.push(x + width * .065 * arch, y, z + wave)
      if (!compact) uv.push((s + 1) / 2, t)
      const pigment = leaf ? .72 + .35 * t : .52 + .65 * t
      tones.push(pigment * (s === 0 && kind !== 'petal' ? compact ? 1.52 : 1.19 : 1))
    }
    if (previous) for (let j = 1; j < columns.length; j++) {
      const a = previous[j - 1] ?? previous[0], b = previous[j] ?? previous[0]
      const c = row[j - 1] ?? row[0], d = row[j] ?? row[0]
      if (a !== b) index.push(a, b, d)
      if (c !== d) index.push(a, d, c)
    }
    previous = row
  }
  const g = new THREE.BufferGeometry().setIndex(index)
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.computeVertexNormals()
  if (!compact && leaf) g.userData.blade = new THREE.Float32BufferAttribute([...uv, ...uv], 2)
  return leafSkin(g, tones, compact ? 0 : leaf ? .00012 : .00007)
}

/** One small dyed feather along +Y from its quill: half as wide as long, with a blunt, split end, rolled over by `curl` radians toward +Z. */
function plume(compact, length, width, curl, phase) {
  const columns = [-1, -.5, 0, .5, 1], positions = [], tones = [], uv = [], index = []
  // A place on the vane: `s` across it and `t` along it.
  const add = (s, t) => {
    const vane = .5 * width * (1 - (1 - Math.min(1, t)) ** 2.4) ** .8 * (1 - .22 * t ** 4)
    const along = t + .17 * Math.abs(s) * t * (1 - t), bend = curl * along
    const lift = width * (.2 * s * s * t + .1 * s * Math.sin(phase + 5 * t) + .07 * Math.abs(s) * Math.sin(2 * phase + 9 * t + 2 * s))
    positions.push(s * vane + .12 * width * Math.sin(phase) * t * t, length * Math.sin(bend) / curl - lift * Math.sin(bend),
      length * (1 - Math.cos(bend)) / curl + lift * Math.cos(bend))
    uv.push((s + 1) / 2, t)
    tones.push(.62 + .55 * t ** .8 + .06 * Math.abs(s))
  }
  add(0, 0)
  if (compact) {
    // Without a map the vane itself frays into four wisps.
    for (const s of [-1, 0, 1]) add(s, .4)
    for (const s of columns) add(s * (.94 + .06 * Math.sin(phase + 4 * s)), .8 - .06 * s * s + .05 * Math.sin(2 * phase + 7 * s))
    for (const s of [-1.12, -.42, .36, 1.08]) add(s, 1 - .1 * s * s + .05 * Math.sin(phase * 3 + 5 * s))
    index.push(0, 2, 1, 0, 3, 2, 1, 5, 4, 1, 2, 5, 2, 6, 5, 2, 7, 6, 2, 3, 7, 3, 8, 7, 4, 5, 9, 5, 6, 10, 6, 7, 11, 7, 8, 12)
  } else {
    for (let i = 1; i <= 6; i++) {
      const at = positions.length / 3, n = columns.length
      // The end splits between the middle and the sides, which then lie at their own angles.
      for (const [j, s] of columns.entries()) add(s, i / 6 - (i === 6 ? (Math.abs(s) === .5 ? .13 : .07 * Math.abs(s)) + .05 * Math.sin(phase * 3 + 5 * j) : 0))
      for (let j = 1; j < n; j++) {
        if (i === 1) index.push(0, at + j, at + j - 1)
        else index.push(at - n + j - 1, at - n + j, at + j, at - n + j - 1, at + j, at + j - 1)
      }
    }
  }
  const g = new THREE.BufferGeometry().setIndex(index)
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.computeVertexNormals()
  if (!compact) g.userData.blade = new THREE.Float32BufferAttribute(uv, 2)
  return leafSkin(g, tones, 0)
}

/** A twig through `points`, tapering from `foot` to `tip` metres thick, as a radius. */
function twig(decor, points, foot, tip, color, sides = decor.compact ? 3 : 5) {
  const curve = new THREE.CatmullRomCurve3(points), steps = (decor.compact ? 2 : sides) * (points.length - 1)
  const g = new THREE.TubeGeometry(curve, steps, 1, sides), { position } = g.attributes, p = new THREE.Vector3(), q = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, q)
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j
      p.fromBufferAttribute(position, k).sub(q).multiplyScalar(foot + (tip - foot) * i / steps).add(q)
      position.setXYZ(k, p.x, p.y, p.z)
    }
  }
  decor.place(g, decor.foliage, color)
  return curve
}

function vase(decor, foot, color, size = 1) {
  const path = [
    [0, 0], [.03, 0], [.046, .02], [.05, .055], [.04, .1], [.026, .122], [.03, .13], [.028, .132],
  ]
  if (!decor.compact) {
    // Roll the lip back inside the neck. The opening still clears the stems.
    path.splice(2, 0, [.033, .002])
    path.splice(6, 0, [.03, .115])
    path.push([.026, .13], [.024, .122], [.037, .099], [.046, .055], [.042, .022], [0, .008])
  }
  const profile = path.map(([r, h]) => new THREE.Vector2(size * r, size * h))
  const curve = decor.compact ? profile : new THREE.SplineCurve(profile).getPoints(60)
  for (const p of curve) p.y = THREE.MathUtils.clamp(p.y, 0, .132 * size)
  decor.place(new THREE.LatheGeometry(curve, decor.compact ? 24 : 48).translate(foot.x, foot.y, foot.z), decor.ceramic, color)
  return foot.clone().add(v(0, .125 * size, 0))
}

const EGGS = [0xf08fb4, 0xf6d24e, 0x8fcf84, 0x7fb8ea, 0xf5a35a, 0xc49ae4]
/** A painted egg's band, by the egg's colour: white on the deep tones, a deep tone on the pale. */
const BANDS = [0xfff4f8, 0xd4578a, 0xfdf7d8, 0xfaf6ee, 0xfff3df, 0xf7e36b]
const FEATHERS = [0xee4f93, 0xf5cf23, 0x63b944, 0x2f95dc, 0xf07d1e, 0x9a55cf]
/** Birch leaves just out of the bud. */
const SPRING = [0x84ad42, 0x6d9a34, 0x9bbd58]

/** a painted egg standing on (`x`, `y`, `z`), `size` times life size, with two painted bands; `tip` lays it over. */
function paintedEgg(decor, x, y, z, size, kind, tip = 0) {
  const k = ((kind % EGGS.length) + EGGS.length) % EGGS.length
  const base = new THREE.Color(EGGS[k]), band = new THREE.Color(BANDS[k])
  const g = egg(decor.compact, decor.eggDetail === 'room').scale(size, size, size)
  const pos = g.getAttribute('position'), whole = .042 * size
  const rings = [new THREE.BufferGeometry(), new THREE.BufferGeometry()]
  // The bands follow the lathe's own rings, so their edges are clean at any tier.
  const index = g.getIndex().array, sides = [[], []]
  for (let i = 0; i < index.length; i += 3) {
    const mid = (pos.getY(index[i]) + pos.getY(index[i + 1]) + pos.getY(index[i + 2])) / 3 / whole
    sides[(mid > .3 && mid < .41) || (mid > .53 && mid < .64) ? 1 : 0].push(index[i], index[i + 1], index[i + 2])
  }
  sides.forEach((own, i) => {
    rings[i].setAttribute('position', pos.clone())
    rings[i].setAttribute('normal', g.getAttribute('normal').clone())
    rings[i].setIndex(own)
    decor.place(rings[i].translate(0, tip ? -whole / 2 : 0, 0).rotateZ(tip).translate(x, y + (tip ? .42 * whole : 0), z), decor.satin, (i ? band : base).getHex())
  })
  g.dispose()
}

/** a painted egg on a thread `drop` metres long. */
function hangingEgg(decor, from, drop, size, kind) {
  decor.place(new THREE.BoxGeometry(.0012, drop, .0012).translate(from.x, from.y - drop / 2, from.z), decor.foliage, 0xf1e9da)
  paintedEgg(decor, from.x, from.y - drop - .0415 * size, from.z, size, kind)
}

/** a tuft of dyed feathers bound to a twig, sprayed out round `angle` in the XY plane, most of them toward +Z. */
function feathers(decor, at, angle, size, kind) {
  const color = FEATHERS[((kind % FEATHERS.length) + FEATHERS.length) % FEATHERS.length]
  const count = decor.compact ? 5 : 12
  for (let k = 0; k < count; k++) {
    // Short ones stand out from the foot, longer ones close round the end.
    const out = (k + .5) / count, turn = 2.4 * k + .6 * decor.random(), tilt = .12 + 1.35 * out
    const long = size * (.072 - .022 * out) * (.88 + .24 * decor.random()), wide = long * (.46 + .12 * decor.random())
    const back = Math.cos(turn) < 0 ? .4 : 1, tone = .9 + .2 * decor.random()
    decor.place(plume(decor.compact, long, wide, (k % 4 === 2 ? -1 : 1) * (.45 + .95 * decor.random()), k * 1.7 + kind)
      .rotateY(.8 * (decor.random() - .5)).rotateX(tilt * Math.cos(turn) * back).rotateZ(-tilt * Math.sin(turn))
      .translate(0, -.012 * size * out, .002).rotateZ(angle - Math.PI / 2).translate(at.x, at.y, at.z), decor.cloth, color, () => tone)
  }
}

/** a potted daffodil bunch (*påskliljor*) `tall` metres high, its flowers turned to the room (`facing` ±1 along x). */
function daffodils(decor, x, y, z, facing, tall = .27) {
  const profile = decor.compact ? [[0, 0], [.036, 0], [.049, .072], [.054, .074], [.054, .088], [.047, .088], [.045, .078], [0, .078]]
    : [[0, 0], [.034, 0], [.0355, .0005], [.036, .002], [.049, .071], [.0495, .072], [.053, .073],
      [.054, .0745], [.054, .086], [.0535, .0875], [.052, .088], [.048, .088], [.047, .087], [.045, .078], [0, .078]]
  decor.place(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), decor.compact ? 12 : 48).translate(x, y, z), decor.ceramic, 0xf4efe2)
  decor.place(new THREE.CircleGeometry(.046, decor.compact ? 10 : 48).rotateX(-Math.PI / 2).translate(x, y + .08, z), decor.foliage, 0x2c1d13)
  const flowers = decor.compact ? 4 : 6
  for (let i = 0; i < 2 * flowers; i++) {
    // Strap leaves, standing in a loose fan.
    const a = 2.4 * i, lean = .12 + .22 * decor.random()
    decor.place(blade(decor.compact, 'strap', tall * (.62 + .25 * decor.random()), .013, .6, decor.compact ? 4 : 6, a).rotateX(lean).rotateY(a)
      .translate(x + .02 * Math.sin(a), y + .078, z + .02 * Math.cos(a)), decor.foliage, i % 2 ? 0x4f8f3f : 0x3f7a38)
  }
  for (let i = 0; i < flowers; i++) {
    const a = 2.4 * i + .5, out = .055 * Math.sqrt((i + .5) / flowers), high = tall * (.8 + .2 * decor.random())
    const top = new THREE.Vector3(x + facing * .012 + out * Math.cos(a), y + .078 + high - .06, z + 1.5 * out * Math.sin(a))
    decor.stem([new THREE.Vector3(x + .3 * out * Math.cos(a), y + .078, z + .3 * out * Math.sin(a)), top.clone().add(new THREE.Vector3(-facing * .006, -.07, 0)), top], .0024, 0x5b9a45)
    // The flower looks out into the room and a little down: six petals behind a trumpet.
    const nod = .12 + .25 * decor.random(), turn = facing * Math.PI / 2 + .7 * (decor.random() - .5)
    const aim = (g) => g.rotateX(nod).rotateY(turn).translate(top.x, top.y, top.z)
    for (let k = 0; k < 6; k++) decor.place(aim(blade(decor.compact, 'petal', .031, .019, .25, decor.compact ? 4 : 6, k * 2.4 + a).rotateX(.18).rotateZ(k * Math.PI / 3 + a)), decor.cloth, decor.colours?.[0] ?? (k % 2 ? 0xf7d732 : 0xf2cb22))
    const trumpet = new THREE.LatheGeometry([[.0001, .001], [.0075, .012], [.012, .022], [.0135, .0225]]
      .map(([r, h]) => new THREE.Vector2(r, h)), decor.compact ? 8 : 48)
    const { position } = trumpet.attributes
    for (let j = 0; j < position.count; j++) {
      const h = position.getY(j), a = Math.atan2(position.getX(j), position.getZ(j))
      const ripple = decor.compact ? 0 : .065 * Math.sin(17 * a) * (h / .0225) ** 4
      position.setXYZ(j, position.getX(j) * (1 + ripple), h + .0013 * (h / .0225) ** 3 * Math.sin(6 * a) + .009 * ripple, position.getZ(j) * (1 + ripple))
    }
    trumpet.computeVertexNormals()
    decor.place(aim(trumpet.rotateX(Math.PI / 2)), decor.velvet, 0xef8f14, p => .46 + .65 * p.distanceTo(top) / .026)
  }
}

function easterTwigs(decor, foot = v(0, 0, 0), kind = decor.kind ?? 0) {
  const mouth = vase(decor, foot, 0xf4efe2)
  const twigs = decor.compact ? 11 : 14
  for (let i = 0; i < twigs; i++) {
    // Spread the twigs into a one-sided fan above the mouth of the vase.
    const fan = i / (twigs - 1), lean = .09 + .27 * fan + .03 * (decor.random() - .5), height = .25 + .13 * Math.sin(Math.PI * Math.min(1, .25 + .75 * fan)) * (.7 + .6 * decor.random())
    const depth = .1 * (decor.random() - .35)
    const points = [0, .5, 1].map(t => new THREE.Vector3(
      mouth.x - lean * t * (.55 + .45 * t), mouth.y - .06 + height * t, mouth.z + depth * t))
    // Gather the stems inside the neck before fanning out above the rim.
    points.splice(1, 0, foot.clone().add(v(-.018 * fan, .134, depth * .16)))
    const bark = i % 2 ? 0x4b2c24 : 0x5d3a2d, stem = twig(decor, points, .0025, .0011, bark)
    // Shoots fork off to either side, each with a few small leaves just out of the bud.
    for (const [k, t] of [.42, .6, .8].entries()) {
      const from = stem.getPointAt(t), way = (i + k) % 2 ? 1 : -1, long = .034 + .03 * decor.random()
      const end = from.clone().add(v(way * long * .62 - lean * .12, long, .006 + .02 * decor.random()))
      const shoot = twig(decor, [from, from.clone().lerp(end, .5).add(v(way * .005, -.002, 0)), end], .0011, .0006, bark, 3)
      for (let j = decor.compact ? 2 : 0; j < 3; j++) {
        const side = (j + k) % 2 ? 1 : -1, turn = Math.atan2(end.y - from.y, end.x - from.x)
        leaf(decor, shoot.getPointAt(.45 + .275 * j), turn + side * (j === 2 ? .15 : .75), (decor.compact ? .85 : .5) + .2 * decor.random(), SPRING[(i + k + j) % 3])
      }
    }
    feathers(decor, stem.getPointAt(1), Math.atan2(height, -lean), 1.05, i + kind)
    if (i % 2) feathers(decor, stem.getPointAt(.66), Math.atan2(height, -lean) + .3, .85, i + 3 + kind)
  }
}

/** an egg: rounder below, narrower above. Base at the origin. */
function egg(compact, room) {
  const profile = []
  // Preserve the host’s room mesh. Align the other tiers with the paint
  // boundaries using the same eleven intervals, then refine only the caps.
  const heights = Array.from({ length: 12 }, (_, i) => i / 11)
  if (!room) heights.splice(3, 5, .3, .41, 5 / 11, .53, .64)
  if (!compact && !room) heights.push(.005, .02, .05, .14, .24, .355, .43, .49, .585, .68, .77, .865, .95, .98, .995)
  for (const t of heights.sort((a, b) => a - b)) {
    // Round at both ends (an ellipse), fuller below the middle.
    const r = .017 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (1.08 - .2 * t)
    profile.push(new THREE.Vector2(r, .042 * t))
  }
  return new THREE.LatheGeometry(profile, compact ? 9 : room ? 14 : 36)
}

/** meadow flowers built from real petals, facing +Z, or turned `turn` about the vertical.
 *  `size` times life size, so a guest can tell a daisy from a cornflower across the bar. */
function blossom(decor, at, kind, size = 1, turn = 0) {
  const nod = .25 * (decor.random() - .5), yaw = turn + .5 * (decor.random() - .5)
  const add = (g, mat, color) =>
    decor.place(g.scale(size, size, size).rotateX(nod).rotateY(yaw).translate(at.x, at.y, at.z), mat, color)
  const petals = (count, length, width, cup, tilt, color, mat) => {
    for (let k = 0; k < count; k++) {
      const a = k * 2 * Math.PI / count + .3 * kind
      add(blade(decor.compact, 'petal', length, width, .4, 3, 2.4 * k + yaw).rotateX(tilt).rotateZ(a - Math.PI / 2).translate(0, 0, cup), mat, color)
    }
  }
  if (kind === 0) {
    // Ox-eye daisy: a ring of white rays round a domed yellow disc.
    petals(decor.compact ? 10 : 14, .013, .0042, .001, .15, 0xfbfaf2, decor.cloth)
    add(new THREE.SphereGeometry(.0052, 8, 6).scale(1, 1, .55).translate(0, 0, .002), decor.foliage, 0xe6a816)
  } else if (kind === 1) {
    // Cornflower: ragged blue florets flaring out from a dark heart.
    petals(8, .009, .0055, .002, .55, 0x3c63c9, decor.cloth)
    petals(5, .006, .004, .003, .25, 0x2f52b4, decor.cloth)
    add(new THREE.SphereGeometry(.003, 6, 4).translate(0, 0, .003), decor.foliage, 0x262a5c)
  } else if (kind === 2) {
    // Buttercup: five glossy, cupped petals.
    petals(5, .008, .0075, 0, .75, 0xf3cf2a, decor.ceramic)
    add(new THREE.SphereGeometry(.0022, 6, 4).translate(0, 0, .003), decor.foliage, 0xc8a316)
  } else {
    // red clover: a round head of small florets.
    petals(7, .0085, .0036, .001, .5, 0xb8558f, decor.cloth)
    petals(6, .0065, .0034, .004, .95, 0xcf74a6, decor.cloth)
    add(new THREE.SphereGeometry(.0042, 6, 5).translate(0, 0, .003), decor.foliage, 0xd98fb8)
  }
}

/** a birch leaf on a stalk, pointing along `angle` in the XY plane, or in that plane turned `turn` about the vertical. */
function leaf(decor, at, angle, size, color, turn = 0) {
  decor.place(blade(decor.compact, 'leaf', .034 * size, .02 * size, .5, decor.compact ? 3 : 4, angle + size).rotateY(.5 * (decor.random() - .5)).rotateX(.35)
    .rotateZ(angle - Math.PI / 2).rotateY(turn).translate(at.x, at.y, at.z), decor.foliage, color)
}

/** a small birch leaf lying on a round stem: it points along `along`, its face is turned `out`, and its tip stands off by `lift` (rad). */
function boundLeaf(decor, at, along, out, lift, size, color) {
  let g
  if (decor.compact) {
    // Two triangles, folded along the midrib.
    const long = .034 * size, edge = s => [s * .0115 * size, .4 * long, .0035 * size]
    g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
      [0, 0, 0, 0, long, 0, ...edge(-1), 0, 0, 0, ...edge(1), 0, long, 0], 3))
  } else g = blade(false, 'leaf', .034 * size, .02 * size, .5, 2, 40 * size)
  decor.place(g.rotateX(lift)
    .applyMatrix4(new THREE.Matrix4().makeBasis(along.clone().cross(out), along, out)).translate(at.x, at.y, at.z), decor.foliage, color)
}

/** Birch in full leaf. */
const SUMMER = [0x4f8f3a, 0x65a043, 0x3d7a2e, 0x79b04e]
/** The flag's colours, on the wreaths' ribbons. */
const FLAG = [0x2a66a8, 0xe6b422]

/** The wreath itself, with its ribbons' tails: it faces the room from the wall at `side`, or the viewer (0). */
function flowerRing(decor, side, x, y, z, r, kind, flowers = decor.compact ? 8 : 12) {
  const turn = -side * Math.PI / 2
  const at = (a, out = r, toward = 0) => side
    ? new THREE.Vector3(x - side * toward, y + out * Math.sin(a), z + side * out * Math.cos(a))
    : new THREE.Vector3(x + out * Math.cos(a), y + out * Math.sin(a), z + toward)
  decor.place(new THREE.TorusGeometry(r, decor.compact ? .011 : .0065, 5, decor.compact ? 18 : 28).rotateY(side ? Math.PI / 2 : 0).translate(x, y, z), decor.foliage, 0x3d6a2c)
  const leaves = decor.compact ? 26 : 116
  for (let i = 0; i < leaves; i++) {
    // Laid along the ring one way, in to the middle and out by turns.
    const a = i / leaves * 2 * Math.PI
    const roll = 2.4 * i, light = decor.compact
    const base = light ? at(a, r + .012 * (i % 3 - 1), .008 + .008 * decor.random())
      : at(a, r + .005 * Math.cos(roll), .005 * Math.sin(roll))
    const lean = light ? (i % 2 ? .6 : -.6) : .86 * Math.cos(roll) + .24 * (decor.random() - .5)
    leaf(decor, base, a + Math.PI / 2 + lean, light ? 1.35 : .87 + .73 * decor.random(), SUMMER[i % SUMMER.length], turn)
  }
  for (let i = 0; i < flowers; i++) blossom(decor, at((i + .3) / flowers * 2 * Math.PI, r, .026), (i + kind) % 4, i % 2 ? 1.9 : 2.5, turn)
  for (const [k, color] of (decor.colours ?? FLAG).entries()) {
    const from = at(-Math.PI / 2, r, .012), way = (k ? 1 : -1) * .03
    // The tails part along the wreath's own plane, and swing out from it a little.
    const tail = (down, along, out = 0) => from.clone().add(side ? new THREE.Vector3(-side * out, down, along) : new THREE.Vector3(along, down, out))
    decor.suspend('Tail-' + (k + 1), from, () =>
      decor.ribbon([from, tail(-.08, way), tail(-.17, .6 * way, .01), tail(-.26 + .04 * k, 1.6 * way)], color, .016, .5, 0))
  }
}

const UP = new THREE.Vector3(0, 1, 0)
const v = (x, y, z) => new THREE.Vector3(x, y, z)

/** The host's Swedish flag proportions are 16 by 10, the cross's arms 2
 *  wide, its upright 5 from the hoist and 9 from the fly. */
export const SWEDISH_FLAG = { across: [0, 5, 7, 16], down: [0, 4, 6, 10], blue: 0x06569a, yellow: 0xf5bd0e }

/** A flag `width` long flying from `hoist` (its top corner at the staff) along
 *  `fly`, rippling in the air and sinking a little toward its fly end. */
function swedishFlag(decor, hoist, fly, down, width, wave = .035) {
  const { across, down: rows } = SWEDISH_FLAG
  const [blue, yellow] = decor.flagColours ?? decor.colours ?? [SWEDISH_FLAG.blue, SWEDISH_FLAG.yellow]
  const phase = 6.283 * decor.random(), out = fly.clone().cross(down).normalize(), unit = width / 16
  const at = (a, d) => {
    const u = a / 16
    return hoist.clone().addScaledVector(fly, a * unit).addScaledVector(down, d * unit)
      .addScaledVector(out, wave * width * Math.pow(Math.max(0, u), .7) * Math.sin(7.5 * u + phase + .06 * d))
      .addScaledVector(UP, -.8 * wave * width * u * u)
  }
  const step = decor.compact ? 3 : 1.5
  const positions = [], normals = [], uv = [], colours = []
  const paint = [new THREE.Color(blue), new THREE.Color(yellow)]
  const along = new THREE.Vector3(), fall = new THREE.Vector3()
  for (let c = 0; c < 3; c++) {
    const pieces = Math.max(1, Math.round((across[c + 1] - across[c]) / step))
    for (let r = 0; r < 3; r++) {
      const cross = c === 1 || r === 1 ? 1 : 0
      for (let i = 0; i < pieces; i++) {
        const a0 = across[c] + (across[c + 1] - across[c]) * i / pieces, a1 = across[c] + (across[c + 1] - across[c]) * (i + 1) / pieces
        for (const [a, d] of [[a0, rows[r]], [a0, rows[r + 1]], [a1, rows[r + 1]], [a0, rows[r]], [a1, rows[r + 1]], [a1, rows[r]]]) {
          positions.push(...at(a, d).sub(hoist).toArray())
          uv.push(a / 16, 1 - d / 10)
          colours.push(...paint[cross].toArray())
          // The ripple's own normal, so the cloth folds softly.
          along.subVectors(at(a + .2, d), at(a - .2, d))
          fall.subVectors(at(a, d + .2), at(a, d - .2))
          normals.push(...fall.cross(along).normalize().toArray())
        }
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  if (!decor.flag?.map) g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  if (!decor.flag) return decor.place(g.translate(hoist.x, hoist.y, hoist.z), decor.foliage, null)
  const mesh = new THREE.Mesh(g, decor.flag)
  mesh.name = 'Flag-' + ++decor.flags
  mesh.position.copy(hoist)
  decor.root.add(mesh)
}

/** A staff from `foot` to `top` with a gilt ball, and a flag at its top. */
function flagstaff(decor, foot, top, fly, width, radius, wave) {
  decor.place(new THREE.TubeGeometry(new THREE.LineCurve3(foot, top), 1, radius, 6), decor.ceramic, 0xf3eee2)
  decor.place(new THREE.SphereGeometry(radius * 2.2, 8, 6).translate(top.x, top.y + radius, top.z), decor.brass, 0xd6a640)
  const down = foot.clone().sub(top).normalize()
  swedishFlag(decor, top.clone().addScaledVector(down, radius * 3).addScaledVector(fly, radius), fly, down, width, wave)
}

/** A string of small paper flags hung by their long side between two points. */
function flagString(decor, points, count, width, toRight) {
  decor.stem(points, .0012, 0xf1e9da)
  const curve = new THREE.CatmullRomCurve3(points)
  for (let i = 0; i < count; i++) {
    const middle = curve.getPointAt((i + .5) / count), along = curve.getTangentAt((i + .5) / count)
    if (along.dot(toRight) < 0) along.negate()
    const down = v(0, -1, 0).addScaledVector(along, along.y)
    if (down.lengthSq() < 1e-10) down.set(1, 0, 0)
    down.normalize()
    swedishFlag(decor, middle.addScaledVector(along, -width / 2), along, down, width, .02)
  }
}

function tableFlag(decor, side, x, y, z, tall, fly = v(1, 0, 0)) {
  const foot = new THREE.LatheGeometry([[0, 0], [.034, 0], [.036, .008], [.018, .016], [.008, .03], [0, .032]]
    .map(([r, h]) => new THREE.Vector2(r, h)), decor.compact ? 10 : 18)
  decor.place(foot.translate(side * x, y, z), decor.ceramic, 0xf3eee2)
  flagstaff(decor, v(side * x, y + .02, z), v(side * x, y + tall, z), fly, tall * .46, .0035)
}

function maypole(decor, side, foot, tall) {
  const across = side ? v(0, 0, side) : v(1, 0, 0), toward = facingFrom(side)
  const turn = -side * Math.PI / 2, size = tall / .345
  const at = (a, h, t = 0) => foot.clone().addScaledVector(across, a * tall).addScaledVector(toward, t * tall).setY(foot.y + h * tall)
  const base = new THREE.LatheGeometry([[0, 0], [.09, 0], [.092, .02], [.06, .034], [.03, .05], [0, .055]].map(([r, h]) => new THREE.Vector2(r * tall, h * tall)), decor.compact ? 12 : 20)
  decor.place(base.translate(foot.x, foot.y, foot.z), decor.ceramic, 0xf3eee2)
  const bar = .65, reach = .26, ring = .105, light = decor.compact
  /** `full` leaves, fewer and larger at low detail, bound close all round a stem `thick` wide. `line(t)` gives the middle and the direction there. */
  const leaves = (full, thick, scale, line) => {
    const count = light ? Math.round(.7 * full) : full
    for (let i = 0; i < count; i++) {
      const [middle, along] = line((i + .3) / count), a = 2.4 * i, skew = (i % 2 ? 1 : -1) * (.25 + .4 * decor.random())
      const side = along.clone().cross(toward).normalize(), out = toward.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).normalize()
      const way = along.clone().multiplyScalar(Math.cos(skew)).addScaledVector(out.clone().cross(along), Math.sin(skew)).normalize()
      boundLeaf(decor, middle.addScaledVector(out, thick * tall), way, out, .2 + .45 * decor.random(), (light ? 1.2 : .82 + .36 * decor.random()) * scale * size, SUMMER[i % SUMMER.length])
    }
  }
  const stemOf = (from, to, count, flowers, kind) => {
    const along = to.clone().sub(from).normalize(), thick = .011
    decor.place(new THREE.TubeGeometry(new THREE.LineCurve3(from, to), 1, thick * tall, 6), decor.foliage, 0x3d6a2c)
    leaves(count, thick, .62, t => [from.clone().lerp(to, t), along])
    for (let i = 0; i < flowers; i++) {
      // On the pole, flowers look to both sides and back as well.
      const a = light || kind ? 0 : [0, 1.1, -2.2, -.6, 2.4, .5, -1.1][i % 7]
      const out = toward.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a))
      blossom(decor, from.clone().lerp(to, (i + .5) / flowers).addScaledVector(out, .042 * tall), (i + kind) % 4, (i % 2 ? .95 : 1.25) * size, turn + a)
    }
  }
  stemOf(at(0, .05), at(0, .95), 132, light ? 5 : 7, 0)
  stemOf(at(0, bar), at(-reach, bar), 40, 2, 1)
  stemOf(at(0, bar), at(reach, bar), 40, 2, 2)
  // The flag's colours wound on the leaves below the bar.
  for (const [k, color] of (decor.colours ?? FLAG).entries()) {
    const wound = Array.from({ length: 25 }, (_, i) => {
      const a = i / 24 * 6 * Math.PI + k * Math.PI, radius = .037
      return at(radius * Math.cos(a), .08 + .54 * i / 24, radius * Math.sin(a))
    })
    decor.ribbon(wound, color, .02 * tall, 0, 0)
  }
  for (const s of [-1, 1]) {
    // Hung from the bar's end by two ribbons.
    const centre = at(s * (reach - .02), bar - .19)
    decor.suspend(s < 0 ? 'Left-ring' : 'Right-ring', at(s * (reach - .02), bar), () => {
      for (const d of [-.05, .05]) decor.stem([at(s * (reach - .02), bar), centre.clone().addScaledVector(across, d * tall).setY(centre.y + ring * tall * .86)], .004 * tall, 0xf1e9da)
      const thick = .009, torus = new THREE.TorusGeometry(ring * tall, thick * tall, light ? 3 : 5, light ? 14 : 22)
      decor.place(torus.rotateY(side ? Math.PI / 2 : 0).translate(centre.x, centre.y, centre.z), decor.foliage, 0x3d6a2c)
      const round = (a, t = 0) => centre.clone().addScaledVector(across, ring * tall * Math.cos(a)).addScaledVector(toward, t * tall).add(v(0, ring * tall * Math.sin(a), 0))
      leaves(56, thick, .5, t => {
        const a = t * 2 * Math.PI
        return [round(a), across.clone().multiplyScalar(-Math.sin(a)).add(v(0, Math.cos(a), 0))]
      })
      const posies = light ? 4 : 5
      for (let i = 0; i < posies; i++) blossom(decor, round((i + .25) / posies * 2 * Math.PI, .032), (i + (s > 0 ? 2 : 0)) % 4, .95 * size, turn)
    })
  }
  // A bunch of flowers at its top.
  for (let i = 0; i < 4; i++) blossom(decor, at(.03 * Math.cos(1.6 * i), .95 + .02 * Math.sin(1.6 * i), .03 + .01 * i), i, 1.15 * size, turn)
}

/** Coloured paper round a lamp: its skin at the rim, and where the lamp shines through (`decor.glow` brightens both past 1). */
const LANTERNS = [[0x8a1409, 0xd0562a], [0x9a4306, 0xd38a34], [0x0f5a2c, 0x7f9c38], [0x143f86, 0x6f93b4], [0xd0562a, 0xf5a35a], [0x86184a, 0xcf6a62]]
const MOON = [0xb47426, 0xf8ce80]
/** The crepe garland's colours. */
const PAPER = [0xd8321f, 0xf2b61c, 0x2f8f49, 0x2a6fbd, 0xe8752a]


/** A crown of dill (*krondill*): a stalk and the umbel's fine rays, each with its tuft of seed. */
function dillCrown(decor, foot, lean) {
  const top = foot.clone().add(v(.09 * Math.sin(lean), .075, .02))
  const g = crown(() => decor.random(), decor.compact, foot.toArray(), top.toArray(), decor.colours)
  // Room renderers also use a null tint for the vertex colours of flags.
  decor.place(g, decor.foliage, null)
}

/** A lantern's body: a round of paper over `ribs` rings of wire, card rims and the cord it hangs by, up to `peg`.
 *  The paper carries the warm gradient in vertex colours, as seen from `toward`, the side the room sees it
 *  from: the light's colour in the middle, its own deeper one out at the edge, and a line of shade in every crease. */
function lanternBody(decor, at, r, [skin, light], peg, toward, ribs, deep) {
  const steps = ribs * 2, edge = .3, step = (Math.PI - 2 * edge) / steps
  const profile = Array.from({ length: steps + 1 }, (_, i) => {
    const a = -Math.PI / 2 + edge + step * i
    return new THREE.Vector2(r * Math.cos(a) * (i % 2 ? 1 : 1 - deep), .96 * r * Math.sin(a))
  })
  decor.lightPaper?.(skin, light)
  const rim = new THREE.Color(skin), lamp = new THREE.Color(light), tint = new THREE.Color(), out = new THREE.Vector3()
  decor.place(new THREE.LatheGeometry(profile, decor.compact ? 18 : 30).translate(at.x, at.y, at.z), decor.glow, skin, p => {
    out.subVectors(p, at)
    const ring = Math.round((Math.asin(Math.max(-1, Math.min(1, out.y / (.96 * r)))) + Math.PI / 2 - edge) / step)
    const facing = Math.max(0, out.normalize().dot(toward))
    return tint.copy(rim).lerp(lamp, Math.pow(facing, 2.2)).multiplyScalar((.68 + .32 * facing) * (ring % 2 ? 1 : .8))
  })
  for (const s of [-1, 1]) {
    decor.place(new THREE.CylinderGeometry(r * .33, r * .33, r * .07, decor.compact ? 8 : 14).translate(at.x, at.y + s * r * .94, at.z), decor.foliage, 0x2a1a12)
  }
  decor.stem([v(at.x, at.y + .975 * r, at.z), v(at.x, peg, at.z)], .0013, 0x2a1a12)
}

/** The way the room looks at what hangs on the wall at `side`, or at the back bar (0). */
const facingFrom = (side) => side ? v(-side, 0, 0) : v(0, 0, 1)

function paperLantern(decor, side, at, r, peg, kind = decor.kind ?? 0) {
  lanternBody(decor, at, r, LANTERNS[kind], peg, facingFrom(side), decor.compact ? 7 : 10, .1)
}

/** The crayfish party's man in the moon: a round yellow lantern with a face
 *  printed on it, looking at the guest (`side` 0) or into the room. */
function moonLantern(decor, side, at, r, peg) {
  const right = side ? v(0, 0, side) : v(1, 0, 0), toward = facingFrom(side)
  lanternBody(decor, at, r, decor.colours ?? MOON, peg, toward, decor.compact ? 8 : 12, .025)
  /** A point of the print, on the paper's front (`x`, `y` in radii). */
  const on = (x, y, lift = 1.02) => at.clone().addScaledVector(right, x * r).add(v(0, .96 * y * r, 0))
    .addScaledVector(toward, lift * r * Math.sqrt(Math.max(0, 1 - x * x - y * y)))
  const print = (positions, color, shade) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    decor.place(g, decor.ink ?? decor.glow, color, shade)
  }
  /** A brush stroke along `points`, thick in the middle and thin at its ends. */
  const stroke = (points, width, color = 0x3f1d0c) => {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => v(x, y, 0))), n = decor.compact ? 8 : 14
    const edge = (i, s) => {
      const p = curve.getPoint(i / n), t = curve.getTangent(i / n), w = width * (.35 + .65 * Math.sin(Math.PI * i / n)) / 2
      return on(p.x - s * w * t.y, p.y + s * w * t.x)
    }
    const positions = []
    for (let i = 0; i < n; i++) {
      const q = [edge(i, -1), edge(i, 1), edge(i + 1, 1), edge(i + 1, -1)]
      for (const k of [0, 1, 2, 0, 2, 3]) positions.push(...q[k].toArray())
    }
    print(positions, color)
  }
  const disc = (x, y, rx, ry, color, lift = 1.018) => {
    const positions = [], n = decor.compact ? 10 : 16
    const rim = (i) => on(x + rx * Math.cos(i / n * 2 * Math.PI), y + ry * Math.sin(i / n * 2 * Math.PI), lift)
    for (let i = 0; i < n; i++) positions.push(...on(x, y, lift).toArray(), ...rim(i).toArray(), ...rim(i + 1).toArray())
    print(positions, color)
  }
  for (const s of [-1, 1]) {
    disc(s * .5, -.17, .17, .15, 0xd47038)
    disc(s * .3, .2, .12, .13, 0xf4e2c0, 1.024)
    disc(s * .3 + .02, .18, .055, .075, 0x2c1509, 1.03)
    stroke([[s * .15, .25], [s * .3, .36], [s * .47, .24]], .05)
    stroke([[s * .14, .5], [s * .32, .6], [s * .52, .5]], .075)
  }
  stroke([[.03, .16], [.0, 0], [.1, -.1], [.0, -.15], [-.08, -.1]], .055)
  stroke([[-.46, -.33], [-.25, -.5], [0, -.56], [.25, -.5], [.46, -.33]], .085, 0x7c1c12)
  stroke([[-.12, -.68], [0, -.71], [.12, -.68]], .04)
}

/** A garland of pleated crepe paper `r` thick in lengths of colour; `coarse`
 *  spaces its pleats where it hangs far off. */
function paperGarland(decor, points, r, kind, coarse) {
  const curve = new THREE.CatmullRomCurve3(points), length = curve.getLength()
  const pitch = coarse * (decor.compact ? .0125 : .0085), sides = decor.compact || coarse > 1 ? 6 : 10
  const lengths = Math.max(1, Math.round(length / .11)), pleats = Math.max(4, 2 * Math.round(length / lengths / pitch / 2))
  const normal = new THREE.Vector3(), across = new THREE.Vector3(), tangent = new THREE.Vector3()
  const ring = (t, wide) => {
    const p = curve.getPointAt(t)
    curve.getTangentAt(t, tangent)
    across.crossVectors(tangent, UP)
    if (across.lengthSq() < 1e-10) across.crossVectors(tangent, v(1, 0, 0))
    across.normalize()
    normal.crossVectors(across, tangent).normalize()
    return Array.from({ length: sides }, (_, i) => {
      const a = i / sides * 2 * Math.PI, out = r * (wide ? 1 : .68)
      return p.clone().addScaledVector(across, out * Math.cos(a)).addScaledVector(normal, out * Math.sin(a))
    })
  }
  for (let k = 0; k < lengths; k++) {
    const positions = [], own = pleats * lengths
    let previous = ring(k * pleats / own, false)
    for (let j = 1; j <= pleats; j++) {
      const next = ring((k * pleats + j) / own, j % 2 === 1)
      for (let i = 0; i < sides; i++) {
        const q = [previous[i], previous[(i + 1) % sides], next[(i + 1) % sides], next[i]]
        for (const c of [0, 1, 2, 0, 2, 3]) positions.push(...q[c].toArray())
      }
      previous = next
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    decor.place(g, decor.foliage, decor.colours?.[k % 2] ?? PAPER[(k + kind) % PAPER.length])
  }
}

// Low-level builders for renderers with their own material batches and anchors.
// As in winter-tree, the first argument is the host's drawing context.
export const summerParts = Object.freeze({
  vase, easterTwigs, paintedEgg, hangingEgg, feathers, daffodils, leaf, blossom, flowerRing,
  flagstaff, flagString, tableFlag, maypole, dillCrown, paperLantern, moonLantern, paperGarland,
})

const pieces = {
  egg: d => paintedEgg(d, 0, 0, 0, 1, d.kind),
  hangingEgg: d => d.suspend('Thread', v(0, .14, 0), () => hangingEgg(d, v(0, .14, 0), .1, 1, d.kind)),
  twigs: d => easterTwigs(d),
  daffodils: d => daffodils(d, 0, 0, 0, 1),
  wreath: d => flowerRing(d, 0, 0, 0, 0, .15, d.kind),
  maypole: d => maypole(d, 0, v(0, 0, 0), .345),
  lantern: d => d.suspend('Cord', v(0, .27, 0), () => paperLantern(d, 0, v(0, 0, 0), .105, .27)),
  moon: d => d.suspend('Cord', v(0, .27, 0), () => moonLantern(d, 0, v(0, 0, 0), .105, .27)),
  dill: d => dillCrown(d, v(0, 0, 0), .2),
  garland: (d, points) => paperGarland(d, points, .028, 0, 1),
  flag: d => tableFlag(d, 1, 0, 0, 0, .5),
  flags: (d, points) => {
    const length = new THREE.CatmullRomCurve3(points).getLength()
    const count = Math.max(1, Math.round(length / .135))
    flagString(d, points, count, Math.min(.098, .85 * length / count), v(1, 0, 0))
  },
}

// Custom strand paths retain host coordinates in metres, even at a different scale.
export function summer({
  piece = 'maypole', size = 1, seed = 571, colour = 'original', detail = 'high',
  sag = .1, points, texture = null,
} = {}) {
  const kind = ['original', 'gold', 'green', 'blue', 'orange', 'lilac'].indexOf(colour)
  const strand = piece === 'flags' || piece === 'garland'
  if (!Object.hasOwn(pieces, piece) || kind < 0 || !['high', 'low'].includes(detail) ||
      !Number.isInteger(seed) || seed < 0 || seed > 65535 ||
      !Number.isFinite(size) || size < .5 || size > 2 ||
      !Number.isFinite(sag) || sag < 0 || sag > .25 ||
      (points !== undefined && !strand) ||
      (texture !== null && (!texture?.isTexture || !['flag', 'flags'].includes(piece)))) {
    throw RangeError('Check summer decoration and finishes')
  }
  const decor = new SummerDecor(seed, detail === 'low', kind, texture)
  const path = points === undefined ? [v(-.6, 0, 0), v(0, -sag, 0), v(.6, 0, 0)]
    : supportsFor(points).map(p => p.divideScalar(size))
  if (!decor.compact && ['maypole', 'wreath', 'twigs', 'daffodils'].includes(piece)) {
    decor.foliage = leafMaterial(decor.foliage.name, decor.foliage.roughness)
    decor.foliage.map = bladeMap(piece === 'daffodils' ? 'strap' : 'birch')
    if (piece === 'twigs') {
      decor.cloth.map = bladeMap('feather')
      decor.cloth.alphaTest = .5
    } else {
      decor.cloth.transmission = .1
      decor.cloth.transmissionMap = decor.foliage.transmissionMap
      if (piece !== 'daffodils') {
        // Buttercups and the glazed foot share one finish.
        decor.ceramic = leafMaterial(decor.ceramic.name, decor.ceramic.roughness)
      }
    }
  }
  pieces[piece](decor, path)
  const { root } = decor
  decor.flush(root, v(0, 0, 0))
  if (piece === 'daffodils') for (const mesh of root.children) mesh.geometry.rotateY(-Math.PI / 2)
  root.name = 'Summer-' + piece
  root.scale.setScalar(size)
  if (points === undefined) {
    const box = new THREE.Box3().setFromObject(root, true)
    const offset = box.getCenter(new THREE.Vector3()).setY(box.min.y).divideScalar(size)
    if (!strand && !['wreath', 'lantern', 'moon', 'hangingEgg'].includes(piece)) offset.set(0, offset.y, 0)
    for (const child of root.children) child.position.sub(offset)
  }
  root.updateMatrixWorld(true)
  return { root }
}
