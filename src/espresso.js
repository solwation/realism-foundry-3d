import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CircleGeometry, CylinderGeometry, DataTexture, ExtrudeGeometry, Float32BufferAttribute, Group,
  LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace,
  InstancedBufferAttribute, InstancedBufferGeometry, LatheGeometry, Matrix4, Mesh, ShaderMaterial, Quaternion, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { material, steelUV } from './materials.js'
import { noise } from './finishes.ts'

// Sheet behind the groups. Keep the 64 mm repeat and the packed metal
// channel, but brush along the whole width. Leave the shared finish untouched.
function brushedPanel(steel) {
  const random = noise(206)
  const colour = steel.map.image.data.slice(), packed = steel.roughnessMap.image.data.slice()
  for (let y = 0; y < 128; y++) {
    const line = random() - .5
    for (let x = 0; x < 128; x++) {
      const i = 4 * (128 * y + x)
      colour[i] = colour[i + 1] = colour[i + 2] = 247 + 12 * line
      packed[i + 1] = 108 + 17 * line
    }
  }
  steel.map.image.data = colour
  steel.roughnessMap.image.data = packed
}

const FULL = 2 * Math.PI, UP = new Vector3(0, 1, 0)
const v = (x, y, z) => new Vector3(x, y, z)

// ── Building blocks. Every one is indexed and has the same attributes, so they can be merged. ──

// Under this many segments the smallest parts are plain: a grate's bars lose their bevels, and there are fewer beans.
const FAR = 24
// A box with bevelled edges. The bevels share the normals of the faces beside them, so they shade as round. A bevel of 0 leaves them out.
function slab(w, h, d, x, y, z, bevel = .0015) {
  if (!bevel) return new BoxGeometry(w, h, d).translate(x, y + h / 2, z)
  const half = [w / 2, h / 2, d / 2], b = Math.min(bevel, ...half.map(n => n * .8)), position = [], normal = [], uv = [], index = []
  const corner = (sx, sy, sz, axis) => (sx > 0 ? 12 : 0) + (sy > 0 ? 6 : 0) + (sz > 0 ? 3 : 0) + axis
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (const axis of [0, 1, 2]) {
    const s = [sx, sy, sz], p = s.map((n, i) => n * (half[i] - (i === axis ? 0 : b)))
    position.push(p[0] + x, p[1] + y + h / 2, p[2] + z)
    normal.push(...s.map((n, i) => i === axis ? n : 0))
    uv.push(.5 + p[(axis + 1) % 3] / Math.max(w, h, d), .5 + p[(axis + 2) % 3] / Math.max(w, h, d))
  }
  const face = (points, out) => {
    const at = points.map(i => v(...position.slice(3 * i, 3 * i + 3)))
    const turned = at[1].clone().sub(at[0]).cross(at[2].clone().sub(at[0])).dot(v(...out)) < 0
    const [a, c, e, g] = turned ? [...points].reverse() : points
    index.push(a, c, e)
    if (g !== undefined) index.push(a, e, g)
  }
  const signs = [-1, 1]
  for (const axis of [0, 1, 2]) {
    const pick = (s, a, c) => { const p = []; p[axis] = s; p[(axis + 1) % 3] = a; p[(axis + 2) % 3] = c; return p }
    for (const s of signs) face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => corner(...pick(s, a, c), axis)), pick(s, 0, 0))
    for (const a of signs) for (const c of signs) {
      const one = (axis + 1) % 3, two = (axis + 2) % 3, from = pick(-1, a, c), to = pick(1, a, c)
      face([corner(...from, one), corner(...to, one), corner(...to, two), corner(...from, two)], pick(0, a, c))
    }
  }
  for (const sx of signs) for (const sy of signs) for (const sz of signs) face([0, 1, 2].map(axis => corner(sx, sy, sz, axis)), [sx, sy, sz])
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}
const turned = (profile, sides) => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), sides)
// A round bar from a to b, thicker or thinner at its far end.
function rod(a, b, radius, sides = 10, end = radius) {
  const along = b.clone().sub(a)
  return new CylinderGeometry(end, radius, along.length(), sides)
    .applyQuaternion(new Quaternion().setFromUnitVectors(UP, along.clone().normalize()))
    .translate(...a.clone().add(b).multiplyScalar(.5).toArray())
}
const ball = (p, radius, sides = 12) => new SphereGeometry(radius, sides, Math.ceil(sides * .6)).translate(p.x, p.y, p.z)
const pipe = (points, radius, steps, sides = 8, closed = false) => new TubeGeometry(new CatmullRomCurve3(points, closed, 'centripetal'), steps, radius, sides, closed)
// A pipe one can look into: the outside, the bore, the rim between them at the far end, and a floor deep in the bore.
function spout(points, radius, bore, steps, sides) {
  const outside = pipe(points, radius, steps, sides), inside = pipe(points, bore, steps, sides)
  const { normal } = inside.attributes, index = inside.index.array
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i))
  for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]
  // Both caps use the pipes' own corners, so no light gets in between.
  const cap = (way, a, b, row) => {
    const g = new BufferGeometry(), at = [a, b].flatMap(tube => Array.from({ length: sides + 1 }, (_, i) => tube.isVector3 ? tube : new Vector3().fromBufferAttribute(tube.attributes.position, row * (sides + 1) + i)))
    g.setAttribute('position', new Float32BufferAttribute(at.flatMap(p => p.toArray()), 3))
    g.setAttribute('normal', new Float32BufferAttribute(at.flatMap(() => way.toArray()), 3))
    g.setAttribute('uv', new Float32BufferAttribute(at.flatMap((_, i) => [(i % (sides + 1)) / sides, i > sides ? 1 : 0]), 2))
    return g.setIndex(Array.from({ length: sides }, (_, i) => [i, i + sides + 2, i + 1, ...b.isVector3 ? [] : [i, i + sides + 1, i + sides + 2]]).flat())
  }
  const { path } = outside.parameters
  const rim = cap(path.getTangentAt(1), outside, inside, steps), deep = cap(path.getTangentAt(0), inside, path.getPointAt(0), 0)
  return [outside, inside, rim, deep]
}
// A bead along points in one plane, with a ring at each point so that small corners stay round.
function bead(points, flat, radius, sides, closed = false) {
  const position = [], normal = [], uv = [], index = [], rows = closed ? points.length + 1 : points.length, n = points.length
  const near = i => closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))]
  for (let i = 0; i < rows; i++) {
    const out = near(i + 1).clone().sub(near(i - 1)).normalize().cross(flat)
    for (let j = 0; j <= sides; j++) {
      const a = FULL * j / sides, q = out.clone().multiplyScalar(Math.cos(a)).addScaledVector(flat, Math.sin(a))
      position.push(...near(i).clone().addScaledVector(q, radius).toArray())
      normal.push(...q.toArray())
      uv.push(i / (rows - 1), j / sides)
      if (!i || !j) continue
      const c = i * (sides + 1) + j, b = c - sides - 1
      index.push(b - 1, c - 1, b, b, c - 1, c)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}
// A profile turned about +Y, laid over so that its top faces +Z.
const facing = (profile, sides, x, y, z) => turned(profile, sides).rotateX(Math.PI / 2).translate(x, y, z)

// Collects geometry by finish and makes one mesh of each.
function parts() {
  const kept = new Map()
  return {
    add(name, ...shapes) { kept.set(name, [...kept.get(name) ?? [], ...shapes]) },
    into(root, coats) {
      for (const [name, shapes] of kept) {
        const all = shapes.map(g => g.index ? g : g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)))
        if (coats[name].metalnessMap) for (const g of all) steelUV(g, g.type === 'LatheGeometry' ? 'turned' : name === 'Handle' ? 'loop' : 'sheet')
        const mesh = new Mesh(mergeGeometries(all), coats[name])
        mesh.name = name
        root.add(mesh)
        for (const g of shapes) g.dispose()
      }
      return root
    }
  }
}
function coat(finish, name, options) {
  const made = material(finish, options)
  made.name = name + ' ' + finish
  return made
}
function check(options, limits) {
  for (const [name, [low, high]] of Object.entries(limits)) {
    const value = options[name]
    if (!Number.isFinite(value) || value < low || value > high) throw RangeError(`Expected ${name} from ${low} to ${high}`)
  }
  if (!Number.isInteger(options.segments)) throw RangeError('Integer segments required')
}

