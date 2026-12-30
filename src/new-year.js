import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DecorBatch, surface } from './decor.js'
import { letters } from './neon.js'
import { fireworks } from './fireworks.js'

const foil = [0xe8c25a, 0xc9ccd2, 0xd9a3b6, 0xe8eef4]

/** Foil confetti scattered over a surface, catching the light at
 *  slightly different tilts. */
function confetti(decor, x0, x1, y, z0, z1, count) {
  for (let i = 0; i < count; i++) {
    const g = new THREE.PlaneGeometry(.009, .006)
      .rotateZ(Math.PI * decor.random()).rotateX(-Math.PI / 2 + .5 * (decor.random() - .5))
      .translate(x0 + (x1 - x0) * decor.random(), y + .002, z0 + (z1 - z0) * decor.random())
    decor.place(g, decor.tinsel, decor.foil[i % decor.foil.length])
  }
}

/** A curled foil streamer hanging `length` metres from `top`, twisting as it falls. */
function streamer(decor, top, length, color, drift = 0, width = .011) {
  const phase = 6.283 * decor.random()
  const turns = 2.4 * Math.max(1, length / .3)
  const steps = Math.round((decor.compact ? 5 : 14) * turns)
  const curl = []
  for (let k = 0; k <= steps; k++) {
    const t = k / steps
    const a = phase + t * 6.283 * turns
    const r = .016 * t
    curl.push(new THREE.Vector3(top.x + drift * Math.sin(t * Math.PI / 2) + r * Math.cos(a), top.y - length * t, top.z + r * Math.sin(a)))
  }
  decor.ribbon(curl, color, width, 1.25 * turns, 0, false, true)
}
const balloonColors = [
  [0xd9a845, 'mirror'], [0xf1e6d0, 'latex'], [0x20222e, 'latex'], [0xd5d9e0, 'mirror'], [0xe0b7a4, 'latex'], [0xc98f2e, 'latex'],
]
const BALLOON_ROOM = [[0, 1.065], [.74, .6], [1.31, .14]]
/** Moves a bunch's balloons apart until they only touch: they were laid out into one another, and each cut a straight
 *  line in the next. `tie` says where a mouth points, `hold` keeps a middle where there is room for it. */
function touching(bunch, tie, hold) {
  const apart = new THREE.Vector3(), other = new THREE.Vector3()
  for (let round = 0; round < 400; round++) {
    let moved = 0
    bunch.forEach(tie)
    for (let i = 0; i < bunch.length; i++) for (let j = 0; j < i; j++) {
      const a = bunch[i], b = bunch[j]
      for (const [alongA, wideA] of BALLOON_ROOM) for (const [alongB, wideB] of BALLOON_ROOM) {
        apart.copy(a.at).addScaledVector(a.mouth, alongA * a.r).sub(other.copy(b.at).addScaledVector(b.mouth, alongB * b.r))
        const far = apart.length(), short = wideA * a.r + wideB * b.r - far
        if (short <= 1e-5) continue
        moved = Math.max(moved, short)
        apart.multiplyScalar(short / 2 / far)
        a.at.add(apart)
        b.at.sub(apart)
      }
    }
    for (const { at } of bunch) hold(at)
    if (moved < 1e-5) break
    if (round === 399) throw Error('Balloon packing failed')
  }
  bunch.forEach(tie)
}

