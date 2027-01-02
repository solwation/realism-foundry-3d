import { Float32BufferAttribute } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chalkStrokes, chalkText, flatten } from './chalk-hand.js'
import { HALF, TAU, clamp, domed, ends, even, lerp, mix, mottle, path, poly, shade, skin, smooth, sweep, tone, v } from './surface.js'

// One piece of each food, in metres and lying as it would on a table: +Y up, its front toward +Z
// and its middle near the origin. Colours are in the vertices, so a bowlful can be one draw call.
const { abs, cos, exp, hypot, max, min, sin, sqrt } = Math

/** Notes where each vertex of a body is on its skin while it is painted: along it, and around it from underneath, the same up
 * both sides, so that a tiled map has no seam. `tile` in metres. Full detail alone has it. */
function mapped({ line, size, paint, ...rest }, tile, start = 0) {
  const uv = [], a = v(), b = v(), girth = size(.5, 0)[0]
  let long = 0
  for (let k = 0; k < 16; k++) long += line(a, k / 16).distanceTo(line(b, (k + 1) / 16))
  const g = sweep({ line, size, ...rest, paint: (t, a, p, n) => {
    const from = abs(((a + HALF) % TAU + TAU + Math.PI) % TAU - Math.PI)
    uv.push(start + t * long / tile, from * girth / tile)
    return paint(t, a, p, n)
  } })
  return g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
}

// ---- Crisps ----

const CRISP = { middle: tone(0xc88a08), pale: tone(0xf0cd52), edge: tone(0xa65a10), burnt: tone(0x6a2b05) }
const SALT = tone(0xfff9e9)
/** A thin fried slice, curled across a slanting axis and blistered by steam. */
function crisp(random, light, _index, { packing } = {}) {
  const radius = lerp(.014, .021, random()), long = lerp(1, 1.31, random())
  const [f, g, h, m] = Array.from({ length: 4 }, () => TAU * random())
  const curl = lerp(12, 28, random()), sag = lerp(-14, 4, random()), wave = lerp(.0005, .0016, random())
  const dark = random() ** 2, bend = random() < .4 ? -1 : 1
  // A potato's outline is round. Every third slice folded while it was soft.
  const rim = a => radius * (1 + .07 * cos(2 * a + f) + .04 * cos(3 * a + g) + .018 * cos(5 * a + h))
  const fold = random() < .35 ? lerp(.25, .6, random()) : 0, crease = lerp(-.3, .3, random()) * radius
  function on(p, r, a) {
    const x = r * long * rim(a) * cos(a), z = -r * rim(a) * sin(a)
    const u = x * cos(h) - z * sin(h), w = z * cos(h) + x * sin(h)
    const curlUp = curl * u * u * (1 + .4 * u / radius) + sag * w * w
    return p.set(x, bend * (curlUp + fold * (hypot(u - crease, .0035) - hypot(crease, .0035))) + wave * r * r * (cos(4 * a + m) + .5 * cos(7 * a + f)), z)
  }
  const paint = (t, a, p) => {
    const r = min(1, hypot(p.x / long, p.z) / rim(a)), spot = mottle(p.x + 1 + g, p.z + 1, .003)
    const rough = mottle(p.x + 2, p.z + 2 + h, .007)
    let c = mix(CRISP.middle, CRISP.pale, smooth(.34, .8, .45 * spot + .65 * rough - .16 * dark))
    c = mix(c, CRISP.edge, clamp(smooth(.8, 1.02, r + .3 * (rough - .5)) * lerp(.35, .8, dark) + .4 * dark * smooth(.54, .88, rough)))
    // It browns in a few places along the edge.
    return mix(c, CRISP.burnt, lerp(.3, .9, dark) * smooth(.8, 1, r) * smooth(.56, .8, rough))
  }
  // A few extra samples for contact keep the curled tips out of the next slice.
  if (light) return skin(on, packing ? [0, .4, .75, 1] : [0, .66, 1], packing ? 22 : 11, paint)
  const rows = [0, .09, .18, .27, .35, .42, .47, .49, .5, .51, .55, .62, .72, .85, 1]
  const slice = skin((p, t, a) => {
    const r = clamp(1 - abs(2 * t - 1)), side = t < .5 ? 1 : -1
    on(p, r, a)
    const bubble = smooth(.44, .84, mottle(p.x + f, p.z, .0045))
    p.y += side * (.00042 + .00034 * bubble) * sqrt(max(0, 1 - r ** 16))
    return p
  }, rows, 36, paint)
  // Place crystals at actual vertices, clear of the thin rim.
  const parts = [slice], pos = slice.attributes.position, normal = slice.attributes.normal
  for (let k = 0; k < 6; k++) {
    const i = 1 + Math.floor(180 * random()), s = lerp(.00024, .00052, random())
    const at = v().fromBufferAttribute(pos, i).addScaledVector(v().fromBufferAttribute(normal, i), .3 * s)
    const grain = skin((p, t, a) => p.set(s * sin(t * Math.PI) * cos(a), .7 * s * cos(t * Math.PI),
      -s * sin(t * Math.PI) * sin(a)).add(at), [0, .5, 1], 4, () => SALT)
    parts.push(grain)
  }
  const shape = mergeGeometries(parts), p = shape.attributes.position
  const uv = new Float32BufferAttribute(new Float32Array(p.count * 2), 2)
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / .025 + f, -p.getZ(i) / .025 + g)
  return shape.setAttribute('uv', uv)
}

// ---- Nuts ----