// ── The machine ──

const DEPTH = .459, GRATE = .039, GROUP_Z = .087, BROW = .129, BACK = -.228, FACE = .012
const machineOf = ({ width = .44, height = .232, groups = width < .4 ? 1 : 2, style = 'deco', body = 'steel', panel = 'ink', trim = 'brass', grip = 'ink', segments = 32 } = {}) =>
  ({ width, height, groups, style, body, panel, trim, grip, segments })

// The same offset from the swivel for every height, in metres in wand space.
const nozzle = () => v(0, -.045, .048)

/** Sample a live plume in seconds. Reset removes the draw call and frees GPU resources. */
export function espressoSteam(root, { wand = 1, light = false } = {}) {
  const joint = root.getObjectByName('Wand-' + wand)
  if (![1, 2].includes(wand) || !joint) throw RangeError('Expected an espresso wand (1 or 2)')
  const count = light ? 12 : 28, jet = 10
  let plume
  function start() {
    // One draw for the whole jet. Each camera-facing wisp has its own age and swirl.
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { seconds: { value: 0 }, density: { value: 28 / count } },
      vertexShader: `
        attribute float phase;
        uniform float seconds, density;
        varying vec2 patchUV;
        varying float opacity;
        void main() {
          // Fixed samples bridge the fast jet to the slower rolling cloud.
          bool core = phase < 0.;
          float age = core ? -.15 * phase : fract(seconds / 1.35 - phase + 1.);
          float turn = 6.283185 * (phase * 7. + age * .85);
          float drift = age * age;
          vec3 origin = modelViewMatrix[3].xyz;
          vec3 down = mat3(modelViewMatrix) * vec3(0., -1., .055);
          float scale = length(down);
          vec3 up = mat3(viewMatrix) * vec3(0., 1., 0.);
          vec3 away = mat3(modelViewMatrix) * vec3(0., 0., 1.);
          float travel = core ? -.054 * phase : .067 * (1. - exp(-10. * age));
          vec3 centre = origin + down * travel
            + (.245 * scale * up + .095 * away) * drift;
          centre.xy += scale * age * smoothstep(0., .28, age) * vec2(.032 * sin(turn), .012 * cos(turn));
          float diameter = core ? .012 + .07 * age : .011 + .114 * age;
          patchUV = uv * 2. - 1.;
          centre.xy += patchUV * .5 * diameter * scale;
          gl_Position = projectionMatrix * vec4(centre, 1.);
          opacity = core ? (.86 + .14 * sin(43. * seconds - 97. * age)) / density
                         : smoothstep(.035, .18, age) * (1. - smoothstep(.16, 1., age));
          opacity *= step(age * 1.35, seconds);
        }`,
      fragmentShader: `
        varying vec2 patchUV;
        varying float opacity;
        uniform float density;
        void main() {
          float r = dot(patchUV, patchUV);
          float haze = max(0., 1. - r);
          gl_FragColor = vec4(.85, .92, 1., .31 * density * opacity * haze * haze);
          #include <colorspace_fragment>
        }`
    })
    const geometry = new InstancedBufferGeometry()
    // The shader expands the UV corners. Keep the CPU bounds at the nozzle.
    geometry.setIndex([0, 2, 1, 2, 3, 1])
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(12), 3))
    geometry.setAttribute('uv', new Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2))
    const phases = Float32Array.from({ length: count + jet }, (_, i) => (i - jet) / (i < jet ? jet : count))
    geometry.setAttribute('phase', new InstancedBufferAttribute(phases, 1))
    geometry.instanceCount = phases.length
    plume = new Mesh(geometry, material)
    plume.name = 'Steam'
    plume.position.copy(nozzle())
    plume.frustumCulled = false
    plume.raycast = () => {}
    joint.add(plume)
  }
  return {
    name: 'Steam',
    sample(seconds) {
      if (!Number.isFinite(seconds) || seconds < 0) throw RangeError('Expected nonnegative seconds')
      if (!plume) start()
      plume.material.uniforms.seconds.value = seconds
    },
    reset() {
      if (!plume) return
      plume.removeFromParent()
      plume.geometry.dispose()
      plume.material.dispose()
      plume = null
    }
  }
}

