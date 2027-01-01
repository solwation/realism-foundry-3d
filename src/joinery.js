import { BoxGeometry, CatmullRomCurve3, CircleGeometry, Color, Float32BufferAttribute, Group, LatheGeometry, Mesh, MirroredRepeatWrapping, PlaneGeometry, SphereGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { material } from './materials.js'
import { pick, sheet } from './parquet.js'
import { limits, shine, smooth } from './slab.js'
import { grainUv, moulding, veneer } from './veneer.js'

const BRASS = { brass: [0xc98d46, 0x936337, 0x755630], steel: [0xa9b1b5, 0x828a8e, 0x6b7276] }
// Repeats of the brushed metal per metre, along the brush and across it.
const METAL = [1.5, 3]

function brushed(name, low) {
  const m = material('brass', { resolution: low ? 128 : 256, color: 0xffffff, vertexColors: true, metalness: .93, name })
  // The picture does not meet itself lengthwise. Mirrored, a long strip has no seam.
  for (const map of [m.map, m.roughnessMap]) map.wrapS = MirroredRepeatWrapping
  if (low) {
    m.roughnessMap.dispose()
    return Object.assign(m, { roughnessMap: null, metalnessMap: null, roughness: shine(.29, .7) })
  }
  const { data } = m.roughnessMap.image
  // Full blue lets one map carry both roughness and metalness in a GLB.
  for (let i = 0; i < data.length; i += 4) data.set([0, data[i + 1], 255], i)
  m.metalnessMap = m.roughnessMap
  return m
}
const lacquer = (low, gloss) => veneer({ name: 'lacquer', low, sheen: shine(low ? .22 : .2, gloss), vertexColors: true })

// Paint a part. share(i) is how much light vertex i catches and light(x, y, z) the room's own, as [r, g, b].
function lit(g, hex, share = () => 1, light) {
  const { position } = g.attributes, tint = new Color(hex).toArray(), rgb = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i), room = light?.(x, y, z)
    // Wood and metal are never one even tone.
    const k = share(i) * (.92 + .16 * sheet(x / .3 + 50, (y + z) / .3 + 50, 43))
    for (let j = 0; j < 3; j++) rgb[3 * i + j] = Math.min(1, tint[j] * (room ? room[j] : 1) * k)
  }
  return g.setAttribute('color', new Float32BufferAttribute(rgb, 3))
}