const NUT = {
  almond: [tone(0xa5623a), tone(0x6b3519)], hazelnut: [tone(0x9c5a2c), tone(0x5d2f16)], cashew: [tone(0xebc383), tone(0xc27f35)], peanut: [tone(0xe6bb72), tone(0xb97a33)],
  cap: tone(0xdcc19a), flesh: tone(0xf0dcb4), bare: tone(0xd6a770)
}
const KINDS = ['almond', 'peanut', 'hazelnut', 'cashew']
// How a dent along a nut looks across it, 1 in its middle. Angles go round from the nut's side.
const dent = (a, at, wide) => exp(-((sin((a - at) / 2) / wide) ** 2))
// Round at the start and pointed at the end, 1 at its widest.
const tear = t => (t ** .5 * (1 - t) ** .74) / .4333
/** Half width and half height along each nut, in metres, and how far its middle line bends. */
const NUTS = {
  almond: { length: .0235, size: t => [.0062 * tear(t), .0041 * tear(t) ** .9], rows: [0, .05, .16, .32, .5, .68, .83, .94, 1], light: [0, .12, .55, 1], sides: [16, 6] },
  // A globe drawn out to a low point, flat where it sat in its cup.
  hazelnut: { length: .0147, size: t => { const r = sqrt(max(0, 1 - abs(2 * t - 1) ** (t < .5 ? 2.5 : 1.75))); return [.0065 * r, .0063 * r] }, rows: [0, .04, .14, .3, .5, .7, .86, .96, 1], light: [0, .18, .7, 1], sides: [16, 6] },
  peanut: { length: .0168, size: t => { const r = ends(t, .42, .5) * lerp(1, .9, t); return [.005 * r, .0047 * r] }, rows: [0, .05, .17, .34, .55, .75, .9, .97, 1], light: [0, .2, .76, 1], sides: [12, 5] },
  // Curled like a kidney, thick at one end and drawn in at the other.
  cashew: { length: .0288, bend: 2.3, size: t => { const r = ends(t, .2, .3) * lerp(1.12, .8, smooth(.1, .95, t)); return [.0055 * r, .0047 * r] }, rows: [0, .025, .08, .17, .28, .4, .52, .64, .76, .87, .95, 1], light: [0, .1, .34, .66, .93, 1], sides: [14, 5] }
}
/** An almond, peanut, hazelnut or cashew, split in two now and then. In full detail its skin is mapped and it may carry salt. */
function nut(random, light, i) {
  const kind = KINDS[i % 4], [fresh, dark] = NUT[kind], { length, bend = 0, size, rows, light: few, sides } = NUTS[kind]
  const k = lerp(1, 1.16, random()), turn = TAU * random(), warm = lerp(.84, 1.1, random()), roast = random(), bare = random()
  // Peanuts and cashews come apart along their seam, each half a little hollow.
  const half = random() < ({ peanut: .35, cashew: .12 }[kind] ?? 0), R = bend && length / bend
  const lump = (t, a) => mottle(t * .03 + turn, (1 + cos(a)) * .006 + i, .005) - .5
  const body = {
    line: (p, t) => bend ? p.set(R * sin(bend * (t - .5)), 0, R * (cos(bend * (t - .5)) - .75)) : p.set(length * (t - .5), 0, 0),
    size: (t, a) => {
      // Few sides would take from its girth.
      let r = light ? 1.08 : 1 + .09 * lump(t, a)
      if (!light) {
        if (kind === 'almond') r += .03 * cos(5 * a + turn) * sin(Math.PI * t)
        // Two halves meet along both sides, deepest in the hollow of a cashew.
        else if (kind === 'peanut') r -= .1 * (dent(a, 0, .1) + dent(a, Math.PI, .1))
        else if (kind === 'cashew') r -= .24 * dent(a, Math.PI, .16) * smooth(0, .15, t) * smooth(1, .8, t) + .05 * dent(a, 0, .1)
      }
      const [w, h] = size(t)
      return [w * k * r, h * k * r * (half && sin(a) < 0 ? light ? .1 : -.16 : 1)]
    },
    rows: light ? few : rows, sides: sides[+light],
    paint: (t, a, p, n) => {
      const spot = mottle(p.x + i * .07 + 1, p.z + .5 * p.y + turn, .0045), streak = kind === 'almond' ? .5 + .5 * cos(5 * a + turn + 2 * t) : 0
      let c = mix(fresh, dark, clamp(.3 * streak + .55 * spot + .5 * roast - .15 + .4 * (1 - ends(t, .22))))
      if (kind === 'hazelnut') {
        c = mix(c, NUT.cap, smooth(.19, .1, t))
        // Roasted skin comes off in flakes, from a few to nearly all of it.
        const skin = smooth(-.04, .04, mottle(p.x + 3 + turn, p.z + 1.3 * p.y + i, .0075) - lerp(.05, .8, bare))
        c = mix(mix(NUT.flesh, NUT.bare, .25 + .6 * spot), c, skin)
      }
      if (kind === 'cashew') c = mix(c, dark, .5 * dent(a, Math.PI, .25))
      if (half && sin(a) < -.2) c = mix(mix(c, NUT.flesh, .5), dark, .3 * smooth(-.5, -1, sin(a)))
      return shade(c, warm)
    }
  }
  if (light) return rolled(sweep(body), half)
  // The map has three bands: a furrowed skin, a thin streaked one and a roasted kernel.
  const g = mapped(body, .03, turn), { uv, position, normal } = g.attributes, widest = max(...uv.array.filter((_, j) => j % 2)), from = { almond: .03, hazelnut: .36 }[kind] ?? .7
  for (let j = 0; j < uv.count; j++) uv.setY(j, from + .27 * uv.getY(j) / widest)
  const parts = [g]
  for (let n = kind === 'hazelnut' ? 0 : Math.floor(3 + 5 * random()); n > 0; n--) {
    const j = Math.floor(position.count * random()), s = lerp(.00024, .0006, random() ** 2), spin = TAU * random()
    const at = v().fromBufferAttribute(position, j).addScaledVector(v().fromBufferAttribute(normal, j), .25 * s)
    const grain = skin((p, t, a) => p.set(s * sin(t * Math.PI) * cos(spin - a), .8 * s * cos(t * Math.PI), s * sin(t * Math.PI) * sin(spin - a)).add(at), [0, .5, 1], 4, () => SALT)
    parts.push(grain.setAttribute('uv', new Float32BufferAttribute(Array(grain.attributes.position.count).fill([.5, .84]).flat(), 2)))
  }
  return rolled(mergeGeometries(parts), half)
}
// A half lies on its back as often as on its face.
const rolled = (g, half) => half ? g.rotateX(Math.PI) : g