// Where things go, in metres from the middle of its base with +Z toward the barista.
// The same options as the machine. It builds no geometry, so an app can call it freely.
export function espressoPoints(options = {}) {
  const given = machineOf(options), { width: w, height: top, groups } = given
  check(given, { width: [.28, .9], height: [.21, .32], segments: [12, 96] })
  if (![1, 2].includes(groups)) throw RangeError('Expected 1 or 2 groups')
  if (!['deco', 'plain'].includes(given.style)) throw RangeError('Unknown style')
  if (groups === 2 && w < .4) throw RangeError('Two groups need a width of 0.4 or more')
  const across = groups === 1 ? [0] : [-w * .2273, w * .2273], face = top - .084, wand = w / 2 - .024
  return {
    // The middle of a locked portafilter's basket rim, and where a cup stands under it.
    groups: across.map(x => ({ handle: [x, face, GROUP_Z], cup: [x, GRATE, GROUP_Z], spout: [x, face - .021, GROUP_Z] })),
    paddles: across.map(x => [x, top - .029, BROW + .011]),
    wands: [-wand, wand].map(x => [x, top - .107, .16]),
    // The upper face, where cups warm inside the rail.
    rack: { y: top, x: w / 2 - .036, z: [-.196, -.02] },
    needle: [groups === 1 ? -.075 : 0, top - .029, BROW + .0098],
    lamp: [groups === 1 ? .075 : .055, top - .029, BROW + .0055]
  }
}

