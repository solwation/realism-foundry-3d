import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { timberAt, timberDefaults } from './timber.js'
import { batch, finish, pixels } from './loft-parts.js'
import { headset, keyboard, mouse, panel, tower } from './loft-desk.js'

// Lunden's computer cabinet: 16 mm board, a flap hinged at its lower edge and a door hinged at the left.
const BOARD = .016, BACK = .008, LEGS = .1, LEG = .03, GAP = .003, DOOR = .42, HINGE = .7, SHELF = .4
const ARM = .24, EAR = .004, STAY = { y: .33, in: .05, flap: .3 }
const FLAP_OPEN = Math.PI / 2, DOOR_OPEN = Math.PI * 100 / 180

/** Board colours and how much of the grain shows. */
export const secretaryFinishes = {
  sonoma: [0xb7986f, 1], oak: [0xa5713e, 1], walnut: [0x6b4831, 1], white: [0xeeece6, 0], black: [0x2b2a2a, .5],
}

// Printed board, 1.6 m along the grain and 0.8 m across it. Every part is cut from its own place on the print.
const LONG = 1.6, WIDE = .8
function melamine(name, low) {
  const [hex, grain] = secretaryFinishes[name], base = new T.Color(hex), fresh = base.toArray()
  const roughness = name === 'white' ? .42 : .55
  if (!grain) return finish('Board', hex, roughness)
  const settings = { ...timberDefaults, grain: .011, fade: 0, wear: 0 }
  const map = pixels(low ? 256 : 1024, low ? 128 : 512, (u, v) => {
    const x = LONG * (u - .5), y = WIDE * (v - .5)
    const { color } = timberAt([x, y + .006 * Math.sin(5 * x + 9 * y), .008], [LONG, WIDE, BOARD, 7], settings, { fresh, detail: low ? .006 : .0015 })
    // The print is calmer than the wood it was photographed from.
    return new T.Color(...color.map((c, i) => fresh[i] + (1.19 * c - fresh[i]) * .62 * grain)).convertLinearToSRGB().multiplyScalar(255).toArray()
  })
  map.anisotropy = 8
  return finish('Board', 0xffffff, roughness, 0, { map })
}

// Axis is the grain's direction. An edge gets the strip of print beside it, as glued edging does.
function plank(size, axis, n, rounded) {
  const g = rounded ? mergeVertices(new RoundedBoxGeometry(...size, 1, .0012)) : new T.BoxGeometry(...size)
  const { position: p, normal, uv } = g.attributes, at = [0, 1, 2].map(k => (i => p.array[3 * i + k]))
  const across = [0, 1, 2].filter(k => k !== axis).sort((a, b) => size[b] - size[a]), [wide, thin] = across
  const spare = [Math.max(0, LONG - size[axis] - .02), Math.max(0, WIDE - size[wide] - .06)], pick = k => (n * k) % 1
  const u0 = .01 + size[axis] / 2 + spare[0] * pick(.618), v0 = .03 + size[wide] / 2 + spare[1] * pick(.755)
  for (let i = 0; i < p.count; i++) {
    const end = Math.abs(normal.array[3 * i + axis]) > .7, edge = Math.abs(normal.array[3 * i + wide]) > .7
    uv.setXY(i, (u0 + at[axis](i) + (end ? at[thin](i) : 0)) / LONG, (v0 + at[wide](i) + (edge ? at[thin](i) : 0)) / WIDE)
  }
  return g
}