// ---- Bread ----

const CRUST = { top: tone(0x74300d), dark: tone(0x431806), side: tone(0xa8541a), under: tone(0xc08140), split: tone(0xe4c083), torn: tone(0xbd8142), salt: tone(0xf6f2e8) }
const ARM = .037, BELLY = .098
// Half a pretzel one unit wide, x to its side, y up in the picture and z out of it.
const half = [[0, -.33, 0], [.2, -.31, 0], [.4, -.18, 0], [.475, .02, 0], [.42, .22, 0], [.27, .315, 0], [.13, .26, .015]]
const TWIST = { from: .17, to: -.075, off: ARM * 1.16, z: .06 }
/** The middle of a thin peg that a pretzel hangs on, under its twist, from its own middle and as a share of its width. */
export const pegOf = -.109
/** A pretzel 100 mm wide: a thick belly that split in the oven, and thin arms twisted round each other. */
function pretzel(random, light) {
  const wide = .1
  const twist = [0, .25, .5, .75, 1].map(t => [TWIST.off * cos(TAU * t), lerp(TWIST.from, TWIST.to, t), TWIST.z + TWIST.off * sin(TAU * t)])
  const right = [...half, ...twist, [.115, -.17, .085], [.2, -.255, .098], [.245, -.31, .07]]
  // The other arm is half a turn on around the same twist.
  const other = twist.map(([x, y, z]) => [-x, y, 2 * TWIST.z - z])
  const left = [...half.map(([x, y, z]) => [-x, y, z]), ...other, [-.115, -.17, .085], [-.2, -.255, .098], [-.245, -.31, .07]]
  const line = path([...left.toReversed(), ...right.slice(1)].map(([x, y, z]) => [x * wide, y * wide, z * wide])), turn = TAU * random()
  const thick = t => { const s = abs(2 * t - 1); return lerp(ARM, BELLY, smooth(.62, 0, s) ** 1.25) }
  // Out from the picture is 1 at the front. The cut runs along the belly, below its middle.
  const torn = (t, a) => light ? 0 : mottle(t * .3 + turn + 5, a * .006 + 5, .0035) - .5
  const cut = (t, a) => smooth(light ? .14 : .135 + .03 * torn(t, a), .06, abs(t - .5)) * smooth(light ? 1.1 : .5 + .3 * torn(t, a), light ? .3 : .34 + .25 * torn(t, a), 2 * abs(sin((a - 1.02) / 2)))
  // The crumb that came out of the cut is rough and stands above the crust, which curls up at its edge.
  const crumb = (t, a) => mottle(t * .34 + turn + 9, a * .008 + 9, .0019), lip = k => 4 * k * (1 - k)
  const matt = [], body = {
    line, up: v(0, 0, 1),
    size: (t, a) => {
      const k = cut(t, a), r = thick(t) * wide * ends(t, .022) * (light ? 1 + .035 * k : 1 + .035 * (mottle(t * .3 + turn, a * .004, .008) - .5) + k * (.02 + .07 * (crumb(t, a) - .35)) + .022 * lip(k)), flat = lerp(1, .86, smooth(.6, .2, abs(2 * t - 1)))
      return [r, r * flat]
    },
    rows: light ? even(44) : even(170), sides: light ? 6 : 24,
    paint: (t, a, p, n) => {
      const spot = mottle(p.x + 1, p.y + 1, .009), fine = light ? .5 : mottle(p.x + 4, p.y + 4 + turn, .0024), k = cut(t, a)
      // The thin arms brown first.
      const baked = smooth(-.15, .75, n.z + .6 * (spot - .5) + .25 * (fine - .5)), c = mix(mix(CRUST.under, CRUST.side, smooth(-.8, -.1, n.z)), mix(CRUST.top, CRUST.dark, light ? .2 : .75 * smooth(.45, .85, .6 * spot + .4 * fine) * smooth(.25, .7, abs(2 * t - 1))), baked)
      if (!light) matt.push(clamp(.1 + .3 * smooth(.35, .8, fine) + .35 * smooth(.2, -.5, n.z) + k, .04, .96), .5)
      return light ? mix(c, CRUST.split, k * .88) : mix(mix(c, CRUST.torn, smooth(0, .45, k)), CRUST.split, smooth(.4, .85, k) * smooth(.1, .62, crumb(t, a)))
    }
  }
  const g = light ? sweep(body) : mapped(body, .03, turn).setAttribute('uv1', new Float32BufferAttribute(matt, 2))
  // Coarse salt, held by the crust on the front and thickest on the arms.
  const parts = [g], { position, normal } = g.attributes, grains = light ? 20 : 58
  for (let k = 0, tries = 0; k < grains && tries < 2000; tries++) {
    const j = Math.floor(position.count * random())
    if (normal.getZ(j) < .45 || g.attributes.color.getZ(j) > .1) continue
    // None where it hangs on its peg.
    if (!light && hypot(position.getX(j), position.getY(j) - pegOf * wide) < .006) continue
    // Mostly small ones, a few coarse, pressed into the crust.
    const r = wide * (light ? lerp(.009, .017, random()) : lerp(.0045, .0185, random() ** 1.9)), out = r * (light ? .45 : .3)
    parts.push(crystal(r, random, light).translate(position.getX(j) + normal.getX(j) * out, position.getY(j) + normal.getY(j) * out, position.getZ(j) + normal.getZ(j) * out))
    k++
  }
  const all = mergeGeometries(parts)
  all.computeBoundingBox()
  return all.translate(0, 0, -all.boundingBox.min.z).rotateX(-HALF)
}