function add(root, name, pieces, surface) {
  const mesh = new Mesh(mergeGeometries(pieces.map(g => g.index ? g.toNonIndexed() : g)), surface)
  mesh.name = name
  root.add(mesh)
}
const block = (x0, x1, y0, y1, z0, z1, ease) => (ease ? new RoundedBoxGeometry(x1 - x0, y1 - y0, z1 - z0, 1, ease) : new BoxGeometry(x1 - x0, y1 - y0, z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)

// A raised panel's section from its frame to its field: [in from the opening, out from the plinth's face, light it catches].
// The slope up to the field is shallow and its edges are sharp, or it mirrors every bright wall.
const PANEL = [[0, -.015, 1], [.005, -.0115, 1.5], [.013, -.0155, 1.15], [.02, -.034, .5], [.028, -.043, .32],
  [.034, -.043, .5], [.034, -.043, .6], [.072, -.038, 1], [.072, -.038, 1.1], [.0755, -.028, 1.4]]
// The first rows are the moulding, the rest the panel that lies loose inside it.
const LOOSE = 6
const WOOD = {
  natural: { frame: 0x4b2412, panel: 0x5c301c, plinth: 0x4a2210 },
  light: { frame: 0x9a6b43, panel: 0xab7a50, plinth: 0x8d6039 },
  dark: { frame: 0x24130d, panel: 0x2c1912, plinth: 0x20110b }
}
const STILE = .045

/** The front of a counter, also a wall panelling: raised panels between stiles and rails on a plinth,
 * with brass lines, hooks for bags and the marks of shoes. It faces +Z. panel is the wished distance
 * between panels, from which the front gets a whole number of equal bays.
 * light(x, y, z) shades it by the room, as [r, g, b]. stools lists the x of the seats in front, where shoes scuff. */
export function counterFront({ width = 2.2, height = .92, depth = .3, plinth = .33, panel = .735, fittings = 'hooks', metal = 'brass', tone = 'natural', wear = .5, gloss = .7, detail = 'high' } = {}, { light, stools } = {}) {
  limits({ width, height, depth, plinth, panel, wear, gloss }, { width: [.6, 9.5], height: [.75, 2.6], depth: [.08, 1], plinth: [.08, .4], panel: [.4, 1.2], wear: [0, 1], gloss: [0, 1] })
  if (!['hooks', 'lines', 'none'].includes(fittings) || !Object.hasOwn(BRASS, metal) || !Object.hasOwn(WOOD, tone) || !['low', 'high'].includes(detail)) throw RangeError('Check fittings, metal, tone and detail')
  const low = detail === 'low', half = width / 2, face = depth / 2, count = Math.max(1, Math.round(width / panel)), bay = width / count
  const colour = WOOD[tone], frame = face - .015, proud = face - .0115, sunk = face - .043, bottom = plinth + .065, top = height - .0245, open = top - .0505
  // Without a room of its own it darkens a little toward the floor and under the top.
  light ??= (x, y) => Array(3).fill((.62 + .38 * smooth(y, .02, .55)) * (1 - .35 * smooth(y, top - .1, top)))
  const wood = [], brass = [], paint = (g, hex, share) => lit(g, hex, share, light)
  // Every part is its own piece of wood, with the grain along it.
  const part = (g, hex, { share, along = 'x' } = {}) => wood.push(paint(grainUv(g, along, wood.length), hex, share))
  const shiny = (g, share, along = 'x') => brass.push(paint(grainUv(g, along, brass.length, METAL), BRASS[metal][0], share))
  // Boards seen from the front: a sheet over the columns xs whose rows are [height, z, light caught].
  const run = (xs, section, hex, along) => {
    const g = new PlaneGeometry(1, 1, xs.length - 1, section.length - 1), { position } = g.attributes, row = i => section[section.length - 1 - Math.floor(i / xs.length)]
    for (let i = 0; i < position.count; i++) position.setXYZ(i, xs[i % xs.length], row(i)[0], row(i)[1])
    g.computeVertexNormals()
    part(g, hex, { share: i => row(i)[2], along })
  }

  // The carcass behind, and the ends of the frame.
  part(block(-half, half, 0, plinth, -face, face - .001), colour.plinth)
  part(block(-half, half, plinth, top, -face, sunk - .001), colour.plinth)
  part(block(-half, half, top, height, -face, face + .05, low ? 0 : .003), colour.plinth)
  for (const side of [-1, 1]) part(block(side < 0 ? -half : half - .02, side < 0 ? .02 - half : half, plinth, top, sunk - .001, frame - .0004), colour.frame, { along: 'y' })

  const xs = Array.from({ length: 2 * count + 1 }, (_, i) => i * bay / 2 - half), rub = 1 + 2.2 * wear
  run(xs, [[0, face, .8], [.3 * plinth, face, .9], [.67 * plinth, face, 1], [plinth - .012, face, 1.05]], colour.plinth)
  // The plinth's rounded cap, which every shoe has rubbed, up to the lower rail.
  run(xs, [[plinth - .012, face, .5], [plinth - .008, face - .02, .9], [plinth + .004, proud, rub], [plinth + .014, proud - .001, 1 + .64 * (rub - 1)], [plinth + .02, frame, .7]], colour.frame)
  run(xs, [[plinth + .02, frame, .8], [bottom, frame, 1]], colour.frame)
  // The upper rail, and a cove into the top.
  run(xs, [[open, frame, 1], [top, frame, 1]], colour.frame)
  run(xs, [[top - .016, frame, .8], [top - .012, face, 1.5], [top - .004, face + .012, 1.2], [top, face + .03, .6]], colour.frame)
  const middle = (bottom + open) / 2, tall = open - bottom, rows = [[bottom, frame, 1], [middle, frame, 1], [open, frame, 1]]
  for (let i = 0; i <= count; i++) {
    const x = i * bay - half
    run([Math.max(-half, x - STILE), Math.min(half, x + STILE)], rows, colour.frame, 'y')
    if (fittings !== 'none' && i && i < count) shiny(block(x - .0065, x + .0065, bottom - .015, open + .015, frame - .002, proud + .002, low ? 0 : .0015), undefined, 'y')
  }
  for (let i = 0; i < count; i++) {
    const x = (i + .5) * bay - half, w = bay - 2 * STILE, [inset, out] = PANEL.at(-1)
    // moulding faces down. Laid upright, down is toward the visitor. Its rows are pairs of corners, side after side.
    const upright = (rows, sides) => moulding(w, tall, rows.map(([inset, out]) => [inset, -out - face]), sides).rotateX(-Math.PI / 2).translate(x, middle, 0)
    const share = rows => i => rows[Math.floor(i / 2) % rows.length][2]
    // Four lengths of moulding meet in mitres. The raised panel inside them is one board, standing up.
    const frameRows = PANEL.slice(0, LOOSE), fieldRows = PANEL.slice(LOOSE), slope = upright(fieldRows), edge = slope.attributes.position.count
    for (let side = 0; side < 4; side++) part(upright(frameRows, [side]), colour.panel, { share: share(frameRows), along: side % 2 ? 'y' : 'x' })
    const field = new PlaneGeometry(w - 2 * inset, tall - 2 * inset, 1, 2).translate(x, middle, face + out)
    part(mergeGeometries([slope, field]), colour.panel, { share: i => i < edge ? share(fieldRows)(i) : 1, along: 'y' })
  }

  // Rubber dragged over the lower lacquer. Group marks around seats,
  // taper their ends and fade the rim back into the plinth.
  const seats = stools?.length ? stools : Array.from({ length: count }, (_, i) => (i + .5) * bay - half)
  for (let i = 0, n = Math.round((low ? 7.3 : 14.6) * width * wear); i < n; i++) {
    const r = k => pick(i, k, 51), at = seats[i % seats.length] + (r(1) - .5) * .46
    const x = Math.max(.05 - half, Math.min(half - .05, at)), y = Math.min(.17, plinth - .018) * (.25 + .65 * r(2))
    const mark = new CircleGeometry(1, 5), p = mark.attributes.position
    for (let j = 1; j <= 5; j++) p.setXY(j, p.getX(j) * (.5 + .5 * r(7 + j)), p.getY(j) * (.5 + .5 * r(12 + j)))
    p.copyAt(6, p, 1)
    const length = .009 + .039 * r(3), room = Math.min(y, plinth - .012 - y) - .006
    const tilt = (r(5) - .5) * Math.min(1.55, 2 * room / length)
    mark.scale(length, .0015 + .004 * r(4), 1).rotateZ(tilt).translate(x, y, face + .0008)
    part(mark, colour.plinth, { share: j => j ? .61 + .18 * r(j % 5 + 17) : .08 + .31 * r(6) })
  }

  if (fittings === 'hooks') {
    const y = top - .0275, hang = top - .0875, wire = .0042, reach = face + .03
    const bend = new CatmullRomCurve3([[y, frame], [y + .001, frame + .02], [y - .016, frame + .031], [hang + .014, frame + .024], [hang + wire, frame + .031], [hang + .012, reach - wire - .002], [hang + .024, reach - wire]].map(([h, z]) => new Vector3(0, h, z)))
    for (let i = 0; i < count; i++) {
      const x = (i + .5) * bay - half
      shiny(new TubeGeometry(bend, low ? 8 : 24, wire, low ? 4 : 10).translate(x, 0, 0), () => 1.6, 'y')
      shiny(new LatheGeometry([[.015, 0], [.015, .001], [.009, .005], [.0003, .006]].map(([r, h]) => new Vector2(r, h)), low ? 7 : 20).rotateX(Math.PI / 2).translate(x, y, frame), () => 1.5)
      shiny(new SphereGeometry(wire * 1.5, low ? 5 : 12, low ? 3 : 8).translate(x, hang + .025, reach - wire * 1.5), () => 1.7)
    }
  }
  const root = new Group()
  root.name = 'CounterFront'
  add(root, 'Joinery', wood, lacquer(low, gloss))
  if (brass.length) add(root, 'Fittings', brass, brushed(metal, low))
  return { root }
}

// The coffer's own moulding, up from the beams' sides to the panel: [in, up from the cross beams' underside].
const COFFER = [[0, .001], [.016, .025], [.03, .061], [.064, .075], [.07, .099], [.106, .125]]
const PAINT = { green: 0x16302b, cream: 0xb9a888, wine: 0x3a1218, wood: 0x4a2617 }

// Eight petals round a boss, hanging from y=0.
function rosette(low) {
  const profile = low ? [[.0003, -.03], [.034, -.012], [.07, -.022], [.12, 0]] : [[.0003, -.034], [.012, -.032], [.024, -.026], [.034, -.012], [.05, -.0185], [.064, -.022], [.082, -.0195], [.1, -.014], [.12, 0]]
  const g = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), low ? 16 : 48), at = g.attributes.position
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), z = at.getZ(i)
    if (Math.hypot(x, z) < .03) continue
    const petal = Math.abs(Math.cos(4 * Math.atan2(z, x))), out = .8 + .2 * Math.sqrt(petal)
    at.setXYZ(i, x * out, at.getY(i) * (.45 + .55 * petal), z * out)
  }
  g.computeVertexNormals()
  return g
}