// Two made-up desktops side by side in one picture: windows with text on the wide screen, one long page on the upright one.
function desktops(on) {
  const noise = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return n - Math.floor(n) }
  const ink = [[115, 199, 240], [195, 144, 231], [164, 203, 178], [130, 149, 184]]
  const text = (x, y, rows, seed) => {
    const row = Math.floor(y * rows), f = y * rows - row, indent = .05 + .06 * Math.floor(3 * noise(row, seed))
    return f > .3 && f < .62 && noise(row, seed + 1) > .16 && x > indent && x < indent + .16 + .5 * noise(row, seed + 2) && noise(Math.floor(x * 31), row + seed) > .16 && ink[Math.floor(4 * noise(row, seed + 3))]
  }
  const map = pixels(512, 256, (u, v) => {
    const y = 1 - v
    if (u < .5) {
      const x = 2 * u
      if (y < .045) return x < .2 || x > .9 ? [70, 88, 132] : [30, 42, 70]
      const inside = (a, b, c, d) => x > a && x < b && y > c && y < d
      if (inside(.03, .5, .09, .95)) return y < .125 ? [44, 58, 92] : text((x - .03) / .47, (y - .125) / .825, 24, 3) || [17, 23, 42]
      if (inside(.53, .97, .09, .42)) {
        const gx = (x - .53) / .44, gy = (y - .09) / .33, line = .55 + .2 * Math.sin(gx * 9) - .28 * gx
        return Math.abs(gy - line) < .02 ? [150, 200, 255] : gy > line ? [52, 84, 168] : [25, 35, 62]
      }
      if (inside(.53, .97, .46, .95)) {
        const r = (y - .46) / .49 * 7, f = r % 1, gx = (x - .53) / .44
        return f > .84 ? [17, 23, 42] : f > .3 && f < .5 && gx > .05 && gx < .3 + .5 * noise(Math.floor(r), 9) ? [146, 184, 232] : Math.floor(r) % 2 ? [30, 41, 69] : [38, 53, 83]
      }
      // A dusk sky behind the windows.
      return [38 + 46 * y, 44 + 20 * y, 92 + 30 * y]
    }
    const x = 2 * u - 1
    if (y < .03) return [44, 58, 92]
    return x < .07 ? [24, 32, 56] : text((x - .07) / .93, (y - .03) / .97, 54, 20) || [17, 23, 42]
  })
  return on ? finish('Screens', 0x181818, .25, 0, { map, emissive: 0xffffff, emissiveMap: map }) : finish('Screens', 0x07080a, .18, .1)
}

// Blue light on the cabinet's back from the strip under its top.
function wash() {
  const map = pixels(32, 32, (u, v) => {
    const side = Math.sin(Math.PI * u) ** .6, down = Math.max(0, v) ** 1.6
    return [66, 109, 255, 150 * side * down * (1 - Math.max(0, v - .93) / .07 * .4)]
  })
  return finish('Wash', 0x000000, 1, 0, { emissive: 0xffffff, emissiveMap: map, map, transparent: true, depthWrite: false })
}

function layout({ width: w, height: h, depth: d }) {
  const front = d / 2 - BOARD, back = -d / 2, inside = back + BACK, left = -w / 2 + BOARD, right = w / 2 - BOARD
  const divider = -w / 2 + DOOR, middle = (divider + right) / 2, floor = HINGE + BOARD, under = LEGS + BOARD
  return { w, h, d, front, back, inside, left, right, divider, middle, floor, under, ceiling: h - BOARD,
    flap: { at: [0, HINGE, d / 2], size: [w - 2 * GAP, h - HINGE - GAP, BOARD] },
    door: { at: [-w / 2 + GAP, LEGS + GAP, d / 2], size: [DOOR - 1.5 * GAP, HINGE - LEGS - 2 * GAP, BOARD] } }
}

function carcass(root, L, board, dark, low) {
  const { add, box, join } = batch(root, low)
  let n = 0
  const shelf = (x0, x1, y, z0, z1, rounded) => add(board, plank([x1 - x0, BOARD, z1 - z0], 0, ++n, rounded && !low).translate((x0 + x1) / 2, y + BOARD / 2, (z0 + z1) / 2))
  const wall = (x, y0, y1, z0, z1, rounded) => add(board, plank([BOARD, y1 - y0, z1 - z0], 1, ++n, rounded && !low).translate(x, (y0 + y1) / 2, (z0 + z1) / 2))
  for (const s of [-1, 1]) wall(s * (L.w - BOARD) / 2, LEGS, L.h, L.back, L.front, true)
  for (const y of [LEGS, L.ceiling]) shelf(L.left, L.right, y, L.back, L.front, true)
  shelf(L.left, L.right, HINGE, L.inside, L.front)
  shelf(L.divider + BOARD / 2, L.right, SHELF, L.inside, L.front)
  for (const x of [L.divider, L.middle]) wall(x, L.under, HINGE, L.inside, L.front)
  add(board, plank([L.right - L.left, L.ceiling - L.under, BACK], 0, ++n).translate(0, (L.under + L.ceiling) / 2, L.back + BACK / 2))
  // A steel frame: four square legs under two rails.
  for (const x of [-1, 1]) {
    for (const z of [L.back + LEG, L.front - LEG]) box(dark, LEG, LEGS, LEG, x * (L.w / 2 - LEG), LEGS / 2, z, .002)
    box(dark, .018, .018, L.front - L.back - 3 * LEG, x * (L.w / 2 - LEG), LEGS - .009, (L.back + L.front) / 2)
  }
  for (const z of [L.back + LEG, L.front - LEG]) box(dark, L.w - 3 * LEG, .018, .018, 0, LEGS - .009, z)
  join()
}

