import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { noise } from './finishes.ts'
import { material } from './materials.js'
import { turn } from './mug.js'
import { TAU, clamp, even, lerp, mix, mottle, path, shade, skin, smooth, sweep, tone, v } from './surface.js'

const { abs, cos, exp, floor, hypot, max, min, sin, tanh } = Math
const DEG = Math.PI / 180, GOLDEN = 2.399963
const limits = { height: [.9, 3], fronds: [5, 24], stem: [0, .6], spread: [.8, 4], wall: [.3, 2], pot: [.25, .8] }
const known = new Set([...Object.keys(limits), 'seed', 'finish', 'detail'])
const TIERS = {
  full: { pairs: 26, segments: 5, rings: 16, sides: 8, leaf: .0148 },
  light: { pairs: 14, segments: 3, rings: 7, sides: 3, leaf: .0195 }
}
const LEAF = [0x1f4d2b, 0x2b5a2a, 0x36602c].map(tone), FRESH = tone(0x9cbb58), RIB = tone(0x8fae66), DRY = tone(0xb08a4c)
const SHEATH = tone(0x5c4a2c), STALK = tone(0x55752f), BARK = tone(0x77704a), SCAR = tone(0x9c8f68), GREEN = tone(0x667a3c), SOIL = [tone(0x20140d), tone(0x3b281a)]

// The pot's line in shares of its radius, from the middle of its underside, round the rolled lip and down inside.
const POT = [[0, .016], [.5, .016], [.562, .012], [.588, 0], [.612, .006], [.622, .03], [.618, .056], [.634, .078],
  [.71, .4], [.8, .86], [.882, 1.4], [.938, 1.82], [.952, 1.9], [.972, 1.915], [.98, 1.94], [.966, 1.965], [.962, 1.99],
  [.982, 2.025], [1, 2.052], [.996, 2.08], [.972, 2.09], [.948, 2.074], [.934, 2.03], [.918, 1.9], [.89, 1.7]]
const POT_HEIGHT = 2.09, SOIL_AT = 1.86, SOIL_WIDE = .925
// Around the pot and the soil alike, so that no gap opens between them.
const SIDES = { full: 72, light: 18 }
// The points that the light pot keeps.
const FEW = [0, 3, 5, 9, 11, 14, 16, 18, 20, 22, 24]

function potGeometry(radius, light) {
  const curve = new CatmullRomCurve3(POT.map(([r, y]) => v(r, y, 0)), false, 'centripetal'), n = POT.length - 1
  const at = light ? FEW.map(i => i / n) : Array.from({ length: 3 * n + 1 }, (_, i) => i / 3 / n)
  const top = Math.max(...at.map(t => curve.getPoint(t).y)), low = Math.min(...at.map(t => curve.getPoint(t).y))
  const line = at.map((t, i) => {
    const p = curve.getPoint(t), d = curve.getTangent(t)
    return [i ? p.x * radius : 0, (p.y - low) / (top - low) * POT_HEIGHT * radius, i ? d.y : 0, i ? -d.x : -1]
  })
  const sides = SIDES[light ? 'light' : 'full']
  return turn(line, sides, (r, y, u) => [u, y])
}

/** One list of vertices for all the leaves. */
function growing() {
  const position = [], color = [], thin = [], sway = [], index = []
  return {
    index, get count() { return thin.length },
    add(p, c, through, metres, phase) {
      position.push(p.x, p.y, p.z); color.push(...c); thin.push(through); sway.push(metres, phase)
      return thin.length - 1
    },
    geometry() {
      const g = new BufferGeometry()
      for (const [name, list, size] of [['position', position, 3], ['color', color, 3], ['thin', thin, 1], ['sway', sway, 2]]) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size))
      g.setIndex(index).computeVertexNormals()
      return g
    }
  }
}
/** Takes the leaves' vertices like growing(), but keeps only how high they reach. */
const measuring = () => ({ measures: true, index: [], count: 0, top: -Infinity, add(p) { this.top = max(this.top, Math.fround(p.y)); return this.count++ } })
/** The same attributes for a part that stands still. */
function still(g) {
  const { count } = g.attributes.position
  return g.setAttribute('thin', new Float32BufferAttribute(new Float32Array(count), 1)).setAttribute('sway', new Float32BufferAttribute(new Float32Array(2 * count), 2))
}