// Metres, base centre on the origin, +Y up, the barista at +Z.
export function espresso(options = {}) {
  const points = espressoPoints(options), { width: w, height: top, style, body, panel, trim, grip, segments: n } = machineOf(options)
  const deco = style === 'deco', under = top - .06, face = top - .084, few = Math.max(8, Math.round(n / 2)), least = Math.max(6, Math.round(n / 3))
  const root = new Group(), all = parts(), far = n < FAR, small = bevel => far ? 0 : bevel
  root.name = 'Espresso machine'

  // Four feet and the base with its drip tray.
  for (const x of [-1, 1]) for (const z of [-.196, .2]) all.add('Trim', turned([[0, 0], [.015, 0], [.016, .001], [.016, .006], [.011, .009], [.011, .014]], few).translate(x * (w / 2 - .03), 0, z))
  all.add('Housing', slab(w, .018, DEPTH - .004, 0, .012, 0, .003))
  all.add('Trim', slab(w + .004, .004, DEPTH, 0, .027, 0, .0012))
  all.add('Tray', slab(w - .03, .003, .19, 0, .0302, .118, .0008))
  const bars = 13, reach = .18
  for (let i = 0; i < bars; i++) all.add('Housing', slab(w - .034, .0032, .0062, 0, GRATE - .0032, .118 + reach * (i / (bars - 1) - .5), small(.0012)))
  for (const x of [-1, 0, 1]) all.add('Housing', slab(.005, .003, reach, x * (w / 2 - .024), GRATE - .0058, .118, small(.0008)))

  // The boiler's housing, its top plate, and the brow over the groups.
  all.add('Housing', slab(w - .028, top - .035, FACE - BACK, 0, .031, (FACE + BACK) / 2, .003), slab(w - .028, .004, BROW - BACK, 0, top - .004, (BROW + BACK) / 2, .0015))
  all.add('Panels', slab(w - .028, .056, BROW - FACE + .004, 0, under, (BROW + FACE) / 2, .005))
  for (const y of [under - .001, top - .012]) all.add('Trim', slab(w - .022, .004, .012, 0, y, BROW - .003, small(.0012)))
  // Its ends: one cut-out plate each, open before the wands, with a rounded edge moulding.
  const [z0, z1, z2, low] = [BACK, .064, .089, .031], ends = new Shape()
  ends.moveTo(-z0, low)
  ends.lineTo(-z2, low)
  ends.lineTo(-z2, top - .052)
  ends.quadraticCurveTo(-z2, top - .036, -z1 - .009, top - .03)
  ends.quadraticCurveTo(-z1, top - .024, -z1, top - .012)
  ends.quadraticCurveTo(-z1, top, -z1 + .014, top)
  ends.lineTo(-z0 - .014, top)
  ends.quadraticCurveTo(-z0, top, -z0, top - .014)
  ends.lineTo(-z0, low)
  const edge = ends.getPoints(far ? 3 : 6).slice(1)
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - .007), plate = new ExtrudeGeometry(ends, { depth: .0116, bevelSize: .0012, bevelThickness: .0012, bevelOffset: -.0012, bevelSegments: far ? 1 : 2, curveSegments: far ? 3 : 6 })
    all.add('Panels', plate.rotateY(Math.PI / 2).translate(x - .0058, 0, 0))
    // Laid on the outer corner of the plate, from the front of the base over the top to the back.
    all.add('Trim', bead(edge.map(p => v(side * (w / 2 - .0006), p.y, -p.x)), v(1, 0, 0), .0021, far ? 5 : 6))
    if (deco) for (const z of [-.156, -.106, -.056, -.006]) all.add('Trim', slab(.004, .12, .006, side * (w / 2), .07, z, small(.0015)))
  }
  if (!far) {
    // Folded splashback with a shadow gap at each return.
    for (const y of [.044, under - .009]) {
      all.add('Tray', slab(w - .03, .002, .002, 0, y, FACE, .0004))
      all.add('Housing', slab(w - .03, .004, .005, 0, y + .002, FACE, .0018))
    }
    const fastener = (x, y, z, angle) => {
      const head = facing([[.004, 0], [.004, .0008], [.0034, .0015], [0, .0015]], 12, 0, 0, 0)
      const slot = slab(.0054, .0009, .0004, 0, -.00045, .0015, 0).rotateZ(.42 + 7 * z)
      for (const g of [head, slot]) g.rotateY(angle).translate(x, y, z)
      all.add('Housing', head)
      all.add('Tray', slot)
    }
    for (const side of [-1, 1]) {
      const edgeX = side * w / 2
      for (const y of [.067, top - .049]) {
        fastener(edgeX, y, BACK + .022, side * Math.PI / 2)
        fastener(edgeX, y, .047, side * Math.PI / 2)
      }
      fastener(edgeX - side * .031, .064, FACE, 0)
      // Rolled rim outside the usable cup rack and a joint under the side cover.
      all.add('Trim', slab(.006, .004, .289, edgeX - side * .017, top - .002, -.075, .0018))
      all.add('Tray', slab(.0012, .002, .277, edgeX, .04, -.073, .0004))
    }
    for (const z of [-.222, .01]) all.add('Tray', slab(w - .04, .0006, .0018, 0, top - .0003, z, .0002))
    for (let i = -5; i <= 5; i++) all.add('Tray', slab(.005, .0006, .044, i * .016, top - .0003, .054, .0002))
  }
  // Three steps over the brow, as the towers of the time were built.
  if (deco) for (const [i, wide] of [.21, .14, .07].entries()) all.add(i === 1 ? 'Panels' : 'Trim', slab(Math.min(wide, w * .5 - .07 * i), .012, .014, 0, top + .012 * i, BROW - .012, .0015))

  // The groups: a bell on a neck out of the brow, with a collar the portafilter locks into.
  for (const { handle: [x, , z] } of points.groups) {
    const dy = face
    all.add('Housing', turned([[0, dy + .0015], [.0315, dy + .0015], [.0325, dy], [.036, dy], [.0378, dy + .002], [.038, dy + .006], [.038, dy + .018], [.0365, dy + .0225], [.0325, dy + .0245], [.032, dy + .034]], n).translate(x, 0, z))
    all.add('Trim', turned([[.0378, dy + .0055], [.0402, dy + .007], [.0408, dy + .0105], [.0402, dy + .014], [.0378, dy + .0155]], n).translate(x, 0, z))
  }
  // Knobs for the steam, each on a ring.
  const eyes = top - .029
  for (const [x] of points.wands) {
    const at = x + Math.sign(x) * -.004
    all.add('Trim', facing([[0, 0], [.0145, 0], [.0145, .003], [.0125, .0045], [0, .0045]], few, at, eyes, BROW))
    all.add('Grips', facing([[0, .004], [.0118, .004], [.0128, .0055], [.0132, .0165], [.0115, .019], [0, .0195]], few, at, eyes, BROW))
    all.add('Trim', facing([[0, .019], [.0085, .019], [.0085, .0205], [.0075, .0212], [0, .0212]], few, at, eyes, BROW))
  }
  // The gauge: a bezel, a pale dial with a red end of the scale, and a domed glass held in the bezel, clear of the needle.
  const [gx, gy] = points.needle
  all.add('Trim', facing([[0, -.002], [.0225, -.002], [.0235, .001], [.023, .0095], [.0215, .0115], [.0198, .011], [.0192, .0075]], n, gx, gy, BROW))
  all.add('Dial', new CircleGeometry(.0194, n).translate(gx, gy, BROW + .0078))
  const rings = far ? 3 : 6, dome = Array.from({ length: rings + 1 }, (_, i) => [.0199 * (1 - i / rings), .0105 + .003 * (1 - (1 - i / rings) ** 2)])
  all.add('Gauge-glass', facing(dome, n, gx, gy, BROW))
  for (let i = 0; i <= 10; i++) {
    const a = 2.2 - i * .44, long = i % 5 ? .0148 : .0135, out = (r, z) => v(gx - r * Math.sin(a), gy + r * Math.cos(a), BROW + z)
    all.add(i > 7 ? 'Red marks' : 'Marks', rod(out(long, .0081), out(.0175, .0081), i % 5 ? .0004 : .0007, 4))
  }
  const [lx, ly] = points.lamp
  all.add('Trim', facing([[0, -.002], [.0085, -.002], [.0088, .002], [.0078, .0048], [.0064, .0048], [.0062, .0035]], few, lx, ly, BROW))

  // The rail round the top. Its posts stand on the plate.
  const { x: rx, z: [from, to] } = points.rack, r = .012, rail = [], bends = far ? 2 : 4
  for (const [x, z, a] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= bends; i++) {
    const t = (a + i / bends) * Math.PI / 2
    rail.push(v(x * (rx + .016 - r) + r * Math.cos(t), top + .021, (z > 0 ? to + .016 - r : from - .016 + r) + r * Math.sin(t)))
  }
  all.add('Trim', bead(rail, UP, .0028, far ? 6 : 8, true))
  for (const x of [-1, 0, 1]) for (const z of [from - .016, to + .016]) all.add('Trim', turned([[.006, 0], [.006, .0015], [.0034, .003], [.0034, .021]], least).translate(x * (rx - .004), top, z))

  const black = coat(grip, 'Grips'), steel = coat(body, 'Housing', body === 'steel' && !far ? { resolution: 128 } : {}), brass = coat(trim, 'Trim')
  if (steel.metalnessMap) brushedPanel(steel)
  // A thin pane: a faint mirror over a sharp scale. Transmission would blur the scale and draw the whole scene twice for so small a part.
  const glaze = coat('glass', 'Gauge', { transmission: 0, metalness: 1, transparent: true, opacity: .16, depthWrite: false })
  all.into(root, {
    Housing: steel, Panels: coat(panel, 'Panels'), Trim: brass, Tray: coat('ink', 'Tray'), Grips: black,
    Dial: coat('porcelain', 'Dial'), Marks: coat('ink', 'Marks'), 'Red marks': coat('enamel', 'Red marks'),
    'Gauge-glass': glaze
  })

  // ── What moves. Each is a group or mesh of its own, turned about its own origin. ──
  const move = (name, [x, y, z], build, coats) => {
    const group = new Group(), own = parts()
    group.name = name
    group.position.set(x, y, z)
    build(own.add)
    root.add(own.into(group, coats))
    return group
  }
  points.groups.forEach(({ handle }, i) => {
    const { root: holder } = portafilter({ finish: body, collar: trim, grip, segments: n })
    holder.name = 'Portafilter-' + (i + 1)
    holder.position.set(...handle)
    root.add(holder)
  })
  // Turn a paddle about Z to let the water through.
  points.paddles.forEach((at, i) => move('Paddle-' + (i + 1), at, add => {
    add('Paddle hub', facing([[0, -.013], [.0092, -.013], [.0092, -.001], [.0078, .0012], [0, .0018]], few, 0, 0, 0))
    add('Paddle lever', rod(v(.006, .001, -.004), v(.027, .0045, .001), .0032, least, .0042), ball(v(.027, .0045, .001), .0044, least))
  }, { 'Paddle hub': brass, 'Paddle lever': black }))
  // A wand swings about its ball joint under the brow.
  points.wands.forEach(([x], i) => {
    const joint = [x, under - .002, .112], tip = nozzle()
    move('Wand-' + (i + 1), joint, add => {
      add('Wand', ball(v(0, 0, 0), .0088, few), pipe([v(0, -.004, .001), v(0, -.0105, .018), v(0, -.0165, .036), v(0, -.03, .0455), v(0, tip.y + .012, tip.z - .0006)], .0038, far ? 9 : 16, least),
        rod(v(0, tip.y + .013, tip.z - .0006), v(0, tip.y + .004, tip.z), .0052, few), ball(v(0, tip.y + .0052, tip.z), .0052, few))
    }, { Wand: steel })
  })
  const needle = new Group()
  needle.name = 'Needle'
  needle.position.set(...points.needle)
  // Nine bar on a scale to sixteen. Its turn is 2.2 at rest and -2.2 at the end of the scale.
  needle.rotation.z = 2.2 - 4.4 * 9 / 16
  const hand = new Mesh(mergeGeometries([rod(v(0, -.006, 0), v(0, .0165, 0), .0008, 4, .0004), rod(v(0, 0, -.001), v(0, 0, .0012), .0024, least)]), coat('enamel', 'Needle'))
  hand.name = 'Pointer'
  needle.add(hand)
  root.add(needle)
  const lamp = new Mesh(new SphereGeometry(.0062, few, 4, 0, FULL, 0, Math.PI / 2).scale(1, .45, 1).rotateX(Math.PI / 2), coat('enamel', 'Lamp', { emissive: 0xff8a2a, emissiveIntensity: 1 }))
  lamp.name = 'Lamp'
  lamp.position.set(lx, ly, BROW + .0038)
  root.add(lamp)
  root.userData.points = points
  return { root, points }
}

