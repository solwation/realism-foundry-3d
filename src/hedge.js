import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { noise, random } from './noise.js'
import { swaying } from './sway.js'
import { hedgeMap } from './hedge-paint.js'
import { drain, never } from './steps.js'

const { abs, ceil, cos, max, min, PI, sin } = Math
const up = new Vector3(0, 1, 0)
const plain = [.75, .75]
const levels = {
  near: { step: .105, shoots: 93, rows: 4 },
  light: { step: .24, shoots: 9, rows: 2 },
  far: { step: .65, shoots: 0, rows: 1 }
}

function foliage(species, month) {
  const box = species === 'box', beech = species === 'beech'
  const spring = month >= 4 && month <= 6, winter = month < 4 || month > 10
  const green = box ? 0x648440 : beech ? 0x74983a : 0x719947
  const colour = beech && winter ? 0xa97749 : beech && month === 10 ? 0xc07d2e
    : spring ? (beech ? 0x92ac45 : 0x709539) : !box && winter ? 0x535730 : green
  const base = new Color(colour).multiplyScalar(.92 + .08*cos((month - 7)*PI/6))
  const tip = spring ? new Color(0xb5ca59) : beech && month === 10 ? new Color(0xe4ac4b) : base
  return { base, tip, spring, sparse: winter && !box, size: box ? .18 : beech ? .24 : .22 }
}

// Distance along the centre line is preserved through a corner. The two
// neighbouring strips share exactly the same section at the bisector.
function path(points, radius) {
  if (!Array.isArray(points) || points.length < 2) throw Error('A hedge needs at least two points')
  const line = points.map(p => {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) throw Error('Expected [x,z] in metres')
    return new Vector3(p[0], 0, p[1])
  })
  const axes = line.slice(1).map((p, i) => {
    const d = p.clone().sub(line[i])
    if (!d.length()) throw Error('Empty hedge segment')
    return d.normalize()
  })
  const offsets = line.map((_, i) => {
    const a = axes[i - 1] ?? axes[i], b = axes[i] ?? a, k = 1 + a.dot(b)
    if (k < 1e-6) throw Error('The hedge turns back on itself')
    return a.clone().add(b).cross(up).divideScalar(k)
  })
  return axes.map((axis, i) => {
    const length = line[i].distanceTo(line[i + 1])
    const shift = offsets[i + 1].clone().sub(offsets[i]).dot(axis)
    if (length <= abs(shift)*radius) throw Error('Hedge too wide for the bend')
    return { start: line[i], end: line[i + 1], a: offsets[i], b: offsets[i + 1], axis, length }
  })
}