// Eases d to at most `limit`, untouched up to 60 % of it, so that a leaf bends and does not stop.
const eased = (d, limit) => { const free = .6 * limit; return d <= free ? d : free + (limit - free) * tanh((d - free) / (limit - free)) }

/** A narrow leaf: two halves folded along a midrib, each with its own shading, tapering to one point. */
function leaflet(out, l) {
  const at = l.root.clone(), d = v(), w = v(), m = v(), p = v(), way = l.way.normalize()
  let last = null
  for (let k = 0; k <= l.segments; k++) {
    const t = k / l.segments, tip = k === l.segments
    d.copy(way); d.y -= l.droop * t * t; d.normalize()
    w.crossVectors(l.normal, d).normalize()
    m.crossVectors(d, w)
    // Broadest a third of the way out, then a long taper.
    const half = tip ? 0 : l.width * min(1, .4 + 2 * t) * (1 - t ** 2.2), sway = l.sway + l.more * t * t
    const paint = (side, rib) => {
      if (out.measures) return
      let c = shade(l.body, lerp(.72, 1.12, smooth(0, .7, t)) * (side < 0 ? .86 : 1.06))
      if (rib) c = mix(c, RIB, .34 * (1 - .6 * t))
      return l.dry ? mix(c, DRY, l.dry * smooth(.45, .9, t)) : c
    }
    const row = []
    for (const side of [-1, 1]) {
      if (half) row.push(out.add(l.held(p.copy(at).addScaledVector(w, side * half).addScaledVector(m, -l.fold * half)), paint(side, false), 1, sway, l.phase))
      row.push(out.add(l.held(p.copy(at)), paint(side, true), 1, sway, l.phase))
    }
    if (last) {
      const [e, r, f, q] = last
      if (half) out.index.push(e, r, row[1], e, row[1], row[0], q, f, row[2], q, row[2], row[3])
      else out.index.push(e, r, row[0], q, f, row[1])
    }
    last = row
    at.addScaledVector(d, l.length / l.segments)
  }
}

/** The crown about the axis, at its natural size. The soil is at y = 0 and a wall is toward -Z.
 * To measure it takes only the fronds that can be the tallest. */