/** Where coffee leaves a portafilter: the middle of its two outlets, from the middle of the basket's rim. */
export const OUTLETS = [[-.011, -.0212, 0], [.011, -.0212, 0]]

// A portafilter with its basket. The origin is the middle of the basket's rim, +Y is up and the grip points to +Z.
// The grip reaches 149 mm out. 13 mm of ground coffee fits under the rim.
export function portafilter({ finish = 'steel', collar = 'brass', grip = 'ink', segments = 24 } = {}) {
  check({ segments }, { segments: [12, 96] })
  const root = new Group(), all = parts(), few = Math.max(8, Math.round(segments / 2)), far = segments < FAR
  root.name = 'Portafilter'
  all.add('Bowl', turned([[0, -.0145], [.016, -.0145], [.0245, -.0115], [.0288, -.0065], [.0296, -.0012], [.0305, -.0008], [.0305, 0], [.0282, 0], [.0274, -.0008], [.0268, -.0126], [0, -.0128]], segments))
  // Two lugs lock it in the group, and two spouts share the coffee.
  for (const [i, s] of [-1, 1].entries()) {
    all.add('Bowl', slab(.007, .004, .012, s * .0315, -.0045, 0, far ? 0 : .0012))
    all.add('Bowl', pipe([v(0, -.0166, 0), v(s * .004, -.0166, 0), v(s * .0098, -.0172, 0), v(...OUTLETS[i])], .0036, far ? 4 : 8, few))
  }
  all.add('Bowl', rod(v(0, -.0045, .026), v(0, -.0075, .059), .0062, few, .0054))
  all.add('Collar', rod(v(0, -.0075, .056), v(0, -.0082, .065), .0106, few, .0112))
  const tail = turned([[0, 0], [.0092, 0], [.0098, .004], [.0088, .016], [.0094, .034], [.0118, .058], [.0125, .073], [.0112, .081], [.006, .0852], [0, .086]], few)
  all.add('Grip', tail.applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2 + .042).setPosition(0, -.008, .063)))
  return { root: all.into(root, { Bowl: coat(finish, 'Bowl'), Collar: coat(collar, 'Collar'), Grip: coat(grip, 'Grip') }) }
}

// ── The grinder ──