/** Combine all runs of one species and level in a single draw. Points are [x,z] in metres. */
export function hedge(options) { return drain(hedgeSteps(options)) }
/** The same in steps. `spent()` says when a frame's time is used up. */
export function* hedgeSteps({ species = 'box', layout = 'straight', length = 3, width = .6, height = 1.1,
  month = 7, snow = 0, seed = 1, detail = 'near', runs, ...other } = {}, spent = never) {
  if (Object.keys(other).length) throw Error('Unknown hedge option ' + Object.keys(other)[0])
  const level = levels[detail]
  if (!['box', 'beech', 'privet'].includes(species) || !Object.hasOwn(levels, detail)
    || !['straight', 'corner', 'patio'].includes(layout)) throw Error('Unknown hedge option')
  if (![width, height, length].every(n => Number.isFinite(n) && n > 0) || !Number.isFinite(snow) || snow < 0
    || !Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(seed)) throw Error('Invalid hedge dimensions or season')
  const left = -length/2, right = length/2
  runs ??= [layout === 'straight' ? [[left, 0], [right, 0]]
    : layout === 'corner' ? [[left, 0], [right, 0], [right, -length*.65]]
      : [[left, -length*.65], [left, 0], [right, 0], [right, -length*.65]]]
  if (!Array.isArray(runs) || !runs.length) throw Error('No hedge runs')
  const leaf = foliage(species, month), next = random(seed)
  const position = [], normal = [], color = [], uv = [], sway = [], index = []
  function add(p, n, c, tex, move = 0, phase = 0) {
    position.push(p.x, p.y, p.z)
    normal.push(n.x, n.y, n.z)
    const peak = max(1, c.r, c.g, c.b)
    color.push(c.r/peak, c.g/peak, c.b/peak)
    uv.push(...tex)
    sway.push(move, phase)
    return position.length/3 - 1
  }
  function quad(a, b, c, d) { index.push(a, b, c, a, c, d) }

  // Forked shoots appear between the low clusters, right down to the soil.
  function stem(p, q, across, normal, width) {
    const start = position.length/3, bark = new Color(0x513a27)
    for (const sign of [-1, 1]) {
      const n = normal.clone().addScaledVector(across, sign*.7).normalize()
      add(p.clone().addScaledVector(across, sign*width), n, bark, plain)
      add(q.clone().addScaledVector(across, sign*width*.4), n, bark, plain)
    }
    quad(start, start + 2, start + 3, start + 1)
  }

  function spray(p, n, tint) {
    const angle = next()*PI*2, side = new Vector3(sin(angle), .45 + next(), cos(angle))
    const across = side.clone().cross(n).normalize(), along = n.clone().cross(across)
    const size = leaf.size*(.72 + .4*next()), amount = (leaf.spring ? .054 : .029)*(1 + n.y*.38)
    const base = p.clone().addScaledVector(n, -.021).addScaledVector(along, -.32*size)
    const tip = base.clone().addScaledVector(along, size).addScaledVector(n, amount*(1 + next()))
    const col = leaf.base.clone().lerp(leaf.tip, next()).multiplyScalar(tint*(1.15 + .85*next()))
    const phase = p.x*2 + p.z + next(), cell = next() < .5 ? 0 : .5
    const start = position.length/3
    for (const k of [0, 1]) for (const sign of [-1, 1]) {
      const q = (k ? tip : base).clone().addScaledVector(across, size*sign*.46)
      q.y = max(.001, q.y)
      const facing = n.clone().addScaledVector(across, sign*.42).addScaledVector(along, -.25).normalize()
      add(q, facing, k ? col : col.clone().multiplyScalar(.55), [cell + .012 + k*.476, .75 - cell + sign*.238], k*.005, phase)
    }
    quad(start, start + 1, start + 3, start + 2)
  }

  // Wrap at tile boundaries. Shift interior UVs to break up repeated patches.
  // Place sprays on the actual triangles so dents cannot detach the shoots.
  function* grid(nx, ny, sample, facing, surface = 'leaves') {
    const rows = min(level.rows, nx), cols = min(level.rows, ny)
    const wrap = (i, n, offset, end) => {
      const k = i%n
      return .004 + .492*(k ? (k + offset)/n : Number(end))
    }
    let prev = []
    for (let j = 0; j <= ny; j++) {
      const row = []
      for (let i = 0; i <= nx; i++) {
        if (spent()) yield
        const { p, n, tint } = sample(i/nx, j/ny)
        const white = surface === 'snow'
        const c = white ? new Color(0xe8eff3).multiplyScalar(.94 + .06*n.y)
          : leaf.base.clone().multiplyScalar(tint*(level.shoots ? 1.28 : 1.44))
        const shift = .25*noise(p.z*8, p.y*7, p.x*8)
        const vertices = new Map()
        function vertex(right, top) {
          const u = wrap(i, rows, shift, right), v = wrap(j, cols, -shift, top)
          const key = u + 2*v
          if (!vertices.has(key)) vertices.set(key, add(p, n, c, white ? plain : [u, v]))
          return vertices.get(key)
        }
        row.push({ p, n, tint, vertex })
        if (!i || !j) continue
        const a = prev[i - 1], b = prev[i], d = row[i - 1]
        const corners = [a.vertex(false, false), b.vertex(true, false), vertex(true, true), d.vertex(false, true)]
        quad(...(facing ? corners : corners.reverse()))
        if (!level.shoots || surface !== 'leaves') continue
        const area = b.p.distanceTo(a.p)*d.p.distanceTo(a.p)
        const count = area*level.shoots*(leaf.sparse ? .55 : 1)*(.21/leaf.size)**2
        for (let k = Math.floor(count + next()); k > 0; k--) {
          const u = next(), w = next(), corner = u > w ? b : d
          const at = (key, end) => a[key].clone().lerp(end, min(u,w))
            .addScaledVector(corner[key].clone().sub(a[key]), abs(u - w))
          spray(at('p', p), at('n', n).normalize(), tint)
        }
      }
      prev = row
    }
  }

  const r = width/2, round = min(.068, r*.34, height*.18)
  const nz = max(snow ? 2 : 1, ceil(width/level.step)), ny = max(2, ceil(height/level.step))
  let total = 0
  for (const run of runs) {
    const segments = path(run, r)
    for (const [i, { start, end, a, b, axis, length: span }] of segments.entries()) {
      total += span
      const nx = max(snow ? 2 : 1, ceil(span/level.step)), lateral = axis.clone().cross(up)
      // Taper and pinch at the foot, roll the shoulders and carry continuous
      // world-space dents, colour clumps and top waves through each joint.
      function point(t, across, y) {
        const center = start.clone().lerp(end, t), off = a.clone().lerp(b, t)
        const p = center.clone().addScaledVector(off, r*across)
        const field = noise(4*p.x + seed, 4*y*height, 4*p.z)
        const clump = noise(12*p.x, 12*y*height + seed, 12*p.z)
        const top = y === 1, foot = max(0, 1 - y*height/.21)
        const bevel = top ? round*.49 : 0
        const radius = r - round*(.52 - .33*field - .19*clump) - bevel - r*(.08*(1 - y) + .11*foot)
        p.copy(center).addScaledVector(off, radius*across)
        p.y = height*y + y*round*(.62*field + .36*clump) - bevel*abs(across)**5
        if (top && snow) p.y -= min(snow, round)*(.3 + .3*clump)
        const n = lateral.clone().multiplyScalar(across).addScaledVector(up, top ? 1 : .08)
        const tint = (.94 + .29*field + .26*clump)*(.65 + .35*y)*(1 - .6*foot)
        return { p, n: n.normalize(), tint }
      }
      for (const sign of [-1, 1]) yield* grid(nx, ny, (t, y) => point(t, sign, y), sign > 0)
      if (detail === 'near') for (const sign of [-1, 1]) {
        const outward = lateral.clone().multiplyScalar(sign)
        for (let x = .04; x < span; x += .08 + next()*.16) {
          const base = point(x/span, sign, 0).p.addScaledVector(outward, .003)
          const joint = point(x/span, sign, min(.28, .105/height)).p.addScaledVector(outward, .008)
          joint.addScaledVector(axis, .072*(next() - .5))
          stem(base, joint, axis, outward, .004 + next()*.006)
          for (const fork of [-1, 1]) {
            const tip = joint.clone().addScaledVector(axis, fork*(.02 + next()*.047))
              .addScaledVector(up, min(.29*height, .08 + next()*.09)).addScaledVector(outward, -.008)
            stem(joint, tip, axis, outward, .003)
          }
        }
      }
      function* cap(t, sign) {
        yield* grid(nz, ny, (u, y) => {
          const pt = point(t, 2*u - 1, y)
          pt.n.copy(axis).multiplyScalar(sign)
          return pt
        }, sign < 0)
      }
      if (!i) yield* cap(0, -1)
      if (i === segments.length - 1) yield* cap(1, 1)
      if (!snow) yield* grid(nx, nz, (t, u) => point(t, 2*u - 1, 1), false)
      if (snow) {
        // A low drift runs to a feathered edge on both sides and cut ends.
        yield* grid(nx, nz, (t, u) => {
          const pt = point(t, 2*u - 1, 1)
          const edge = min(u*width, (1 - u)*width, i ? Infinity : t*span,
            i === segments.length - 1 ? (1 - t)*span : Infinity)
          pt.p.y += snow*min(1, edge/.09)*(.92 + .2*noise(pt.p.x*5, seed, pt.p.z*5))
          return pt
        }, false, 'snow')
      }
    }
  }
  const geo = new BufferGeometry().setIndex(index)
  for (const [key, values, n] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['uv', uv, 2], ['sway', sway, 2]])
    geo.setAttribute(key, new Float32BufferAttribute(values, n))
  const wind = { time: { value: 0 }, strength: { value: 0 } }
  const material = swaying(new MeshStandardMaterial({ map: yield* hedgeMap(species, spent), vertexColors: true,
    roughness: species === 'box' ? .74 : .85, side: DoubleSide, alphaTest: .39 }), wind)
  const root = new Mesh(geo, material)
  root.name = species + ' hedge'
  return { root, length: total, wind, sway(time, strength = 1) { wind.time.value = time; wind.strength.value = strength } }
}