function crown(out, { fronds, foot, spread, wall, seed }, tier) {
  const random = noise(seed), reach = spread / 2, close = 1 - clamp(wall / reach)
  const about = (value, part, r = random) => value * (1 + part * (2 * r() - 1))
  const held = p => {
    const r = hypot(p.x, p.z), k = r > 0 ? eased(r, reach) / r : 1
    p.x *= k; p.z *= k
    if (p.z < 0) p.z = -eased(-p.z, wall)
    return p
  }
  const spin = TAU * random(), grown = []
  for (let i = 0; i < fronds; i++) {
    // 0 the oldest, drooping at the outside. 1 the newest, upright in the middle.
    const youth = i / (fronds - 1), spear = i === fronds - 1 ? 1 : i === fronds - 2 ? .45 : 0
    const fresh = spear ? 1 : .35 * smooth(.55, .9, youth)
    // Both versions grow the same fronds: the leaflets have their own numbers.
    const own = noise(floor(random() * 65536)), azimuth = spin + GOLDEN * i + .3 * (random() - .5)
    const upright = 1 - .95 * close * max(0, -sin(azimuth))
    const from = about(lerp(14, 2, youth), .3) * upright * DEG, to = about(lerp(138, 48, youth ** 1.6), .14) * upright * DEG
    const tall = about(lerp(1.08, 1.5, sin(Math.PI * min(1, .7 * youth))) * (1 - .24 * spear), .07)
    const bare = lerp(.36, .46, random()), roll = .7 * (random() - .5), drift = .5 * (random() - .5), phase = TAU * random()
    const kind = LEAF[floor(3 * random())]

    const STEPS = 48, leanAt = s => from + (to - from) * s ** 2.5
    let across = 0, farthest = 0
    for (let k = 0; k < STEPS; k++) farthest = max(farthest, across += tall / STEPS * sin(leanAt(k / STEPS)))
    const length = tall * min(1, .76 * reach / farthest), spine = [], along = [], up = []
    // Old stalks clasp the stem lowest and farthest out. Without a stem they come out of the soil in a clump.
    const at = foot.bare ? v(cos(azimuth), 0, sin(azimuth)).multiplyScalar(lerp(.075, .012, youth)).setY(-.012)
      : v(cos(azimuth), 0, sin(azimuth)).multiplyScalar(lerp(foot.radius * .62, .002, youth ** .7)).add(foot.at).setY(foot.at.y + lerp(-.03, .1, youth))
    for (let k = 0; k <= STEPS; k++) {
      const s = k / STEPS, lean = leanAt(s), a = azimuth + drift * s, heading = v(cos(a), 0, sin(a))
      const t = heading.clone().multiplyScalar(sin(lean)).setY(cos(lean))
      spine.push(at.clone()); along.push(t)
      up.push(heading.multiplyScalar(-cos(lean)).setY(sin(lean)).applyAxisAngle(t, roll * s))
      at.addScaledVector(t, length / STEPS)
    }
    const sampled = (list, s) => { const k = clamp(s) * STEPS, low = min(STEPS - 1, floor(k)); return list[low].clone().lerp(list[low + 1], k - low) }
    // Metres that a point on the frond stirs. Zero with no slope at the root.
    const tip = lerp(.016, .009, youth), stir = s => tip * s * s

    const long = about(lerp(.3, .35, sin(Math.PI * youth)) * (1 - .35 * spear), .06, own)
    // No leaflet's tip is higher than its own length above the stalk.
    grown.push({ limit: max(...spine.map(p => p.y)) + 1.08 * long + 1.2 * tier.leaf + .03, grow })
    function grow() {
      let before = 0
      for (let k = 0; k <= tier.rings; k++) {
        const s = .985 * (k / tier.rings) ** 1.25, centre = sampled(spine, s), n = sampled(up, s).normalize(), side = v().crossVectors(sampled(along, s), n).normalize()
        // A broad sheath at the root, then a slim stalk with a channel on its upper side.
        const radius = lerp(.0098, .002, s ** .8), clasp = exp(-15 * s), first = out.count
        const c = mix(mix(mix(SHEATH, STALK, foot.bare ? smooth(.05, .3, s) : smooth(-.12, .12, s)), FRESH, .55 * fresh + .15 * s), DRY, .25 * clasp * (1 - youth))
        for (let j = 0; j < tier.sides; j++) {
          const a = TAU * j / tier.sides, channel = tier.sides > 4 ? 1 - .5 * max(0, cos(a)) ** 4 * (1 - clasp) * (1 - s) : 1
          const p = centre.clone().addScaledVector(n, (radius + .004 * clasp) * channel * cos(a)).addScaledVector(side, (radius + .013 * clasp) * sin(a))
          out.add(held(p), shade(c, 1 + .1 * cos(a)), 0, stir(s), phase - 1.2 * s)
          if (!k) continue
          const next = (j + 1) % tier.sides
          out.index.push(before + j, first + j, first + next, before + j, first + next, before + next)
        }
        before = first
      }

      const broad = tier.leaf * (1 - .4 * spear)
      const body = mix(kind, FRESH, .85 * fresh)
      for (let k = 0; k < tier.pairs; k++) for (const hand of [-1, 1]) {
        const u = clamp((k + .5 + .22 * hand + .3 * (own() - .5)) / tier.pairs), s = lerp(bare, .985, u)
        const t = sampled(along, s).normalize(), n = sampled(up, s).normalize()
        const angle = (lerp(68, 20, u ** 1.15) + 12 * (own() - .5)) * (1 - .72 * spear) * DEG
        leaflet(out, {
          held, root: sampled(spine, s), normal: n,
          way: t.clone().multiplyScalar(cos(angle)).addScaledVector(v().crossVectors(t, n), hand * sin(angle)).addScaledVector(n, .24 + .16 * own()),
          length: long * sin(Math.PI * (.2 + .64 * u)) * about(1, .08, own),
          width: about(broad * lerp(1, .72, u), .12, own), fold: lerp(.45, 1.1, spear),
          // An old leaflet hangs from half way. A new one holds itself up.
          droop: lerp(.95, .15, max(youth, spear)) * about(1, .3, own), segments: tier.segments,
          body: shade(body, about(lerp(.92, 1.18, u), .13, own)),
          dry: youth < .6 && own() < lerp(.3, .08, youth / .6) ? .5 + .5 * own() : 0,
          sway: stir(s), more: tip * .5 * s, phase: phase - 1.2 * s
        })
      }
    }
  }
  if (out.measures) grown.sort((a, b) => b.limit - a.limit)
  for (const { limit, grow } of grown) if (!out.measures || limit > out.top) grow()
}