function fronts(root, L, board, dark, steel, low) {
  const leaf = (name, { at, size }, axis, n) => {
    const group = new T.Group()
    group.name = name
    group.position.set(...at)
    root.add(group)
    return { group, size, ...batch(group, low), leaf: (x, y) => plank(size, axis, n, !low).translate(x, y, -BOARD / 2) }
  }
  const grip = ({ box, rod }, x, y, upright) => {
    const [w, h] = upright ? [.011, .32] : [.14, .011]
    box(dark, w, h, .009, x, y, .0235, .002)
    for (const s of [-1, 1]) rod(dark, .0035, [x + (upright ? 0 : s * .05), y + (upright ? s * .128 : 0), -.001], [x + (upright ? 0 : s * .05), y + (upright ? s * .128 : 0), .0205])
  }
  const flap = leaf('Flap', L.flap, 0, 31), [fw, fh] = flap.size
  flap.add(board, flap.leaf(0, fh / 2))
  grip(flap, 0, fh - .08, false)
  // Ears for the stays, and three hinges let into the lower edge.
  for (const s of [-1, 1]) flap.box(steel, .012, .034, .004, s * (L.right - .012), STAY.flap, -BOARD - .002)
  for (const x of low ? [] : [-.38, 0, .38]) flap.rod(steel, .0035, [x * fw - .03, 0, -.0035], [x * fw + .03, 0, -.0035])
  flap.join()
  const door = leaf('Door', L.door, 1, 47), [dw, dh] = door.size
  door.add(board, door.leaf(dw / 2, dh / 2))
  grip(door, dw - .04, dh * .72, true)
  for (const y of low ? [] : [.09, dh - .09]) {
    door.box(steel, .046, .05, .004, .028, y, -BOARD - .002, .0015)
    door.rod(steel, .0035, [0, y - .025, -.0035], [0, y + .025, -.0035])
  }
  door.join()
  // Two folding arms hold the open flap. Each arm turns about its own end.
  for (const [s, side] of [[-1, 'Left'], [1, 'Right']]) {
    let parent = root
    for (const part of ['Stay', 'StayArm']) {
      const arm = new T.Group(), { box, rod, join } = batch(arm, low)
      arm.name = part + side
      arm.position.set(...(part === 'Stay' ? [s * (L.right - .006), HINGE + STAY.y, L.front - STAY.in] : [-s * EAR, ARM, 0]))
      box(steel, .003, ARM + .012, .012, 0, ARM / 2, 0, .001)
      rod(steel, .005, [-.0035, 0, 0], [.0035, 0, 0])
      join()
      parent.add(arm)
      parent = arm
    }
  }
}