// A grain of salt, broken off uneven. The light one has three sides.
function crystal(r, random, light) {
  const spin = TAU * random(), lean = random()
  if (light) return skin((p, t, a) => p.set(r * (1 - t) * cos(spin - a), r * (1 - t) * sin(spin - a), r * (1.5 * t - .5)), [0, 1], 3, () => CRUST.salt)
  const wide = lerp(.65, 1.25, random()), high = lerp(.5, 1, random()), skew = lerp(-.5, .5, random()), corners = Array.from({ length: 10 }, () => lerp(.6, 1.15, random())), axis = v(random() - .5, random() - .5, random() - .5).normalize(), clear = lerp(.82, 1, random())
  const g = skin((p, t, a) => {
    const end = t === 0 || t === 1, k = end ? 0 : r * corners[(t < .5 ? 0 : 5) + Math.round(a / TAU * 5 + 5) % 5]
    return p.set(wide * k * cos(spin - a) + skew * r * (t - .5), k * sin(spin - a), high * r * (1.7 * clamp(t, .12, .88) - .85)).applyAxisAngle(axis, 3 * lean)
  }, [0, .15, .85, 1], 5, () => shade(CRUST.salt, clear))
  const { count } = g.attributes.position
  return g.setAttribute('uv', new Float32BufferAttribute(new Float32Array(2 * count), 2)).setAttribute('uv1', new Float32BufferAttribute(Array(count).fill([.5, .5]).flat(), 2))
}

const BUN = { crown: tone(0x9c430e), burnt: tone(0x6d260a), side: tone(0xdc9420), fold: tone(0xf0bd45), raisin: tone(0x1d0f0c) }
/** A saffron bun: an S of risen dough rolled up at both ends, brown where it stands highest, with a raisin sunk into each roll. */
function bun(random, light) {
  const wide = .0185, thick = .0118, k = lerp(.95, 1.05, random()), turn = TAU * random(), baked = lerp(-.12, .16, random())
  // Each roll is its own: how far in it goes, and how high its middle has risen.
  const arm = () => {
    const curl = lerp(2.2, 2.55, random()), rise = lerp(.002, .005, random())
    return Array.from({ length: 14 }, (_, i) => {
      const s = (i + 1) / 14, a = Math.PI * (1 - curl * s), r = wide * (1 - .93 * s)
      return [wide + r * cos(a), rise * s * s, r * sin(a) * 1.04]
    })
  }
  const right = arm(), left = arm(), middle = list => [list.at(-1)[0] - .0004, list.at(-1)[1] + thick * .66, list.at(-1)[2]]
  const line = path([...left.map(([x, y, z]) => [-x, y, -z]).toReversed(), [0, 0, 0], ...right]), matt = []
  const body = {
    line, up: v(0, 1, 0),
    size: (t, a) => {
      const r = thick * lerp(.74, 1.02, sin(Math.PI * t) ** .7) * ends(t, .05), lump = light ? 0 : .11 * (mottle(t * .2 + turn, (1 + cos(a)) * .008, .012) - .5)
      // It sits flat on the tray, and has risen more in height than in width.
      return [r * (1 + lump), r * (sin(a) < 0 ? .62 : 1.08) * (1 + lump)]
    },
    // The few rows lie closer in the rolls, where the line turns most.
    rows: light ? even(16).map(t => lerp(t, (1 - cos(Math.PI * t)) / 2, .62)) : even(78), sides: light ? 5 : 16,
    paint: (t, a, p, n) => {
      const spot = mottle(p.x + 1 + turn, p.z + 1, .013) - .5, fine = mottle(p.x + 4 + turn, p.z + 4, .0032) - .5, high = p.y / thick
      const brown = smooth(.5, 1.02, .8 * n.y + .3 * high + .45 * spot + baked), c = mix(BUN.fold, BUN.side, smooth(-.35, .45, n.y + .3 * fine))
      matt.push(clamp(.78 - .74 * brown + .3 * fine, .04, .96), .5)
      return mix(mix(c, BUN.crown, .94 * brown), BUN.burnt, .7 * smooth(.72, 1, brown) * smooth(-.1, .35, spot + .5 * fine + baked))
    }
  }
  const dough = light ? sweep(body) : mapped(body, .03, turn).setAttribute('uv1', new Float32BufferAttribute(matt, 2))
  const raisins = [right, left].map((list, i) => {
    const [x, y, z] = middle(list), s = i ? -1 : 1, way = TAU * random(), lean = lerp(-.25, .25, random())
    const raisin = sweep({
      line: (p, t) => { const d = .0092 * (t - .5); return p.set(s * x + d * cos(way), y + d * lean, s * z + d * sin(way)) },
      size: (t, a) => [.0034, .0027].map(r => r * sqrt(max(0, 1 - (2 * t - 1) ** 2)) * (light ? 1 : 1 + .14 * cos(4 * a + 7 * t + turn))),
      rows: light ? [0, .5, 1] : domed(7), sides: light ? 4 : 12, paint: () => BUN.raisin
    })
    // Few sides leave a gap in the roll, so a knob of dough fills it.
    if (light) return mergeGeometries([raisin, skin((p, t, a) => p.set(s * x + .009 * (1 - t) * cos(a), y - .0085 * (1 - t), s * z + .009 * (1 - t) * sin(a)), [0, 1], 5, () => mix(BUN.side, BUN.fold, .3))])
    const { count } = raisin.attributes.position
    return raisin.setAttribute('uv', new Float32BufferAttribute(new Float32Array(2 * count), 2)).setAttribute('uv1', new Float32BufferAttribute(Array(count).fill([.35, .5]).flat(), 2))
  })
  return mergeGeometries([dough, ...raisins]).rotateY(turn).scale(k, k, k)
}

