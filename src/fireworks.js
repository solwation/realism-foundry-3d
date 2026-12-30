import * as THREE from 'three'
import { halo, haloMap } from './neon.js'

/** How quickly the air stops a spark (1/s). */
export const DRAG = 2.4
const rise = .9, period = 5.1

/**
 * The types. `life` (s) until the last spark is out, `trail` (s) of its own
 * way each spark draws behind it, `droop` (m/s) how fast it comes to fall,
 * `ring`: one flat ring seen at a slant instead of a ball.
 */
export const KINDS = {
  peony: { life: 2.8, trail: .24, droop: .035, ring: false },
  chrysanthemum: { life: 3.1, trail: .45, droop: .045, ring: false },
  willow: { life: 4.2, trail: 1.1, droop: .075, ring: false },
  ring: { life: 2.5, trail: .24, droop: .035, ring: true },
}

/** Linear RGB, never fully saturated: burning salts are bright, not neon. */
export const PALETTE = {
  gold: [1, .43, .08], red: [1, .09, .05], green: [.13, 1, .2], blue: [.13, .34, 1],
  violet: [.62, .15, 1], white: [1, .84, .62], rose: [1, .2, .36], teal: [.08, .8, .72],
}

/** Outer colour and heart. A willow is always gold. */
export const PAIRS = [
  ['gold', 'white'], ['red', 'gold'], ['green', 'white'], ['blue', 'white'], ['violet', 'teal'], ['white', 'red'],
  ['rose', 'gold'], ['teal', 'violet'], ['red', 'white'], ['gold', 'green'],
]

/** How far a spark has come of its way, and fallen (m), `age` s after the
 *  burst. The shader's own terms (`firework-sky.js`). */
export function sparkOut(age) {
  return 1 - Math.exp(-DRAG * Math.max(0, age))
}
export function sparkFall(kind, age) {
  return KINDS[kind].droop * (Math.max(0, age) - sparkOut(age) / DRAG)
}