/** A ringed stem from under the soil, with the sheath that the stalks come out of. */
function stemGeometry(high, seed, light) {
  const random = noise(seed + 1), bend = .05 * high, way = TAU * random(), thick = .036 + .012 * high
  const line = path([0, .3, .65, 1].map(k => [bend * cos(way) * sin(2.6 * k) * k, lerp(-.02, high, k), bend * sin(way) * sin(2.6 * k) * k]))
  // Leaf scars sit closer together the higher, and so later, they grew.
  const scars = []
  for (let y = .03, gap = .052; y < high - .02; y += gap * (.8 + .4 * random()), gap = max(.022, gap * .965)) scars.push((y + .02) / (high + .02))
  const near = t => scars.reduce((best, s) => abs(t - s) < abs(best) ? t - s : best, 9) * (high + .02)
  const width = t => thick * lerp(1, .78, t) + .016 * exp(-t * (high + .02) / .035)
  const fine = scars.flatMap(s => [-.006, -.002, 0, .002, .007].map(d => s + d / (high + .02)))
  const rows = light ? [0, ...scars.flatMap((s, i) => [s, (s + (scars[i + 1] ?? 1)) / 2]), 1] : [...new Set([...even(16), ...fine])].filter(t => t >= 0 && t <= 1).sort((a, b) => a - b)
  const sides = light ? 6 : 18
  const trunk = sweep({
    line, rows, sides, up: v(1, 0, .01),
    size: (t, a) => { const d = near(t), r = width(t) * (1 + .03 * sin(3 * a + 9 * t)) + (light ? 0 : .0021 * exp(-((d / .0024) ** 2)) - .0012 * exp(-(((d - .0065) / .004) ** 2))); return [r, r] },
    paint: (t, a) => {
      const d = near(t), scar = light ? .5 * exp(-((d / .006) ** 2)) : (.3 + .4 * mottle(a * .04, t * high + 2, .02)) * exp(-((d / .0035) ** 2)), streak = mottle(a * .03 + 5, t * high, .009) * .5 + mottle(a * .03, t * high, .05) * .5
      return shade(mix(mix(BARK, GREEN, smooth(.45, 1, t) * .8), SCAR, scar), (.72 + .5 * streak) * lerp(.7, 1, smooth(0, .12, t)))
    }
  })
  const at = line(v(), 1), radius = width(1)
  // The sheath: leaf bases wrapped into a green shaft, with a dry, fibrous edge around the stem.
  const long = .24, uneven = a => light ? 0 : .5 * sin(2 * a + 1) + .5 * mottle(a * .05, 0, .04)
  const shaft = sweep({
    line: (p, t) => p.set(at.x, at.y + lerp(-.02, long, t), at.z), rows: light ? [0, .1, .4, 1] : [0, .012, .03, .06, .1, .16, ...even(12).slice(1).map(k => lerp(.16, .97, k)), 1], sides, up: v(1, 0, .01),
    size: (t, a) => { const r = max(1e-5, radius * (light ? 1 : 1.05) * (1 + .2 * sin(Math.PI * clamp(t / .5) ** .7)) * (1 - smooth(.35, 1, t)) * (1 + .03 * uneven(a))); return [r, r] },
    paint: (t, a) => {
      const dry = 1 - smooth(.02, .16 + .1 * uneven(a), t), fibre = mottle(a * .03, t * .02, .0025)
      return shade(mix(mix(STALK, GREEN, .5 - .3 * t), mix(SHEATH, DRY, .5 * fibre), .85 * dry), lerp(.92, .7 + .6 * fibre, dry))
    }
  })
  return { geometry: still(mergeGeometries([trunk, shaft])), foot: { at, radius } }
}