// ---- Gingerbread ----

const CAKE = { face: tone(0x74401d), pale: tone(0x8a5028), edge: tone(0x4c260f), hole: tone(0x2a140a), sugar: tone(0xf8f3e8), petal: tone(0xd23a4a), heart: tone(0xf0b52e), leaf: tone(0x4f8a3a) }
// A written hand for icing: small letters in the chalk hand's notation, two units further up the page.
const SMALL = {
  a: '~35 36 06 02 32 35|36 33 42', b: '08 02|~05 36 42 02 02', c: '~35 26 06 02 32 33', d: '~35 36 06 02 32 35|38 33 42', e: '~04 34 36 06 02 32 33',
  f: '~38 18 16 12|05 25', g: '~35 36 06 02 32 35|~36 31 20 00 01', h: '08 02|~05 26 35 32', i: '05 02|07 07', j: '~15 11 00|17 17', k: '08 02|25 03|13 32', l: '~08 03 12 22',
  m: '05 02|~05 16 24 22|~24 36 44 42', n: '05 02|~05 26 35 32', o: '~26 06 02 32 36 26', p: '06 00|~05 36 42 02 02', q: '~35 36 06 02 32 35|36 30 41', r: '06 02|~04 16 26 25',
  s: '~35 26 06 04 34 32 02 03', t: '~18 13 12 32|06 26', u: '~06 03 02 32 35|36 32', v: '06 12 26', w: '06 12 24 32 46', x: '06 32|36 02', y: '~06 03 13 35|~36 31 20 00', z: '06 36 02 32'
}
const stroke = run => { const round = run[0] === '~'; return { round, points: (round ? run.slice(1) : run).split(' ').map(p => [+p[0], +p[1] - 2]) } }

/** A word as it would be piped: capitals and signs from the chalk hand, small letters of its own. */
export const icingText = text => [...text.normalize('NFC')].filter(c => c === ' ' || chalkText(c)).join('').replace(/ +/g, ' ').trim()
function icing(text) {
  const strokes = []
  let x = 0, middle = 0
  for (const c of text.normalize('NFD')) {
    if (c === ' ') { x += 2; continue }
    const mark = /\p{M}/u.test(c), own = mark ? chalkStrokes('I' + c).strokes[0].slice(1) : SMALL[c]?.split('|').map(stroke) ?? chalkStrokes(chalkText(c)).strokes.flat()
    const width = max(0, ...own.flatMap(s => s.points.map(p => p[0])))
    // Dots and rings sit over the middle of their letter, lower over a small one.
    for (const s of own) strokes.push({ round: s.round, points: s.points.map(p => mark ? [p[0] + middle.x, p[1] + middle.y] : [p[0] + x, p[1]]) })
    if (mark) continue
    middle = { x: x + width / 2, y: SMALL[c] ? -1.6 : 0 }
    x += width + 1.25
  }
  return { strokes, width: x - 1.25 }
}