/** Draw a balloon and return its ribbon attachment. */
function balloon(decor, { at, r, mouth }, kind) {
  const [color, finish] = decor.colors[kind % decor.colors.length]
  const g = new THREE.SphereGeometry(r, decor.compact ? 12 : 48, decor.compact ? 8 : 32)
  const { position: pos, normal } = g.attributes
  for (let i = 0; i < pos.count; i++) {
    // Drawn out toward the mouth, as a blown balloon is.
    const v = Math.max(0, -pos.getY(i) / r)
    const slim = 1 - .2 * v * v
    // Transform the original radial normal by the inverse transpose of
    // the stretch. Averaging the split seam independently leaves a crease.
    const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i)
    const dy = (ny - .4 * v * (nx * nx + nz * nz) / slim) / (1.06 + .6 * v * v)
    const length = Math.hypot(nx / slim, dy, nz / slim)
    normal.setXYZ(i, nx / slim / length, dy / length, nz / slim / length)
    pos.setXYZ(i, pos.getX(i) * slim, pos.getY(i) * (1.06 + .2 * v * v), pos.getZ(i) * slim)
  }
  const knot = new THREE.ConeGeometry(r * .11, r * .16, decor.compact ? 6 : 16, 1, true).translate(0, -r * 1.31, 0)
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), mouth)
  const tied = at.clone().addScaledVector(mouth, r * 1.3)
  // The rubber is thicker, so darker, by the mouth.
  const shade = (p) => 1 - .45 * Math.exp(-p.distanceTo(tied) / (.32 * r))
  for (const part of [g, knot]) decor.place(part.applyQuaternion(turn).translate(at.x, at.y, at.z), decor[finish], color, shade)
;(decor.root.userData.balloons ??= []).push({ at: at.clone(), r, mouth: mouth.clone() })
  return tied
}

/** `count` balloons tied to the front of a pilaster, `size` as big as the
 *  lounges', fanned out from the knot along `out`. */
function balloonCluster(decor, at, out, size, count, kind) {
  const bunch = Array.from({ length: count }, (_, i) => {
    const a = 2.4 * i + kind, k = .85 * Math.sqrt((i + .6) / count)
    const r = size * (.115 + .02 * decor.random()) * (count > 3 ? .8 : .92)
    const dir = new THREE.Vector3(k * Math.cos(a), k * Math.sin(a), 0).add(out).normalize()
    return { at: at.clone().addScaledVector(dir, r * 1.3 + size * .018 * count), r, mouth: dir.negate() }
  })
  touching(bunch, ({ at: middle, mouth }) => mouth.copy(at).sub(middle).normalize(), middle => { middle.z = Math.max(middle.z, at.z + size * .11) })
  bunch.forEach((each, i) => {
    const tied = balloon(decor, each, i + kind)
    decor.ribbon([tied, tied.clone().lerp(at, .5), at], decor.foil[(i + kind) % decor.foil.length], .004, 1)
    decor.piece?.('Balloon', i, at)
  })
  for (const i of [-1, 1]) {
    streamer(decor, at, size * (.3 + .2 * decor.random()), decor.foil[(i + 1 + kind) % decor.foil.length], .07 * i)
    decor.piece?.('Streamer', i + 1, at)
  }
}

/** Helium balloons floating over a window post, their ribbons tied at its sill. `frame` puts the knot there: +X along the
 *  window and +Z out into the room. */
function balloonBouquet(decor, count, kind, frame = null) {
  const tie = new THREE.Vector3(0, 0, 0), inRoom = p => frame ? p.clone().applyMatrix4(frame) : p
  const bunch = Array.from({ length: count }, (_, i) => {
    const r = .115 + .02 * decor.random()
    const a = 2.4 * i + kind, k = Math.sqrt((i + .4) / count)
    return { at: new THREE.Vector3(.25 * k * Math.cos(a), 1.34 + .26 * k * Math.sin(a), .16 + .05 * (i % 2)), r, mouth: new THREE.Vector3(0, -1, 0) }
  })
  // Clear of the glass, under the head rail, and no further out into the lounge than the guests' heads leave free.
  touching(bunch, ({ at, mouth }) => mouth.set(-.5 * at.x, -1, -.03).normalize(),
    at => at.set(at.x, THREE.MathUtils.clamp(at.y, 1.04, 1.62), THREE.MathUtils.clamp(at.z, .16, .23)))
  bunch.forEach(({ at, r, mouth }, i) => {
    const tied = at.clone().addScaledVector(mouth, r * 1.3)
    const middle = tied.clone().lerp(tie, .5).add(new THREE.Vector3(0, -.03, .035 * Math.sin(2.4 * i + kind)))
    balloon(decor, { at: inRoom(at), r, mouth: frame ? mouth.clone().transformDirection(frame) : mouth }, i + kind)
    decor.ribbon([tied, middle, tie].map(inRoom), decor.foil[(i + kind) % decor.foil.length], .005, 2)
    decor.piece?.('Balloon', i, tie)
  })
}