/** An uneven mound of potting soil that meets the pot's wall. */
function soilGeometry(radius, seed, light) {
  const shift = seed % 97, rows = light ? [0, .5, 1] : even(16)
  const top = (x, z, t) => .012 * (1 - t * t) - .004 * t ** 4 + (light ? 0 : .012 * (mottle(x + shift, z, .045) - .5) * (1 - t ** 6))
  const mound = upward(skin((p, t, a) => {
    const r = radius * t, x = r * cos(a), z = r * sin(a)
    return p.set(x, top(x, z, t), z)
  }, rows, SIDES[light ? 'light' : 'full'], (t, a, p) => shade(mix(...SOIL, mottle(p.x + 3, p.z, .02)), .8 + .4 * mottle(p.x, p.z + 7, .014))))
  if (light) return still(mound)
  // Loose crumbs, half sunk.
  const random = noise(seed + 2), crumbs = Array.from({ length: 170 }, () => {
    const t = .97 * Math.sqrt(random()), a = TAU * random(), x = radius * t * cos(a), z = radius * t * sin(a), r = lerp(.0025, .0075, random() ** 3), c = shade(mix(...SOIL, random()), lerp(.7, 1.5, random()))
    const g = new IcosahedronGeometry(r, 0).deleteAttribute('uv'), k = [0, 0, 0].map(() => .7 + .5 * random())
    g.scale(k[0], .75 * k[1], k[2]).rotateY(TAU * random()).translate(x * (1 - r / radius), top(x, z, t) + .15 * r, z * (1 - r / radius))
    g.setAttribute('color', new Float32BufferAttribute(Array(g.attributes.position.count).fill(c).flat(), 3))
    return g
  })
  return still(mergeGeometries([mound.toNonIndexed(), ...crumbs]))
}
// skin() turns its sides outward for a body around a line. The soil looks up.
function upward(g) {
  const { index } = g
  if (g.attributes.normal.getY(0) < 0) {
    for (let i = 0; i < index.count; i += 3) { const b = index.getX(i + 1); index.setX(i + 1, index.getX(i + 2)); index.setX(i + 2, b) }
    const n = g.attributes.normal.array
    for (let i = 0; i < n.length; i++) n[i] *= -1
  }
  return g
}

/** How far a vertex with this `sway` attribute moves, in metres. The shader below does the same. */
export function swayAt(metres, phase, time, strength = 1) {
  const a = .9 * time + phase, gust = strength * metres * (.75 + .25 * sin(.23 * time + phase))
  return [gust * sin(a), gust * .3 * sin(1.7 * a + 1), gust * .7 * cos(.8 * a)]
}

/**
 * Lets a material's vertices move by their `sway` attribute. `wind` holds { time, strength }
 * uniforms, one object for as many palms as you like. An existing hook on the material stays.
 */