// Metres, base centre on the origin, +Y up, the fork toward +Z. `points.handle` is where a portafilter's
// basket rim is held under the chute, and `points.chute` where the coffee falls from.
export function grinder(options = {}) {
  const { height = .26, body = 'ink', trim = 'brass', metal = 'steel', hopper = 'glass', segments = 32 } = options
  check({ height, segments }, { height: [.24, .4], segments: [12, 96] })
  const root = new Group(), all = parts(), up = height - .26, few = Math.max(8, Math.round(segments / 2)), far = segments < FAR
  root.name = 'Coffee grinder'
  const y = n => n + up
  all.add('Trim', turned([[0, 0], [.051, 0], [.053, .0015], [.054, .006], [.0525, .0105], [.047, .0135], [.045, .018]], segments))
  all.add('Column', turned([[.045, .018], [.0415, .032], [.039, .05], [.037, y(.12)], [.0372, y(.14)], [.0405, y(.168)], [.0405, y(.176)], [.038, y(.178)], [0, y(.178)]], segments))
  for (const h of [.05, .056, y(.162)]) all.add('Trim', turned([[.0372, h - .0005], [.0408, h + .0003], [.0413, h + .002], [.0408, h + .0037], [.0372, h + .0045]], segments))
  // The ring that sets how fine it grinds.
  all.add('Metal', turned([[.03, y(.178)], [.036, y(.178)], [.0368, y(.179)], [.0368, y(.1845)], [.036, y(.1855)], [.029, y(.1855)]], segments))
  for (let i = 0; i < 24; i++) {
    // The chute comes out where the foremost one would be.
    if (i === 6) continue
    const a = FULL * i / 24
    all.add('Metal', slab(.0016, .0045, .0016, .0368 * Math.cos(a), y(.1796), .0368 * Math.sin(a), far ? 0 : .0004))
  }
  all.add('Hopper', turned([[.0275, y(.185)], [.0305, y(.187)], [.0485, y(.211)], [.049, y(.214)], [.049, y(.238)], [.0476, y(.238)], [.0476, y(.2145)], [.0471, y(.2125)], [.0295, y(.189)], [.0265, y(.187)]], segments))
  // The dark centre is recessed behind the beans touching the glass.
  const random = noise(186), golden = Math.PI * (3 - Math.sqrt(5))
  const fill = turned([[0, y(.1865)], [.023, y(.187)], [.041, y(.214)], [.041, y(.225)], [0, y(.2285)]], segments)
  const addBean = (g, shade) => {
    if (!far) {
      const colours = new Float32Array(g.attributes.position.count * 3).fill(shade)
      g.setAttribute('color', new Float32BufferAttribute(colours, 3))
    }
    all.add('Beans', g)
  }
  addBean(fill.deleteAttribute('uv'), .24)
  const sample = far ? new SphereGeometry(1, 5, 2).scale(.0053, .003, .0043) : beanShape(.0098, 4, 3, 4).translate(0, -.0017, 0)
  // The untextured beans share the vertices at the ends and the UV seam.
  const seed = mergeVertices(new BufferGeometry().copy(sample).deleteAttribute('uv'), 1e-6)
  sample.dispose()
  // Stagger the rows and follow the taper down into the neck.
  const rings = far ? [[.223, .041, 23], [.214, .040, 22], [.203, .033, 19]]
    : [[.225, .043, 31], [.219, .043, 31], [.213, .042, 30], [.2075, .0378, 28],
      [.202, .0337, 25], [.1965, .0295, 22], [.191, .0253, 19]]
  for (const [h, r, count] of rings) for (let i = 0; i < count; i++) {
    const a = FULL * (i + .23 * random()) / count + h * 97
    const tilt = (h < .213 ? 2.2 : Math.PI / 2) + (random() - .5) * .46
    const g = seed.clone().rotateX(Math.PI * Math.round(random()) + random() - .5).rotateY((random() - .5) * 2.6).rotateX(tilt).rotateY(a)
    addBean(g.translate(r * Math.sin(a), y(h + (h < .213 ? .0017 : .0034) * (random() - .5)), r * Math.cos(a)), .35 + .65 * random())
  }
  const count = far ? 18 : 77
  for (let i = 0; i < count; i++) {
    const r = .041 * Math.sqrt((i + .5) / count), a = i * golden
    const g = seed.clone().rotateX(random() * FULL).rotateY(1.7 * i)
    addBean(g.translate(r * Math.cos(a), y(.2298 - .003 * r / .041), r * Math.sin(a)), .6 + .4 * random())
  }
  seed.dispose()
  all.add('Trim', turned([[0, y(.2375)], [.0496, y(.2375)], [.0505, y(.2385)], [.0505, y(.2425)], [.049, y(.244)], [.022, y(.2485)], [.0085, y(.2495)], [.0062, y(.251)], [.0062, y(.2525)], [.0085, y(.2545)], [.0088, y(.257)], [.0068, y(.2592)], [0, y(.26)]], segments))
  // The chute, and the fork a portafilter rests in.
  const points = { handle: [0, y(.148), .078], chute: [0, y(.16), .072] }
  const bend = [v(0, y(.1735), .026), v(0, y(.1735), .05), v(0, y(.17), .066), v(0, y(.1605), .072)]
  all.add('Metal', ...spout(bend, .0105, .0088, far ? 7 : 14, few))
  if (!far) {
    // A rolled lip just behind the open end. Follow the actual bend.
    const axis = new CatmullRomCurve3(bend).getTangentAt(1)
    const lip = turned([[.0102, -.0035], [.0116, -.0028], [.0118, -.001], [.0112, 0], [.0104, 0]], few)
    all.add('Metal', lip.applyQuaternion(new Quaternion().setFromUnitVectors(UP, axis)).translate(...bend.at(-1).toArray()))
  }
  // Folded fork. The 30 mm opening clears both outlets and bears against
  // the flat underside of the basket, 14.5 mm below its mounting point.
  const bevel = far ? 0 : .0006
  all.add('Metal', slab(.051, .014, .009, 0, y(.123), .034, bevel))
  for (const s of [-1, 1]) {
    const x = s * .019
    all.add('Metal', slab(.008, .0035, .061, x, y(.13), .0665, bevel),
      slab(.008, .0056, .004, x, y(.13), .097, bevel))
    if (!far) all.add('Trim', facing([[.002, 0], [.002, .001], [.0016, .0014], [0, .0014]], 8, s * .01, y(.13), .0385))
  }
  all.add('Trim', facing([[0, 0], [.0088, 0], [.0088, .002], [.0072, .0032], [0, .0036]], few, 0, y(.112), .0358))
  root.userData.points = points
  return {
    root: all.into(root, {
      Trim: coat(trim, 'Trim'), Column: coat(body, 'Column'), Metal: coat(metal, 'Metal'), Hopper: coat(hopper, 'Hopper'),
      Beans: coat('walnut', 'Beans', { color: far ? 0x422516 : 0x542a15, roughness: .68, vertexColors: !far })
    }),
    points
  }
}