const outline = a => [(16 * sin(a) ** 3) / 32, (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a) + 2.5) / 32]
/** The heart's holes for its ribbon, from its middle, and its face over its back, as shares of its width. */
export const HEART = { hole: [.27, .27], face: .1, foot: .453125 }
// The outline from a line around the middle to the far edge.
function heart(random, light, i, { word = 'Prost', wide = .2 } = {}) {
  const parts = [], turn = 9 * random(), face = HEART.face
  // From the middle of the face, over a risen shoulder and down to the flat back.
  const rows = light ? [[0, face], [.88, face], [.975, .078], [1, .035], [.97, 0]] : [...[0, .1, .2, .3, .4, .5, .6, .7, .8].map(r => [r, face]), [.88, .0985], [.94, .092], [.975, .078], [.995, .055], [1, .035], [.99, .012], [.965, 0], [0, 0]]
  const last = rows.length - 1
  parts.push(skin((p, t, a) => {
    const x = clamp(t) * last, k = min(last - 1, Math.floor(x)), r = lerp(rows[k][0], rows[k + 1][0], x - k), z = lerp(rows[k][1], rows[k + 1][1], x - k), [u, w] = outline(-a)
    return p.set(u * r, w * r, z + (light || t > .5 ? 0 : .0014 * (mottle(u * r + 3 + turn, w * r + 3, .09) - .5)))
  }, even(last), light ? 32 : 96, (t, a, p, n) => {
    const r = p.z > .001 ? rows[Math.round(t * last)][0] : 1
    const c = mix(mix(CAKE.face, CAKE.pale, mottle(p.x + 5 + turn, p.y + 5, .07)), CAKE.edge, clamp(smooth(.8, 1, r) * .8 + .35 * smooth(.6, .8, mottle(p.x + 7, p.y + 7 + turn, .02))))
    return n.z < -.5 ? CAKE.edge : c
  }))
  const up = v(0, 0, 1)
  // Icing out of a bag: round on top, flat where it lies, with blunt ends.
  function pipe(line, r, rows, sides, colour = CAKE.sugar, closed = false) {
    // Three sides stand on a flat one and are a little wider for it.
    const three = sides === 3, k = three ? 1.25 : 1
    parts.push(sweep({ line, up, rows: even(rows), sides, spin: three ? HALF : 0, paint: (t, a, p, n) => shade(colour, lerp(.8, 1, smooth(-.3, .5, n.z))),
      size: t => { const s = k * r * (closed || light ? 1 : max(.35, ends(t, min(.5, r / line.long)))); return [s, s * .92] } }))
  }
  // The edge keeps its distance to the outline and waves in and out.
  const waves = light ? 16 : 30, around = Array.from({ length: 721 }, (_, k) => outline(TAU * k / 720)), far = [0]
  for (let k = 1; k <= 720; k++) far.push(far[k - 1] + hypot(around[k][0] - around[k - 1][0], around[k][1] - around[k - 1][1]))
  const edge = []
  let tip = false
  for (let i = 0, k = 1, n = waves * (light ? 2 : 6); i < n; i++) {
    while (far[k] < far[720] * i / n) k++
    const [x, y] = around[k], [a, b] = [around[(k + 716) % 720], around[(k + 4) % 720]], l = hypot(b[0] - a[0], b[1] - a[1]), d = .066 - (light ? .019 : .013) * cos(TAU * waves * i / n)
    const q = [x - d * (a[1] - b[1]) / l, y - d * (b[0] - a[0]) / l, face + .004]
    // Not across the middle, where both sides meet.
    if (i && q[0] * x < .004 * abs(x)) continue
    if (x < 0 && !tip) tip = edge.push([0, -.338, face + .004])
    edge.push(i ? q : [0, y - .062, face + .004])
  }
  pipe(light ? poly([...edge, edge[0]]) : path(edge, true), .0135, light ? edge.length : waves * 12, light ? 3 : 9, CAKE.sugar, true)

  const { strokes, width } = icing(word)
  if (strokes.length) {
    const scale = min(.64 / max(1, width), .046), tall = 6 * scale
    for (const s of strokes) {
      const points = flatten(s, light ? 2 : 6).map(([x, y]) => { const u = (x - width / 2) * scale; return [u, y * scale - tall / 3 + .03 + .03 * cos(2.4 * u), face + .006] })
      // A dot is a very short line.
      if (points.length === 2 && points[0][0] === points[1][0] && points[0][1] === points[1][1]) points[1][1] += .006
      const line = light ? poly(points) : path(points), r = clamp(scale * .42, .006, .0165)
      pipe(line, r, light ? points.length - 1 : max(8, Math.round(line.long / .006)), light ? 3 : 8)
    }
  }
  // An iced flower with two leaves under the word, and dots beside it.
  const drop = (x, y, r, colour, flat = .6, angle = 0, long = 1) => parts.push(skin((p, t, a) => {
    const b = HALF * (1 - t), w = t >= 1 ? r * long : 0, q = r * cos(b)
    p.set((w || q * long) * cos(a), (t >= 1 ? r : q) * sin(a), t >= 1 ? 0 : flat * r * sin(b))
    if (t <= 0) p.set(0, 0, flat * r)
    return p.applyAxisAngle(up, angle).add(v(x, y, face - .002))
  }, light ? [0, 1] : [0, .25, .5, .75, 1], light ? 6 : 14, (t, a, p, n) => shade(colour, lerp(.78, 1, smooth(0, .7, n.z)))))
  for (const s of [-1, 1]) {
    drop(s * .078, -.176, .013, CAKE.leaf, .7, s * .5, 2.3)
    if (!light) for (const [x, y, r] of [[.142, -.142, .0085], [.178, -.108, .0065]]) drop(s * x, y, r, CAKE.sugar, .8)
  }
  for (let k = 0; k < 5; k++) drop(.031 * sin(TAU * k / 5), -.19 + .031 * cos(TAU * k / 5), .02, CAKE.petal)
  drop(0, -.19, .0135, CAKE.heart, 1.5)
  // The holes for the ribbon, edged with icing.
  for (const s of [-1, 1]) {
    const [x, y] = HEART.hole
    parts.push(skin((p, t, a) => p.set(s * x + .026 * t * cos(a), y + .026 * t * sin(a), face + .003), [0, 1], light ? 6 : 16, () => CAKE.hole))
    const ring = (p, t) => p.set(s * x + .028 * cos(TAU * t), y + .028 * sin(TAU * t), face + .003)
    pipe(Object.assign(ring, { long: .176 }), .0085, light ? 6 : 28, light ? 3 : 8, CAKE.sugar, true)
  }
  return mergeGeometries(parts).scale(wide, wide, wide).rotateX(-HALF)
}

/** The ribbon of a hanging heart: through both holes, across its back and up to one point. The heart's foot is at Y = 0. */
export function ribbon(wide, light, colour) {
  const [x, y] = HEART.hole, base = tone(colour), top = 1.42
  const side = [[0, .28, -.022], [.12, .275, -.022], [.235, .272, -.018], [x, .27, .03], [.268, .285, .122], [.25, .34, .128], [.2, .48, .1], [.09, .74, .055], [.012, .93, .04]]
  const points = [...side.map(([a, b, c]) => [-a, b, c]).toReversed().slice(0, -1), ...side]
  const line = path(points.map(([a, b, c]) => [a, b + HEART.foot, c]))
  const g = skin((p, t, a) => {
    const at = line(v(), t), way = line(v(), min(1, t + 1e-3)).sub(line(v(), max(0, t - 1e-3))).normalize()
    // It lies flat on the cake and turns on edge toward the nail.
    const out = v(0, .05, 1).addScaledVector(way, -way.z).normalize(), across = v().crossVectors(way, out).normalize()
    // Its corners lie on the flat sides, which keeps those flat.
    const b = a + HALF / 2 + .03 * cos(2 * a), c = cos(b), s = sin(b), box = 1 / max(abs(c), abs(s)), middle = smooth(.1, 0, abs(t - .5))
    return p.copy(at).addScaledVector(across, .034 * clamp(c * box, -1, 1) * lerp(1, .8, middle)).addScaledVector(out, .0016 * clamp(s * box, -1, 1))
  }, light ? [0, .16, .27, .325, .36, .42, .58, .64, .675, .73, .84, 1] : even(90), 4, (t, a, p, n) => shade(base, lerp(.62, 1.05, smooth(-.2, .8, n.z))))
  return g.scale(wide, wide, wide)
}