export function swaying(target, wind) {
  const before = target.onBeforeCompile, key = target.customProgramCacheKey
  target.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    const from = '#include <begin_vertex>'
    if (!shader.vertexShader.includes(from)) throw Error('The material has no ' + from)
    shader.uniforms.palmTime = wind.time
    shader.uniforms.palmStrength = wind.strength
    shader.vertexShader = 'attribute vec2 sway;\nuniform float palmTime;\nuniform float palmStrength;\n' + shader.vertexShader.replace(from, `${from}
      float palmA = .9 * palmTime + sway.y;
      transformed += palmStrength * sway.x * (.75 + .25 * sin(.23 * palmTime + sway.y)) * vec3(sin(palmA), .3 * sin(1.7 * palmA + 1.), .7 * cos(.8 * palmA));`)
  }
  target.customProgramCacheKey = function () { return key.call(this) + '|palm-sway' }
  return target
}

/** A potted palm. Metres, +Y up, the middle of the pot's base at the origin. A wall behind it is toward -Z. */
export function palm(options = {}) {
  for (const key of Object.keys(options)) if (!known.has(key)) throw RangeError('Unknown palm option: ' + key)
  const { height = 1.9, fronds = 13, stem = .2, spread = 1.4, wall = 2, pot = .5, seed = 1797, finish = 'brass', detail = 'full' } = options
  for (const [key, value] of Object.entries({ height, fronds, stem, spread, wall, pot })) {
    const [low, high] = limits[key]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`${key} must be between ${low} and ${high}`)
  }
  if (!Number.isInteger(fronds)) throw RangeError('fronds must be a whole number')
  if (!Number.isInteger(seed) || seed < 0 || seed > 65535) throw RangeError('seed must be a whole number between 0 and 65535')
  if (!Object.hasOwn(TIERS, detail)) throw RangeError('detail must be full or light')
  const radius = pot / 2, soil = SOIL_AT * radius, grown = height - soil, light = detail === 'light'
  if (height < 1.6 * POT_HEIGHT * radius) throw RangeError('height must be at least 1.6 times the height of the pot')
  if (wall < radius) throw RangeError('wall must be at least half the pot')

  const brass = material(finish)
  const vessel = new Mesh(potGeometry(radius, light), brass)

  // The crown sets the height. Its size and its room depend on each other, so close in on both.
  let size = grown / 1.75, plant
  for (let i = 0; i < 6; i++) {
    const base = stem ? stemGeometry(stem * grown / size, seed, light) : null
    const grow = out => { crown(out, { fronds, foot: base?.foot ?? { bare: true }, spread: spread / size, wall: wall / size, seed }, TIERS[detail]); return out }
    base?.geometry.computeBoundingBox()
    const next = grown / max(grow(measuring()).top, base?.geometry.boundingBox.max.y ?? 0)
    const found = abs(next / size - 1) < .002 || i === 5
    if (found) plant = base ? mergeGeometries([base.geometry, grow(growing()).geometry()]) : grow(growing()).geometry()
    size = next
    if (found) break
  }
  plant.scale(size, size, size)
  const { sway } = plant.attributes
  for (let i = 0; i < sway.count; i++) sway.setX(i, sway.getX(i) * size)

  const wind = { time: { value: 0 }, strength: { value: 0 } }
  const leaves = swaying(new MeshStandardMaterial({ name: 'Palm leaves', vertexColors: true, roughness: .58, side: DoubleSide }), wind)
  const crownMesh = new Mesh(plant, leaves), earth = new Mesh(soilGeometry(SOIL_WIDE * radius, seed, light), new MeshStandardMaterial({ name: 'Soil', vertexColors: true, roughness: 1 }))
  const root = new Group()
  for (const [mesh, name] of [[vessel, 'Pot'], [earth, 'Soil'], [crownMesh, 'Plant']]) { mesh.name = name; root.add(mesh) }
  crownMesh.position.y = earth.position.y = soil
  root.name = 'Palm'
  /** Moves the leaves. time in seconds. strength 1 is a slow draught indoors and 0 stands still. */
  const move = (time, strength = 1) => { wind.time.value = time; wind.strength.value = strength }
  return { root, wind, sway: move }
}