// A burst shares one buffer. Each spark has a pointed head and a tapered
// trail; the four shoulders are perpendicular to its flight. No camera required.
function shell(decor, kind, pair, top, radius, index, map) {
  const { life, trail, ring } = KINDS[kind]
  const origin = new THREE.Vector3(.2 * decor.random() - .1, -top.y, 0)
  const sparks = decor.compact ? 24 : 72
  const indices = [], vertices = 6 * sparks
  const g = new THREE.BufferGeometry()
  const pos = new THREE.Float32BufferAttribute(new Float32Array(3 * vertices), 3)
  const colors = new THREE.Float32BufferAttribute(new Float32Array(3 * vertices), 3)
  const dirs = Array.from({ length: sparks }, (_, j) => {
    const d = new THREE.Vector3()
    const angle = 2 * Math.PI * j / sparks
    if (ring) d.set(Math.cos(angle), .8 * Math.sin(angle), .6 * Math.sin(angle))
    else {
      do d.set(decor.random() * 2 - 1, decor.random() * 2 - 1, decor.random() * 2 - 1)
      while (d.lengthSq() > 1 || d.lengthSq() < .01)
      d.normalize().multiplyScalar(.75 + decor.random() * .25)
    }
    const p = j * 6
    for (let k = 0; k < 4; k++) {
      const a = p + 1 + k, b = p + 1 + (k + 1) % 4
      indices.push(p, a, b, p + 5, b, a)
    }
    return d.multiplyScalar(radius * (j % 5 ? 1 : .52))
  })
  g.setIndex(indices)
  g.setAttribute('position', pos)
  g.setAttribute('color', colors)
  const material = new THREE.MeshStandardMaterial({
    name: 'Sparks-' + index, vertexColors: true, emissive: pair[0],
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
  const mesh = new THREE.Mesh(g, material)
  mesh.name = 'Burst-' + index
  mesh.position.copy(top)
  mesh.frustumCulled = false
  decor.root.add(mesh)
  // The head's bloom fades to zero at the edges of a soft quad.
  const cards = new THREE.BufferGeometry()
  const centres = new THREE.Float32BufferAttribute(new Float32Array(12 * sparks), 3)
  cards.setAttribute('position', centres)
  cards.setAttribute('uv', new THREE.Float32BufferAttribute(dirs.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1]), 2))
  cards.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 4 * sparks }, () => [0, 0, 1]).flat(), 3))
  cards.setIndex(dirs.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map(k => 4 * i + k)))
  const glow = halo(map, pair[0], 'Glow-' + index)
  glow.side = THREE.DoubleSide
  const bloom = new THREE.Mesh(cards, glow)
  bloom.name = glow.name
  bloom.frustumCulled = false
  mesh.add(bloom)
  const head = new THREE.Vector3(), tail = head.clone(), axis = head.clone()
  const side = head.clone(), up = head.clone(), at = head.clone()
  const flame = new THREE.Color(0xffcd86)
  const write = (p, v) => pos.setXYZ(p, v.x, v.y, v.z)
  const ascend = (out, t) => out.copy(origin).multiplyScalar(Math.min(1, (t / rise) ** 2))
  const fly = (out, d, t) => {
    out.copy(d).multiplyScalar(sparkOut(t))
    out.y -= sparkFall(kind, t)
  }
  return age => {
    const rising = age < 0
    const n = rising ? 1 : sparks
    g.setDrawRange(0, n * 24)
    material.opacity = rising ? 1 : (1 - age / life) ** 1.3
    cards.setDrawRange(0, n * 6)
    glow.opacity = .58 * material.opacity
    glow.emissive.copy(rising ? flame : pair[0])
    material.emissive.copy(rising ? flame : pair[0])
    material.emissiveIntensity = rising ? 1 : .48 + 2 * Math.exp(-2.6 * age)
    for (let j = 0; j < n; j++) {
      const d = dirs[j], p = 6 * j
      if (rising) {
        ascend(head, age)
        ascend(tail, age - .12)
      } else {
        fly(head, d, age)
        fly(tail, d, age - trail)
      }
      const span = rising ? .052 : .032
      for (let k = 0; k < 4; k++) centres.setXYZ(4 * j + k,
        head.x + (k === 1 || k === 2 ? span : -span), head.y + (k < 2 ? -span : span), head.z)
      axis.subVectors(head, tail)
      if (axis.lengthSq() < 1e-10) axis.set(0, 1, 0)
      axis.normalize()
      const width = rising ? .009 : .005 * (.75 + .25 * Math.sin(age * 16 + j))
      side.set(Math.abs(axis.y) > .9 ? 1 : 0, Math.abs(axis.y) > .9 ? 0 : 1, 0)
      side.cross(axis).setLength(width)
      up.crossVectors(axis, side)
      write(p, at.copy(head).addScaledVector(axis, width * 1.6))
      write(p + 1, at.copy(head).add(side))
      write(p + 2, at.copy(head).add(up))
      write(p + 3, at.copy(head).sub(side))
      write(p + 4, at.copy(head).sub(up))
      write(p + 5, at.copy(tail).addScaledVector(axis, -width))
      const tint = rising ? flame : pair[j % 5 ? 0 : 1]
      colors.setXYZ(p, 1, 1, 1)
      for (let k = 1; k < 5; k++) colors.setXYZ(p + k, tint.r, tint.g, tint.b)
      colors.setXYZ(p + 5, 0, 0, 0)
    }
    // Bounds and random access must not retain the last explosion. During
    // ascent only the first spark is drawn, so park unused ones on it.
    if (rising) for (let j = 1; j < sparks; j++) {
      pos.array.copyWithin(j * 18, 0, 18)
      colors.array.copyWithin(j * 18, 0, 18)
      centres.array.copyWithin(j * 12, 0, 12)
    }
    centres.needsUpdate = true
    cards.computeBoundingSphere()
    pos.needsUpdate = colors.needsUpdate = true
    g.computeVertexNormals()
    g.computeBoundingSphere()
  }
}

export function fireworks(decor, count, palette) {
  const map = haloMap(32)
  const shells = Array.from({ length: count }, (_, i) => {
    const kind = Object.keys(KINDS)[i % 4]
    const pair = palette ? [0, 1].map(k => new THREE.Color(palette[(i + k) % palette.length]))
      : PAIRS[kind === 'willow' ? 0 : i].map(c => new THREE.Color(...PALETTE[c]))
    const top = new THREE.Vector3((i - (count - 1) / 2) * .45, 1 + .48 * decor.random(), .32 * decor.random())
    const sample = shell(decor, kind, pair, top, .26 + .15 * decor.random(), i, map)
    const life = KINDS[kind].life
    // Even spacing keeps consecutive burst starts at least half a second apart.
    return t => sample(t === null ? .52 + .08 * (i % 4) : Math.min(life, (t + i * period / count) % period - rise))
  })
  const seek = t => shells.forEach(sample => sample(t))
  seek(null)
  return seek
}