// ---- Crayfish ----

const SHELL = { red: tone(0x7a0d02), orange: tone(0xae2803), dark: tone(0x3a0602), maroon: tone(0x600b02), pale: tone(0xc4500f), cream: tone(0xecbc7c), tip: tone(0x4a0e08), eye: tone(0x0c0806) }
/** A boiled crayfish: carapace with its groove and beak, a tail curled under with its fan, two claws, eight legs and feelers. No two have the same colour, size or bend. */
function crayfish(random, light) {
  const parts = [], thin = [], turn = 40 * random(), open = lerp(.12, .4, random())
  const ripe = random() ** 1.3, grown = lerp(.88, 1.08, random()), curled = lerp(1.55, 2.5, random()), strong = random() < .5 ? -1 : 1
  const top = mix(SHELL.red, SHELL.orange, ripe), deep = mix(SHELL.dark, SHELL.maroon, ripe)
  // Dark and blotched on the back, lighter down the sides and cream underneath, with pale specks.
  const paint = (t, a, p, n) => {
    const spot = mottle(p.x + 1 + turn, p.z + p.y + 1, .0035), speck = light ? 0 : mottle(p.x + 2, p.z - p.y + 2 + turn, .0011)
    const back = mix(top, deep, lerp(1, .45, ripe) * smooth(0, .8, n.y + .5 * (spot - .5)) * smooth(.1, .62, spot))
    const side = mix(SHELL.cream, mix(SHELL.pale, back, smooth(-.65, 0, n.y + .4 * (spot - .5))), smooth(-1, -.5, n.y))
    return mix(side, SHELL.pale, .5 * smooth(.74, .95, speck))
  }
  // Skin shows between the parts of a limb.
  const jointed = (t, a, p, n) => mix(paint(t, a, p, n), SHELL.cream, .8 * smooth(.3, .04, abs(cos(3 * Math.PI * t))))
  const body = (line, size, rows, sides, colour = paint, list = parts, up) => {
    const made = { line, size, rows, sides, paint: colour, up }
    list.push(light ? sweep(made) : mapped(made, .012, turn + list.length * .37))
  }
  // The head is at +X. A groove crosses the shell and a fine seam runs back from it.
  const groove = (t, a) => light ? 0 : .07 * exp(-(((t - .5 - .07 * abs(cos(a))) / .022) ** 2)) + .04 * exp(-((cos(a) / .07) ** 2)) * smooth(.5, .4, t) * (sin(a) > 0)
  body((p, t) => p.set(lerp(-.019, .029, t), .0005 + .001 * t, 0), (t, a) => {
    const r = min(1, sqrt(max(0, 1 - max(0, .16 - t) ** 2 / .0256)) ) * (t < .16 ? .82 + 1.125 * t : 1) * sqrt(max(0, 1 - max(0, (t - .45) / .55) ** 2.1))
    return [.0113 * r * (1 - groove(t, a)), .0105 * r * (1 - groove(t, a)) * (sin(a) < 0 ? .8 : 1)]
  }, light ? [0, .06, .25, .5, .82, 1] : [0, .015, .05, .1, .16, .27, .4, .45, .48, .5, .52, .55, .62, .72, .82, .9, .96, 1], light ? 8 : 18,
  (t, a, p, n) => light ? paint(t, a, p, n) : mix(paint(t, a, p, n), SHELL.dark, clamp(9 * groove(t, a))))
  // The beak between the eyes.
  body((p, t) => p.set(lerp(.022, .0385, t), lerp(.0068, .0078, t), 0), t => [.0036 * (1 - t) ** .8, .0017 * (1 - t) ** .7], light ? [0, 1] : [0, .3, .6, .85, 1], light ? 3 : 8)

  // The tail: six overlapping plates on a line that curls down and under.
  const bend = curled, R = .048 / curled, tail = (p, t) => { const a = bend * t ** 1.15; return p.set(-.0115 - R * sin(a), -.0005 - R * .42 * (1 - cos(a)), 0) }
  const PLATES = 6, plate = t => (t * PLATES) % 1
  // Its back is where cos a is 1.
  body(tail, (t, a) => {
    const r = lerp(.0101, .0062, t) * (t > .985 ? .6 : 1), lip = light ? 0 : .13 * (plate(min(t, .9999)) - .5) * smooth(-.6, -.2, cos(a))
    return [r * (1 + lip) * (cos(a) < 0 ? .62 : .92), r * 1.04 * (1 + lip)]
  }, light ? [0, .16, .34, .52, .76, 1] : Array.from({ length: PLATES * 5 + 1 }, (_, k) => { const f = [0, .08, .4, .75, .97][k % 5]; return min(1, (Math.floor(k / 5) + f) / PLATES) }), light ? 8 : 16,
  (t, a, p, n) => {
    const at = plate(min(t, .9999)), spot = mottle(p.x + 1 + turn, p.z + p.y + 1, .0035), back = smooth(-.35, .35, cos(a) + .3 * (spot - .5))
    const c = mix(SHELL.cream, mix(SHELL.pale, mix(top, deep, light ? .25 : .8 * smooth(.75, .05, at) * smooth(.1, .9, cos(a)) * smooth(.2, .7, spot)), back), smooth(-.9, -.3, cos(a)))
    // The skin under the next plate, and each plate's thin edge.
    return light ? c : mix(c, SHELL.cream, .7 * max(smooth(.82, .96, at), smooth(.07, .0, at)))
  }, parts, v(0, 0, 1))
  const end = tail(v(), 1), before = tail(v(), .985), way = end.clone().sub(before).normalize(), lie = v(0, 0, 1).cross(way).normalize()
  for (const [k, fan] of [0, -.5, .5, -1, 1].entries()) {
    const to = way.clone().applyAxisAngle(lie, .85 * fan), long = lerp(.0135, .0118, abs(fan))
    body((p, t) => p.copy(end).addScaledVector(way, -.002).addScaledVector(lie, -.0004 * k).addScaledVector(to, long * t), t => [.0046 * min(1, .35 + 1.3 * t) * ends(t, .04, .35), .00065 * ends(t, .1)],
      light ? [0, .62, 1] : domed(6), light ? 4 : 10, (t, a, p, n) => mix(mix(top, deep, light ? .2 : .5 * smooth(.3, .8, mottle(p.x + 3, p.z + 3 + turn, .002))), SHELL.pale, smooth(.5, 1, t)), parts, lie)
  }

  for (const s of [-1, 1]) {
    // A claw: a jointed arm, a swollen palm and two hooked fingers.
    const z = lerp(.0195, .0235, random()), x = lerp(.041, .046, random()), aim = -s * lerp(.05, .3, random())
    // One claw is a little larger than the other.
    const big = s === strong ? 1.1 : .96
    const arm = path([[.017, -.003, s * .0075], [.0255, -.0015, s * .0165], [.034, .0005, s * z], [x, .0005, s * z]])
    body(arm, t => { const r = lerp(.002, .0034, t) * (light ? 1 : 1 + .16 * abs(cos(3 * Math.PI * t))) * ends(t, .06); return [r, r] }, light ? [0, .35, .7, 1] : even(15), light ? 4 : 8, light ? paint : jointed)
    const to = v(cos(aim), .02, sin(aim)).normalize(), side = v(-to.z, 0, to.x), foot = v(x - .001, .0005, s * z)
    const along = (d, w, h = 0) => foot.clone().addScaledVector(to, d).addScaledVector(side, w).add(v(0, h, 0)).toArray()
    body(path([along(0, 0), along(.01, 0), along(.0205, 0)]), t => { const r = sin(Math.PI * clamp(.1 + .8 * t ** .85)) ** .8 * ends(t, .12); return [.0068 * big * r, .0043 * big * r] }, light ? [0, .2, .65, 1] : domed(9), light ? 5 : 12,
      (t, a, p, n) => mix(paint(t, a, p, n), SHELL.cream, light ? 0 : .8 * smooth(.14, .02, t)))
    for (const f of [-1, 1]) {
      const wide = f * s < 0 ? open : .1
      const finger = path([along(.016, f * .0031), along(.024, f * (.0042 + .011 * wide)), along(.031, f * (.0034 + .02 * wide)), along(.0365, f * (.0008 + .024 * wide))])
      body(finger, (t, a) => { const r = .0029 * big * (1 - t) ** .55 * ends(t, .12, .001) * (light ? 1 : 1 + .1 * cos(26 * t) * (cos(a) * f > .3)); return [r, r * .9] }, light ? [0, .4, 1] : even(10), light ? 4 : 8,
        (t, a, p, n) => mix(mix(paint(t, a, p, n), SHELL.cream, light ? 0 : .3 * smooth(.3, .9, cos(a) * f)), SHELL.tip, .85 * smooth(.7, .96, t)))
    }
    // Walking legs, folded close.
    for (let k = 0; k < 4; k++) {
      const at = .0125 - .0072 * k, reach = lerp(.0168, .0185, random())
      const leg = path([[at, -.0045, s * .007], [at + .002, .0008, s * (reach - .004)], [at + .0005, -.0045, s * reach], [at - .006 - .002 * random(), -.0082, s * (reach + .0015)]])
      body(leg, t => { const r = lerp(.0014, .0004, t) * (light ? 1 : 1 + .2 * abs(cos(3 * Math.PI * t))) * ends(t, .05); return [r, r] }, light ? [0, .5, 1] : even(9), light ? 3 : 5, light ? paint : jointed)
    }
    body(path([[.0245, .0045, s * .004], [.0285, .0062, s * .0072]]), t => { const r = .0019 * ends(t, .3, .45) * lerp(.7, 1.1, t); return [r, r] }, light ? [0, .6, 1] : domed(7), light ? 4 : 10, t => t > .4 ? SHELL.eye : top)
    // Feelers, long and thin.
    const sway = random()
    body(path([[.0285, .003, s * .0035], [.041, .0125, s * .012], [.05, .0165, s * lerp(.024, .032, sway)], [.047, .0145, s * lerp(.042, .055, sway)]]), t => { const r = lerp(.0009, .00025, t ** .5); return [r, r] }, light ? [0, .3, .65, 1] : even(12), light ? 3 : 4, () => SHELL.dark, thin)
  }
  // What a heap rests on is the body. The feelers bend out of the way.
  const solid = parts.reduce((n, g) => n + g.index.count, 0), all = mergeGeometries([...parts, ...thin])
  all.scale(grown, grown, grown)
  all.userData.solid = solid
  return all
}

export { dillCrown } from './dill.js'

export const shapes = { crisps: crisp, nuts: nut, pretzels: pretzel, heart, buns: bun, crayfish }