// The tower, both screens and the small things, made for the loft bed's desk where they are the same.
function station(root, L, on, low) {
  const dark = finish('Graphite', 0x191d27, .45, .26), silver = finish('Aluminium', 0x9197a3, .32, .78), rubber = finish('Mat', 0x0b0c0f, .92)
  const glow = on ? finish('Ice', 0xb8edff, .41, 0, { emissive: 0x42c8ee }) : finish('Ice', 0x343a44, .45)
  const rose = on ? finish('Rose', 0xe6a6f2, .4, 0, { emissive: 0xc23fe0 }) : finish('Rose', 0x343a44, .45)
  const screen = desktops(on), area = name => { const g = new T.Group(); g.name = name; root.add(g); return g }
  const place = (parent, name, x, y, z) => { const g = new T.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); return g }

  const upper = area('Station'), zs = L.back + .1, f = L.floor
  const monitors = [['Monitor', L.left + .368, .29, .66, .38, 0], ['UprightMonitor', L.right - .218, Math.min(.35, L.ceiling - f - .29), .3, .54, .5]]
  for (const [name, x, y, w, h, half] of monitors) {
    const group = place(upper, name, x, f, zs), { add, box, rod, join } = batch(group, low), up = g => g.translate(0, y, .012)
    up(box(dark, w, h, .016, 0, 0, -.006, .004))
    box(dark, .11, .11, .016, 0, y, -.008)
    panel(add, up, dark, w, h, .012, .008, 1, screen)
    box(silver, .2, .008, .15, 0, .004, -.012, .003)
    rod(silver, .013, [0, .006, -.032], [0, y + .03, -.032])
    box(dark, .03, .05, .024, 0, y, -.024)
    join()
    const uv = group.children.find(m => m.material === screen).geometry.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2 + half)
  }
  const mainTop = .29 + .19, main = monitors[0][1]
  const extras = place(upper, 'Accessories', 0, f, 0), { add, box, rod, join } = batch(extras, low), depth = L.front - L.inside
  box(dark, .088, .022, .024, main, mainTop + .011, zs + .008, .006)
  rod(silver, .0075, [main, mainTop + .011, zs + .018], [main, mainTop + .011, zs + .022])
  // A ring light on a clip at the top of the wide screen.
  const lx = main + .17, ly = Math.min(mainTop + .105, L.ceiling - f - .075)
  add(on ? finish('Lamp', 0xfff4e2, .5, 0, { emissive: 0xffe6c4, emissiveIntensity: .9 }) : silver, new T.TorusGeometry(.053, .007, low ? 5 : 10, low ? 18 : 40).translate(lx, ly, zs + .006))
  box(dark, .026, .018, .026, lx, mainTop + .004, zs + .004, .003)
  if (ly - .06 > mainTop + .013) rod(dark, .004, [lx, mainTop + .012, zs + .006], [lx, ly - .057, zs + .006])
  const mat = [Math.min(.9, L.right - L.left - .1), Math.min(.22, depth * .5)], zk = L.front - .012 - mat[1] / 2
  box(rubber, mat[0], .003, mat[1], -.02, .0015, zk, .001)
  // A light under the front of the cabinet's top, and a charger and a puck on the floor.
  box(glow, L.right - L.left - .03, .007, .009, 0, L.ceiling - f - .0035, L.front - .025)
  for (const [x, z, r, h] of [[L.right - .06, L.front - .055, .034, .016], [L.right - .1, L.front - .155, .024, .024]]) {
    add(dark, new T.CylinderGeometry(r * .94, r, h, low ? 12 : 32).translate(x, h / 2, z))
    const ring = new T.TorusGeometry(r * .72, .0012, low ? 3 : 6, low ? 12 : 32)
    add(glow, ring.rotateX(Math.PI / 2).translate(x, h, z))
  }
  join()
  keyboard(place(upper, 'Keyboard', main, f + .003, zk), low, dark, silver, glow, 19)
  mouse(place(upper, 'Mouse', main + .32, f + .003, zk), low, dark, rose)
  if (on) {
    const light = new T.Mesh(new T.PlaneGeometry(L.right - L.left, L.ceiling - f), wash())
    light.name = 'Wash'
    light.position.set(0, (L.ceiling + f) / 2, L.inside + .002)
    upper.add(light)
  }

  const lower = area('Computer'), size = 1.25, pc = place(lower, 'Tower', (L.left + L.divider) / 2, L.under, L.front - .2)
  tower(pc, low, dark, silver, glow)
  pc.scale.setScalar(size)
  const inner = batch(place(pc, 'InnerRings', 0, 0, 0), low)
  for (const y of [.071, .178, .285]) inner.add(rose, new T.TorusGeometry(.036, .0016, low ? 3 : 6, low ? 14 : 28).translate(0, y, .1155))
  inner.join()

  const open = area('Shelves'), columns = [(L.divider + L.middle) / 2, (L.middle + L.right) / 2], zf = L.front - .1
  for (const [i, x] of columns.entries()) {
    const speaker = batch(place(open, 'Speaker' + (i ? 'Right' : 'Left'), x, L.under, zf), low), cone = (r, y, deep) => {
      speaker.add(silver, new T.TorusGeometry(r, .003, low ? 4 : 8, low ? 16 : 40).translate(0, y, .0605))
      speaker.add(rubber, new T.LatheGeometry([[0, deep * .4], [r * .3, deep * .55], [r * .42, 0], [r * .8, deep], [r, deep * .8]].map(([a, b]) => new T.Vector2(Math.max(a, 1e-4), b)), low ? 16 : 40).rotateX(Math.PI / 2).translate(0, y, .0605))
    }
    speaker.box(dark, .125, .2, .12, 0, .103, 0, .006)
    for (const s of [-.045, .045]) speaker.box(rubber, .02, .006, .09, s, .003, 0)
    cone(.045, .072, .006)
    cone(.02, .156, .004)
    speaker.join()
  }
  const amp = batch(place(open, 'Amplifier', columns[0], SHELF + BOARD, zf), low)
  amp.box(silver, .17, .045, .12, 0, .0275, 0, .004)
  amp.box(rubber, .15, .005, .1, 0, .0025, 0)
  amp.rod(dark, .014, [.05, .0285, .058], [.05, .0285, .072])
  amp.box(glow, .03, .003, .002, -.045, .03, .0605)
  amp.join()
  headset(place(open, 'Headphones', columns[1], SHELF + BOARD, zf), low, dark, silver, glow)
}

