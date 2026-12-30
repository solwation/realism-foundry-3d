// Representative room for the instance-inclusive mobile budget. The dimensions
// and counts exercise a host's shelf bays, side windows and curved centre arch.
import * as T from 'three'
import { winterParts } from '../src/winter.js'
import { candleFlame } from '../src/lamp.js'

export function winterRoom(detail, { lightTrees = true, garlandSprigs = false } = {}) {
  const room = winterParts({ detail, externalLights: true, lightTrees, garlandSprigs })
  for (const side of [-1, 1]) {
    const yaw = -side * Math.PI / 2
    room.place('tree', [side * 3.98, 0, -.92])
    for (const x of [1.5 * side, 3 * side]) {
      room.swag([[x - .6, 2.03, -1.25], [x + .6, 2.03, -1.25]])
      for (const end of [-.6, .6]) room.ball(x + end, 1.985, -1.23, .024, 0xd6a640)
    }
    for (const z of [-1.12, -.2, .72]) room.place('paperStar', [side * 4.44, 2.28, z], { yaw })
    for (const z of [-.2, .72]) {
      room.place('bridge', [side * 4.43, 1.107, z], { yaw })
      room.place('wreath', [side * 4.42, 2.5, z - .46], { yaw })
    }
    room.place('bow', [side * .79, 2.02, -1.15])
    room.ball(side * .79, 1.38, -1.18, .032)
  }
  room.place('candlestick', [-.5, 1.3, -1.34])
  room.swag([[-.6, 1.31, -1.25], [.6, 1.31, -1.25]], .05)
  const arch = (r, z) => [[-r, 1.42, z], [-r, 1.72, z], ...Array.from({ length: 21 }, (_, i) => {
    const angle = Math.PI * i / 20
    return [-r * Math.cos(angle), 2.02 + r * Math.sin(angle), z]
  }), [r, 1.72, z], [r, 1.42, z]]
  room.garland(arch(.79, -1.24), undefined, 1.45)
  room.garland(arch(.78, -1.2), [0xe8c25a, 0xf4dc8a], 1.3, 1.2)
  room.string(arch(.8, -1.17), .045)
  for (const angle of [.6, Math.PI / 2, Math.PI - .6]) {
    room.ball(.79 * Math.cos(angle), 1.96 + .79 * Math.sin(angle), -1.17, .026)
  }

  const model = room.build()
  function instances(name, points, { geometry, material }) {
    const batch = new T.InstancedMesh(geometry, material, points.length)
    batch.name = name
    points.forEach((p, i) => batch.setMatrixAt(i, new T.Matrix4().makeTranslation(p)))
    model.root.add(batch)
  }
  instances('Bulbs', model.bulbs, {
    geometry: new T.SphereGeometry(.012, 5, 3),
    material: new T.MeshStandardMaterial({ emissive: 0xffb459, emissiveIntensity: 2.4 }),
  })
  instances('Wicks', model.wicks, candleFlame(16, 0xffb467, 1))
  return model
}

export function triangleCount(root) {
  let total = 0
  root.traverse(m => {
    if (!m.isMesh) return
    const g = m.geometry
    total += (g.index ?? g.attributes.position).count / 3 * (m.isInstancedMesh ? m.count : 1)
  })
  return total
}