// ── The milk jug ──

// Metres, base centre on the origin, +Y up, the handle toward +X and the lip toward -X, `lip` out and up.
export function jug(options = {}) {
  const { height: tip = .08, radius = .031, finish = 'steel', segments = 48 } = options
  check({ height: tip, radius, segments }, { height: [.07, .15], radius: [.028, .055], segments: [16, 128] })
  if (tip < 2 * radius) throw RangeError('The jug is too low for its width. Raise it or make it narrower.')
  // The lip rises 2 mm over the rim.
  const root = new Group(), wall = .001, height = tip - .002, k = height / .08
  root.name = 'Milk jug'
  // Outside, round the rim, and down inside. Its belly narrows to a neck under the rim.
  const side = y => radius + .001 * Math.sin(Math.PI * Math.min(1, y / (.046 * k))) - .0045 * smooth(y, .036 * k, .064 * k) + .001 * smooth(y, .068 * k, .08 * k)
  const heights = Array.from({ length: 15 }, (_, i) => .003 + (height - .0045) * i / 14)
  const profile = [[0, 0], [radius - .003, 0], [radius - .0008, .0008], ...heights.map(y => [side(y), y]), [side(height) - .0002, height - .0003], [side(height) - .0008, height], [side(height) - .0014, height - .0004],
    ...heights.toReversed().map(y => [side(y) - wall - .0006 * smooth(y, height - .006, height), y]), [radius - .0045, .0016], [0, .0014]]
  const shell = turned(profile, segments), p = shell.attributes.position, lip = [radius + .0065, tip]
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z)
    // Drawn out to a lip toward -X.
    const pull = smooth(y, .55 * height, height) ** 1.4 * Math.max(0, -x / Math.max(r, 1e-6)) ** 10
    if (r > radius * .5) p.setXYZ(i, x - pull * (lip[0] - side(height) + .0008), y + pull * (lip[1] - height), z * (1 - .3 * pull))
  }
  weld(shell, segments, profile.length)
  const neck = side(.86 * height), belly = side(.27 * height), out = radius + .55 * radius
  const loop = pipe([v(neck + .0001, .885 * height, 0), v(neck + .009, .89 * height, 0), v(out + .003, .83 * height, 0), v(out + .003, .62 * height, 0), v(out - .003, .4 * height, 0), v(belly + .004, .27 * height, 0), v(belly, .262 * height, 0)], .0028, 28, 8).scale(1, 1, 1.5)
  const all = parts()
  all.add('Body', shell)
  all.add('Handle', loop)
  const metal = coat(finish, 'Jug', finish === 'steel' && segments >= FAR ? { resolution: 128 } : {})
  all.into(root, { Body: metal, Handle: metal })
  // The inside radius at a height below the neck, for the milk in it.
  return { root, lip, inside: y => side(y) - wall }
}

// ── A roasted bean ──

const ROASTS = { light: [0x5c381c, .79], medium: [0x3a1f10, .76], dark: [0x2a1509, .7] }

// What is left of the silverskin in the crease, and how much of the crease it covers. A dark roast scorches it and sheds more of it.
const SILVERSKIN = { light: [0xe0c9a6, 1], medium: [0xb99a74, .88], dark: [0x8a6c4e, .76] }