/** A coffered ceiling. Its lowest beams touch Y=0 and it is seen from below. Main beams with a brass line run
 * along Z, lower ones cross them, and each square between has a stepped moulding, a painted panel, a brass line
 * and a rosette. coffer is the wished distance between beams, from which each side gets a whole number of
 * equal coffers. height is from the beams' underside to the top of the ceiling. */
export function cofferedCeiling({ width = 3.1, depth = 3, height = .28, coffer = 1.48, paint = 'green', metal = 'brass', gloss = .7, detail = 'high' } = {}, { light } = {}) {
  limits({ width, depth, height, coffer, gloss }, { width: [.9, 9.5], depth: [.9, 9.5], height: [.14, .6], coffer: [.9, 2.4], gloss: [0, 1] })
  if (!Object.hasOwn(PAINT, paint) || !Object.hasOwn(BRASS, metal) || !['low', 'high'].includes(detail)) throw RangeError('Check paint, metal and detail')
  const low = detail === 'low', main = .14, cross = .1, k = height / .28, [, line, trim] = BRASS[metal], ESPRESSO = 0x32170e
  const nx = Math.max(1, Math.round((width - main) / coffer)), nz = Math.max(1, Math.round((depth - cross) / coffer)), px = (width - main) / nx, pz = (depth - cross) / nz
  // Heights of the parts at the default size: brass line, main beams, cross beams, panels, top.
  const beam = .013 * k, across = .133 * k, panel = .258 * k, wood = [], brass = [], tint = (g, hex, share) => lit(g, hex, share, light)
  const part = (g, hex, along = 'x') => wood.push(tint(grainUv(g, along, wood.length), hex)), shiny = (g, hex, along = 'x') => brass.push(tint(grainUv(g, along, brass.length, METAL), hex))
  part(block(-width / 2, width / 2, panel, height, -depth / 2, depth / 2), 0x1e130f)
  for (let i = 0; i <= nx; i++) {
    const x = i * px - (width - main) / 2
    part(block(x - main / 2, x + main / 2, beam, panel + .005 * k, -depth / 2, depth / 2), ESPRESSO, 'z')
    shiny(block(x - .0375, x + .0375, 0, .016 * k, -depth / 2, depth / 2), line, 'z')
  }
  for (let j = 0; j <= nz; j++) {
    const z = j * pz - (depth - cross) / 2
    for (let i = 0; i < nx; i++) {
      const x = i * px - (width - main) / 2
      part(block(x + main / 2, x + px - main / 2, across, panel + .005 * k, z - cross / 2, z + cross / 2), ESPRESSO)
    }
  }
  const w = px - main, d = pz - cross, small = Math.min(1, Math.min(w, d) / .9), inset = .106 + .059 * small, bead = .012
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = (i + .5) * px - (width - main) / 2, z = (j + .5) * pz - (depth - cross) / 2, place = g => g.translate(x, 0, z)
    for (let side = 0; side < 4; side++) {
      const along = side % 2 ? 'z' : 'x'
      part(place(moulding(w, d, COFFER.map(([a, y]) => [a, across + y * k]), [side])), PAINT.wood, along)
      shiny(place(moulding(w - 2 * inset, d - 2 * inset, [[0, -.001], [.3 * bead, -.006], [.7 * bead, -.006], [bead, -.001]].map(([a, y]) => [a, panel + y]), [side])), trim, along)
    }
    const field = new PlaneGeometry(w - .2, d - .2, 2, 2).rotateX(Math.PI / 2).translate(0, panel - .001, 0)
    part(place(field), PAINT[paint])
    // Paint hides the grain: one even spot of the picture.
    if (paint !== 'wood') field.attributes.uv.array.fill(0)
    shiny(place(rosette(low).scale(small, k, small).translate(0, panel, 0)), trim)
  }
  const root = new Group()
  root.name = 'CofferedCeiling'
  add(root, 'Joinery', wood, lacquer(low, gloss))
  add(root, 'Brasswork', brass, brushed(metal, low))
  return { root }
}
