import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { human } from '../src/people.js'
import { figurePart } from '../src/merged-figure.js'
import { reach } from '../src/jackets.js'
import { livePose, newPose } from '../src/live-pose.js'

function depth(root, name) {
  const mesh = root.getObjectByName(name) ?? root.getObjectByName('Figure')
  const [offset, count] = mesh.userData.parts?.[name] ?? [0, mesh.geometry.attributes.position.count]
  const points = Array.from({ length: count }, (_, i) => mesh.getVertexPosition(offset + i, new Vector3()).applyMatrix4(mesh.matrixWorld))
  const { geometry } = figurePart(root, name), index = geometry.index.array
  // Exclude the free sleeve by its location before posing. A forearm across the
  // chest can legitimately hide the front panel from this camera.
  const panel = []
  for (let i = 0; i < index.length; i += 3) {
    const tri = index.subarray(i, i + 3)
    const centre = tri.reduce((sum, j) => sum + geometry.attributes.position.getX(j), 0)/3
    if (name !== 'Shirt' || Math.abs(centre) < .18) panel.push(...tri)
  }
  const depthAt = reach(panel, points, ['x', 'y', 'z'])
  if (name !== 'Shirt') return depthAt
  const whole = reach(index, points, ['x', 'y', 'z'])
  return (x, y) => {
    const z = depthAt(x, y)
    return whole(x, y) > z ? -Infinity : z
  }
}

const reaches = { down: [.11, .84, .34], forward: [.17, 1.43, .68], overhead: [.24, 2.1, .12], across: [-.21, 1.34, .34] }
for (const detail of ['medium', 'low', 'high']) for (const meshes of ['merged', 'parts']) for (const [apron, waist] of [[false, 0], [true, 0], ...detail === 'medium' && meshes === 'merged' ? [[true, -1]] : []]) {
  test(`waistcoat covers both shoulders, ${detail} ${meshes} apron=${apron} waist=${waist}`, () => {
    const { root } = human({
      detail, meshes, skeleton: 'humanoid', height: 1.796, figure: 1, weight: -.25, waist,
      shirt: 'white', top: 'button-up', sleeves: 'long', tucked: 'yes', waistcoat: '#232531', waistcoatLapels: 'yes',
      ...(apron ? { apron: '#363636', apronStraps: 'leather' } : {})
    })
    const live = livePose(root), pose = Object.assign(newPose(), { risen: 1, afoot: 1 })
    pose.trunk.setFromAxisAngle(new Vector3(1, 0, 0), .12)
    for (const side of ['left', 'right']) Object.assign(pose.feet[side], live.feet[side])
    for (const sign of [-1, 1]) for (const [label, target] of Object.entries(reaches)) {
      for (const [side, s] of [['left', 1], ['right', -1]]) {
        const [x, y, z] = s === sign ? target : [.46, 1.14, .36]
        pose.hands[side].wrist = new Vector3(s*x, y, z)
      }
      live.pose(pose)
      root.updateMatrixWorld(true)
      const vest = depth(root, 'Waistcoat'), shirt = depth(root, 'Shirt')
      // Scan the front panel between the lapel and the armhole, in millimetres.
      // A sleeve held out in front is a separate surface, well clear of the panel.
      let checked = 0, through = 0
      for (let x = 86; x <= 128; x += 2) for (let y = 1422; y <= 1494; y += 3) {
        const outside = vest(sign*x/1000, y/1000), inside = shirt(sign*x/1000, y/1000)
        if (outside <= 0 || inside <= 0 || inside - outside > .015) continue
        checked++
        if (inside >= outside) through++
      }
      assert.ok(checked > 20, `${label} ${sign} only ${checked} samples`)
      assert.equal(through, 0, `${label} ${sign} exposed ${through} of ${checked}`)
    }
  })
}
