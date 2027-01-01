import { CatmullRomCurve3, Group, Mesh, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { material, steelUV } from './materials.js'
import { grid } from './handle.ts'

const limits = { length: [.09, .35], segments: [16, 128] }
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// Metres. It lies on Y=0 with its bowl up, on the bottom of the bowl and the tip of the handle.
// The bowl is toward -Z and the handle toward +Z, the middle of its length at the origin.
export function spoon(options = {}) {
  const { style = 'tea', length = style === 'bar' ? .29 : .125, finish = 'steel', segments = 48 } = options
  if (!['tea', 'bar'].includes(style)) throw RangeError('Unknown spoon style')
  const bar = style === 'bar'
  for (const [name, value] of Object.entries({ length, segments })) {
    const [low, high] = limits[name]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
  if (!Number.isInteger(segments)) throw RangeError('Integer segments required')
  // Laid out for a length of 1. The bowl is an egg, wider toward its tip.
  const bowl = .335, half = .118, deep = bar ? .05 : .061, thick = .0072
  // The long spoon keeps a small bowl, independent of the shaft length.
  const scale = bar ? .027 / bowl : length, end = bar ? .37 : 1
  const width = s => {
    const t = s / bowl, egg = t < 1 ? half * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * (1.06 - .2 * t) : 0
    const stem = (.024 + .036 * smooth(s, .5, .97)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (s - .95) / .05) ** 2))
    // The larger of the two, blended where the bowl runs out in the handle.
    const h = Math.max(0, 1 - Math.abs(egg - stem) / .07)
    const section = egg + smooth(s, .1, .25) * (Math.max(egg, stem) + h * h * .0175 * (1 - smooth(s, .33, .6)) - egg)
    return bar ? section * (1 - smooth(s, bowl, end)) : section
  }
  // The middle of its thickness at u, -1 to 1 across. The bowl has a level rim, from which
  // the handle goes up its neck, over a low arch and down to the tip, a little domed.
  const middle = (s, u) => {
    const t = Math.min(1, 2 * s / bowl - 1), dish = deep * 2 * (1 - Math.sqrt(1 - .75 * (t * t + (1 - t * t) * u * u)))
    const arch = deep + (.068 - deep) * smooth(s, .27, .5) - .068 * smooth(s, .48, 1.05) - .003 * u * u * Math.min(1, width(s) / .03)
    const k = smooth(s, .24, .37)
    // A swaged ridge fades out before the rounded end touches the saucer.
    const rib = bar ? 0 : .005 * smooth(s, .34, .48) * (1 - smooth(s, .88, .97)) * Math.exp(-14 * u * u)
    return dish + k * (arch - dish) + rib
  }
  const around = Math.max(12, Math.round(segments / 2)) * 2, rows = Math.max(32, segments * 2)
  const at = (s, a) => {
    const c = Math.cos(a), n = Math.sin(a), u = Math.sign(c) * Math.abs(c) ** .8, w = width(s)
    const radius = Math.min(1, 2 * s / bowl - 1)
    const lip = bar ? 1 - .5 * Math.sqrt(radius * radius + (1 - radius * radius) * u * u) : 1
    const t = lip * thick * (s < bowl ? 1 : 1 + .5 * smooth(s, bowl, .5)) * Math.min(1, w / .02)
    return [w * u, middle(s, u) + t / 2 * Math.sign(n) * Math.abs(n) ** (bar ? .5 : .68), s - .5]
  }
  // Rows closer together at both ends, where it turns.
  const row = i => end * (1 - Math.cos(Math.PI * i / rows)) / 2
  let floor = Infinity
  for (let i = 0; i <= rows; i++) for (let j = 0; j < around; j++) floor = Math.min(floor, at(row(i), 2 * Math.PI * j / around)[1])
  const shape = grid(rows, around, (i, j) => {
    const s = row(i), a = 2 * Math.PI * (j % around) / around, p = at(s, a), uv = [j / around, s], e = 1e-4
    const place = [p[0] * scale, (p[1] - floor) * scale, bar ? s * scale - length / 2 : p[2] * length]
    if (i === 0 || i === rows) return [place, [0, 0, i ? 1 : -1], uv]
    const [a0, a1, b0, b1] = [at(s, a - .02), at(s, a + .02), at(Math.max(e, s - e * 5), a), at(Math.min(1 - e, s + e * 5), a)]
    const d = a1.map((n, k) => n - a0[k]), f = b1.map((n, k) => n - b0[k])
    return [place, [f[1] * d[2] - f[2] * d[1], f[2] * d[0] - f[0] * d[2], f[0] * d[1] - f[1] * d[0]].map(n => -n), uv]
  })
  const metal = material(finish, finish === 'steel' && segments > 24
    ? { resolution: 128, polish: bar ? 'brushed' : 'polished' } : {})
  if (!bar && finish === 'steel') {
    if (metal.map) steelUV(shape, 'length')
    else {
      metal.color.setHex(0xcacac9)
      metal.roughness = .145
    }
  }
  metal.name = 'Spoon ' + finish
  const mesh = new Mesh(shape, metal), root = new Group()
  mesh.name = 'Spoon body'
  root.name = 'Spoon'
  root.add(mesh)
  if (bar) {
    const low = segments <= 24
    const twist = new CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => {
      const a = i / 40 * 22 * Math.PI
      return new Vector3(.0007 * Math.cos(a), .0048 + .0007 * Math.sin(a), .026 - length / 2 + (length - .034) * i / 40)
    }))
    const shaft = new Mesh(new TubeGeometry(twist, low ? 60 : 110, .0016, low ? 5 : 8), metal)
    shaft.name = 'Twist'
    const knob = new Mesh(new SphereGeometry(.0048, low ? 8 : 16, 8), metal)
    knob.name = 'Counterweight'
    knob.position.set(0, .0048, length / 2 - .0048)
    root.add(shaft, knob)
    if (metal.map) for (const part of root.children) steelUV(part.geometry, 'length')
  }
  return { root }
}