// Smooth noise in space from 0 to 1, so that the grain is as fine on the back as on the face.
function grain() {
  const size = 16, random = noise(82), cell = Float32Array.from({ length: size ** 3 }, random), ease = t => t * t * (3 - 2 * t)
  const at = (x, y, z) => cell[(x & 15) + size * ((y & 15) + size * (z & 15))]
  // Askew, as its cells would otherwise show as squares along the bean.
  return (a, b, c) => {
    const x = .8 * a + .6 * b, r = .8 * b - .6 * a, y = .8 * r + .6 * c, z = .8 * c - .6 * r
    const [i, j, k] = [x, y, z].map(Math.floor), [u, w, q] = [x - i, y - j, z - k].map(ease)
    const line = (b, c) => at(i, b, c) + u * (at(i + 1, b, c) - at(i, b, c)), face = c => line(j, c) + w * (line(j + 1, c) - line(j, c))
    return face(k) + q * (face(k + 1) - face(k))
  }
}
// Fine pits and a slow change in tone for both colour and roughness, and the silverskin along the floor of the crease.
function roastMaps(roast) {
  const size = 256, colour = ROASTS[roast][0], [pale, kept] = SILVERSKIN[roast], near = grain()
  const rgb = new Uint8Array(4 * size * size), rough = new Uint8Array(rgb.length)
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const [x, y, z, , across] = beanSurface((row + .5) / size, 3 * (column + .5) / size), i = 4 * (row * size + column)
    const fine = near(110 * x, 110 * y, 110 * z), pit = smooth(.6 * near(70 * x + 5, 70 * y, 70 * z) + .4 * fine, .6, .9)
    const shade = .93 + .2 * near(7 * x, 7 * y, 7 * z) + .1 * (fine - .5) - .34 * pit
    // Torn along its edges, creased along its length, and darkest against the walls.
    const tear = near(30 * x, 3, 9) - .5 + .5 * (near(90 * x, 40 * z, 2) - .5)
    const edge = Math.abs(across) + .22 * tear, gone = smooth(near(6 * x + 2, 8, 1), kept - .12, kept + .1)
    const skin = smooth(edge, .66, .46) * (1 - gone) * smooth(Math.abs(2 * x), .97, .86)
    const fold = .62 + .4 * near(22 * x, 120 * z, 6) - .2 * fine, dim = 1 - .5 * smooth(Math.abs(across), 1.5, .8)
    for (const [k, shift] of [16, 8, 0].entries()) rgb[i + k] = Math.min(255, shade * dim * (colour >> shift & 255) * (1 - skin) + fold * (pale >> shift & 255) * skin)
    rgb[i + 3] = rough[i + 3] = 255
    rough[i + 1] = 214 + 41 * Math.max(pit, skin) - 14 * (1 - skin) * fine
  }
  const map = new DataTexture(rgb, size, size), roughnessMap = new DataTexture(rough, size, size)
  map.colorSpace = SRGBColorSpace
  for (const texture of [map, roughnessMap]) {
    texture.wrapS = RepeatWrapping
    texture.generateMipmaps = true
    texture.minFilter = LinearMipmapLinearFilter
    texture.magFilter = LinearFilter
    texture.needsUpdate = true
  }
  return { color: 0xffffff, map, roughnessMap, metalnessMap: roughnessMap }
}
// Metres, lying along X on the middle of its round back, the flat face with the crease up.
export function bean(options = {}) {
  const { length = .0105, roast = 'dark', segments = 24 } = options
  check({ length, segments }, { length: [.006, .02], segments: [8, 64] })
  if (!Object.hasOwn(ROASTS, roast)) throw RangeError('Unknown roast')
  const side = Math.max(6, Math.ceil(segments / 2)), close = segments >= FAR
  const shape = beanShape(length, close ? Math.ceil(1.5 * segments) : segments, side, close ? 2 * side : side)
  const [color, roughness] = ROASTS[roast], root = new Group()
  const mesh = new Mesh(shape, coat('walnut', 'Bean', { color, roughness, ...(close ? roastMaps(roast) : {}) }))
  root.name = 'Coffee bean'
  mesh.name = 'Bean'
  root.add(mesh)
  return { root }
}

/**
 * A point of a bean 1 long: `v` from end to end, and `t` round it, over the face from 0 to 2 with the crease at 1, then under
 * the back to 3. Returns x, y and z, how deep it is in the crease (0 to 1), and how far from its middle in half widths of it.
 */
function beanSurface(v, t) {
  const half = .385, back = .225, face = .1, fold = .085
  // Rounding can take the last angle past π, and a power of a sine below 0 is not a number.
  const x = -Math.cos(Math.PI * v), c = Math.max(0, Math.sin(Math.PI * v)), wide = half * c * (1 - .05 * x)
  if (t > 2) {
    const a = Math.PI * (t - 2)
    return [x / 2, back - back * c * Math.sin(a), wide * Math.cos(a), 0, 9]
  }
  // The crease wanders a little across the face and closes at the ends. The face is closest together in it.
  const middle = .11 * Math.sin(2.6 * x + .3) + .018 * Math.sin(9 * x + 1), k = t - 1
  const u = middle + Math.sign(k) * (1 - Math.sign(k) * middle) * Math.abs(k) ** 1.7
  const across = (u - middle) * wide / (.037 + .006 * Math.sin(5 * x + 2)), cut = Math.exp(-(across ** 4)) * (1 - x ** 10) * Math.min(1, c * 3)
  const wrinkle = .012 * Math.sin(24 * x + 5 * u) * Math.cos(9 * x - 6 * u) * c * (1 - Math.abs(u))
  return [x / 2, back + wrinkle + face * c ** .6 * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 3.4)) - fold * cut, wide * u, cut, across]
}
// Shared by the close-up and the small beans inside the hopper.
function beanShape(length, rows, side, under) {
  const around = 2 * side + under
  const turn = j => j > 2 * side ? 2 + (j - 2 * side) / under : j / side, at = (i, j) => beanSurface(i / rows, turn(j % around)).slice(0, 3)
  const position = [], uv = [], index = []
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= around; j++) {
    position.push(...at(i, j).map(n => n * length))
    uv.push(turn(j) / 3, i / rows)
    if (i === rows || j === around) continue
    const a = i * (around + 1) + j, b = a + around + 1
    if (i) index.push(a, a + 1, b)
    if (i < rows - 1) index.push(a + 1, b + 1, b)
  }
  const shape = new BufferGeometry()
  shape.setAttribute('position', new Float32BufferAttribute(position, 3))
  shape.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  shape.setIndex(index)
  shape.computeVertexNormals()
  // The same normal on both sides of the seam, and one for each end.
  const n = shape.attributes.normal, last = rows * (around + 1)
  for (let i = 0; i <= rows; i++) {
    const a = i * (around + 1), b = a + around, m = v(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
    n.setXYZ(a, ...m.toArray())
    n.setXYZ(b, ...m.toArray())
  }
  for (let j = 0; j <= around; j++) {
    n.setXYZ(j, -1, 0, 0)
    n.setXYZ(last + j, 1, 0, 0)
  }
  return shape
}
const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
// New normals after the shape was moved, the same on both sides of the seam.
function weld(g, segments, rows) {
  g.computeVertexNormals()
  const n = g.attributes.normal
  for (let j = 0; j < rows; j++) {
    const a = j, b = segments * rows + j, m = v(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
    n.setXYZ(a, ...m.toArray())
    n.setXYZ(b, ...m.toArray())
  }
}