/** The parts, for a host that hangs them in its own scene. Each draws into the host's batch: `place` and `ribbon` as in
 *  `DecorBatch`, `random`, `compact`, `root`, the materials `tinsel`, `latex` and `mirror`, and the colours `foil` and
 *  `colors` (`newYearColours`). `piece(name, index, pivot)` is called after each balloon and streamer, if there. */
export const newYearParts = { confetti, streamer, balloon, balloonCluster, balloonBouquet }
export const newYearColours = { foil, balloons: balloonColors }

class Party extends DecorBatch {
  tinsel = surface('Cut foil', .26, .67, { side: THREE.DoubleSide })
  cloth = this.compact ? this.tinsel : surface('Cut foil', .19, .85, { side: THREE.DoubleSide })
  latex = surface('Latex', .29, .06)
  mirror = surface('Mylar', .19, .75)

  piece(name, index, pivot) {
    const group = new THREE.Group()
    group.name = name + '-' + index
    group.position.copy(pivot)
    for (const [mat, pieces] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(pieces), mat)
      mesh.name = group.name + '-' + mat.name
      group.add(mesh)
    }
    this.parts.clear()
    this.root.add(group)
    return group
  }
}

const palettes = {
  original: null,
  midnight: [0x476add, 0xdce9ff, 0x824ada, 0x75edff],
  rose: [0xfc4667, 0xffb58a, 0xf57daf, 0xffdda0],
  gold: [0xefac35, 0xffecb2, 0xc3821a, 0xffce65],
}

export function newYear({
  piece = 'cluster', count = 6, seed = 571, colour = 'original', size = 1,
  detail = 'high', text = 'HAPPY\nNEW YEAR', scatter = 96,
} = {}) {
  if (!Object.hasOwn(palettes, colour) || !['low', 'high'].includes(detail) ||
      !Number.isInteger(seed) || seed < 0 || seed > 65535 ||
      !Number.isInteger(count) || count < 1 || count > 10 ||
      !Number.isInteger(scatter) || scatter < 12 || scatter > 240 ||
      !Number.isFinite(size) || size < .5 || size > 2 ||
      typeof text !== 'string' || text.length > 48) throw RangeError('Check New Year options')

  const decor = new Party(seed, detail === 'low')
  const { root } = decor, palette = palettes[colour], zero = new THREE.Vector3()
  decor.foil = palette ?? foil
  decor.colors = balloonColors.map(([tint, finish], i) => [palette ? palette[i % palette.length] : tint, finish])
  let sample
  switch (piece) {
    case 'cluster': balloonCluster(decor, zero, new THREE.Vector3(.12, .75, .55), .6, count, 0); break
    case 'bouquet': balloonBouquet(decor, count, 0); break
    case 'streamers':
      for (let i = 0; i < count; i++) {
        streamer(decor, zero, .3 + .24 * decor.random(), decor.foil[i % decor.foil.length])
        decor.piece('Streamer', i, new THREE.Vector3(.065 * i, 0, 0))
      }
      break
    case 'confetti': {
      // Keep sparse handfuls together without changing the foil size.
      const span = Math.sqrt(Math.min(1, scatter / 96))
      confetti(decor, -.22 * span, .22 * span, 0, -.14 * span, .14 * span, scatter)
      decor.piece('Confetti', 0, zero)
      break
    }
    case 'letters': sample = letters(decor, text, palette); break
    case 'fireworks': sample = fireworks(decor, count, palette); break
    default: throw RangeError('Unknown New Year piece')
  }
  root.name = 'NewYear-' + piece
  const box = new THREE.Box3().setFromObject(root, true)
  const base = box.getCenter(new THREE.Vector3()).setY(box.min.y)
  for (const child of root.children) child.position.sub(base)
  for (const b of root.userData.balloons ?? []) b.at.sub(base)
  root.scale.setScalar(size)
  root.updateMatrixWorld(true)
  if (!sample) return { root }
  return { root, setTime(seconds) {
    if (seconds !== null && (!Number.isFinite(seconds) || seconds < 0)) throw RangeError('Check elapsed seconds')
    sample(seconds)
  } }
}