/** Open or close the flap and the door, from 0 to 1. Works on a loaded GLB too. Leave one out to keep it as it is. */
export function openSecretary(root, { flap, door } = {}) {
  const cabinet = root.getObjectByName('Secretary'), { options, surfaces, desk } = cabinet.userData
  for (const v of [flap, door]) if (v !== undefined && !(v >= 0 && v <= 1)) throw RangeError('Check flap and door')
  if (door !== undefined) cabinet.getObjectByName('Door').rotation.set(0, -door * DOOR_OPEN, 0)
  if (flap !== undefined) {
    const a = flap * FLAP_OPEN, L = layout(options)
    cabinet.getObjectByName('Flap').rotation.set(a, 0, 0)
    // The stay goes from a point on the side to a point on the flap. Its elbow folds down into the cabinet.
    const from = [HINGE + STAY.y, L.front - STAY.in], [u, v] = [STAY.flap, -BOARD - .008]
    const to = [HINGE + u * Math.cos(a) - v * Math.sin(a), L.d / 2 + u * Math.sin(a) + v * Math.cos(a)]
    const reach = Math.hypot(to[0] - from[0], to[1] - from[1]), lean = Math.atan2(to[1] - from[1], to[0] - from[0])
    const bend = Math.acos(Math.min(1, reach / (2 * ARM)))
    for (const side of ['Left', 'Right']) {
      cabinet.getObjectByName('Stay' + side).rotation.set(lean + bend, 0, 0)
      cabinet.getObjectByName('StayArm' + side).rotation.set(-2 * bend, 0, 0)
    }
    cabinet.userData.surfaces = [...surfaces.filter(s => s.part !== 'Flap'), ...(flap === 1 ? [desk] : [])]
  }
  return cabinet.userData
}

/** A writing cabinet with a flap that folds down to a desk, a door, four open compartments and steel legs. */
export function secretary({
  width = 1.1, height = 1.4, depth = .45, board = 'sonoma', flap = 0, door = 0, computer = 'none', power = 'on', detail = 'high'
} = {}, { wood } = {}) {
  for (const [v, low, high] of [[width, 1.1, 1.5], [height, 1.35, 1.6], [depth, .4, .6], [flap, 0, 1], [door, 0, 1]]) if (!(v >= low && v <= high)) throw RangeError('Check size, flap and door')
  if (!Object.hasOwn(secretaryFinishes, board) || !['none', 'desktop'].includes(computer) || !['on', 'off'].includes(power) || !['low', 'high'].includes(detail)) throw RangeError('Check board, computer, power and detail')
  const root = new T.Group(), low = detail === 'low', L = layout({ width, height, depth })
  root.name = 'Secretary'
  const sheet = wood ?? melamine(board, low), dark = finish('Powdercoat', 0x1b1c1f, .5, .4), steel = finish('Nickel', 0xa9abad, .34, .85)
  carcass(root, L, sheet, dark, low)
  fronts(root, L, sheet, dark, steel, low)
  if (computer === 'desktop') station(root, L, power === 'on', low)
  const top = { part: 'Top', x0: -width / 2 + .02, x1: width / 2 - .02, z0: L.back + .02, z1: L.front - .02, y: height }
  const [fw, fl] = L.flap.size, desk = { part: 'Flap', x0: -fw / 2 + .03, x1: fw / 2 - .03, z0: depth / 2 + .03, z1: depth / 2 + fl - .03, y: HINGE + BOARD }
  Object.assign(root.userData, { options: { width, height, depth }, surfaces: [top], desk,
    footprint: [{ x0: -width / 2, x1: width / 2, z0: -depth / 2, z1: depth / 2, solid: true }] })
  openSecretary(root, { flap, door })
  return { root, flap: root.getObjectByName('Flap'), door: root.getObjectByName('Door'), open: state => openSecretary(root, state) }
}
